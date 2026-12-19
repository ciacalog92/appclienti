import {
  BILLING_INTERVAL_LABELS,
  SUBSCRIPTION_STATUS_LABELS,
  formatDate,
  formatEuro,
  routes,
  type PaymentIntentDTO,
  type PlanDTO,
  type SubscriptionCreateInput,
  type SubscriptionDTO,
} from '@bottega/shared';
import { uuid } from '../lib/crypto';
import { Conflict, NotEnabled, NotFound, Validation } from '../lib/errors';
import { addMonths, DAY } from '../lib/time';
import type { PlanRow, SubscriptionRow } from '../infra/store/schema';
import { audit } from './audit';
import { nowIso, type Actor, type Ctx } from './context';
import { generatePdfDocument } from './documents';
import { notify } from './notifications';
import { canAccessSubscription, requireDevice, requireSubscription } from './policy';
import { createPaymentIntent } from './payments';

/**
 * Piani di assistenza del negozio. NON sono polizze assicurative: danni
 * accidentali, furto e smarrimento restano fuori e potranno essere offerti
 * solo da un partner assicurativo autorizzato, in una sezione separata.
 */

const GRACE_DAYS = 7;
const WITHDRAWAL_DAYS = 14;
const COVERING = ['incomplete', 'active', 'past_due'] as const;

export function toPlanDTO(p: PlanRow): PlanDTO {
  return {
    id: p.id,
    code: p.code,
    name: p.name,
    tagline: p.tagline,
    monthlyCents: p.monthly_cents,
    yearlyCents: p.yearly_cents,
    maxDevices: p.max_devices,
    isAddon: p.is_addon,
    benefits: p.benefits,
    legalNote: p.legal_note,
  };
}

export async function listPlans(ctx: Ctx): Promise<PlanDTO[]> {
  const rows = await ctx.store.table('plans').findMany({ active: true }, { orderBy: 'sort_order' });
  return rows.map(toPlanDTO);
}

/** Inizio dell'anno di piano corrente (i benefici "all'anno" si contano da qui). */
function planYear(sub: SubscriptionRow, now: Date): { start: Date; end: Date } {
  let start = new Date(sub.created_at);
  while (addMonths(start, 12) <= now) start = addMonths(start, 12);
  return { start, end: addMonths(start, 12) };
}

export async function toSubscriptionDTO(ctx: Ctx, sub: SubscriptionRow): Promise<SubscriptionDTO> {
  const plan = await ctx.store.table('plans').get(sub.plan_id);
  if (!plan) throw NotFound('Piano non trovato');
  const links = await ctx.store.table('subscription_devices').findMany({ subscription_id: sub.id, removed_at: null });
  const devices = [];
  for (const l of links) {
    const d = await ctx.store.table('devices').get(l.device_id);
    if (d) devices.push({ id: d.id, model: d.model });
  }
  const { start, end } = planYear(sub, ctx.clock.now());
  const usages = await ctx.store.table('benefit_usages').findMany({ subscription_id: sub.id, used_at: { gte: start.toISOString() } });
  const pending = await ctx.store.table('payments').findOne({ reference_id: sub.id, status: 'requires_confirmation' });
  return {
    id: sub.id,
    plan: toPlanDTO(plan),
    interval: sub.interval,
    priceCents: sub.price_cents,
    status: sub.status,
    statusLabel: SUBSCRIPTION_STATUS_LABELS[sub.status],
    currentPeriodEnd: sub.current_period_end,
    cancelAtPeriodEnd: sub.cancel_at_period_end,
    devices,
    benefitsUsage: plan.benefits
      .filter((b) => b.perYear != null)
      .map((b) => ({
        code: b.code,
        label: b.label,
        used: usages.filter((u) => u.benefit_code === b.code).length,
        limit: b.perYear,
        expiresAt: end.toISOString(),
      })),
    pendingPaymentId: pending?.id ?? null,
  };
}

export async function listSubscriptions(ctx: Ctx, actor: Actor): Promise<SubscriptionDTO[]> {
  const rows = await ctx.store.table('subscriptions').findMany({ owner_user_id: actor.userId }, { orderBy: 'created_at', desc: true });
  const visible = rows.filter((s) => s.status !== 'cancelled' || (s.cancelled_at && new Date(s.cancelled_at).getTime() > ctx.clock.now().getTime() - 30 * DAY));
  const out: SubscriptionDTO[] = [];
  for (const s of visible) if (await canAccessSubscription(ctx, actor.userId, s)) out.push(await toSubscriptionDTO(ctx, s));
  return out;
}

export async function subscribe(
  ctx: Ctx,
  actor: Actor,
  input: SubscriptionCreateInput,
): Promise<{ subscription: SubscriptionDTO; payment: PaymentIntentDTO }> {
  if (ctx.payments.name === 'off') throw NotEnabled('L’attivazione in app non è ancora disponibile: puoi attivare il piano in negozio.');
  if (input.acceptedTermsVersion !== ctx.config.TERMS_VERSION) {
    throw Conflict('Le condizioni sono state aggiornate: rileggile prima di confermare.');
  }
  const plan = await ctx.store.table('plans').findOne({ code: input.planCode, active: true });
  if (!plan) throw NotFound('Piano non disponibile');
  const deviceIds = [...new Set(input.deviceIds)];
  if (deviceIds.length > plan.max_devices) throw Validation(`Il piano ${plan.name} copre al massimo ${plan.max_devices} dispositivi`);

  const subs = ctx.store.table('subscriptions');
  const mine = await subs.findMany({ owner_user_id: actor.userId });
  if (plan.is_addon && !mine.some((s) => s.status === 'active')) {
    throw Conflict('Il dispositivo extra si aggiunge a un piano attivo');
  }
  // Checkout abbandonati dello stesso utente: li chiudiamo prima di ricominciare.
  for (const s of mine.filter((x) => x.status === 'incomplete')) {
    await subs.update(s.id, { status: 'cancelled', cancelled_at: nowIso(ctx), updated_at: nowIso(ctx) });
    for (const l of await ctx.store.table('subscription_devices').findMany({ subscription_id: s.id, removed_at: null })) {
      await ctx.store.table('subscription_devices').update(l.id, { removed_at: nowIso(ctx) });
    }
  }
  for (const id of deviceIds) {
    await requireDevice(ctx, actor.userId, id, { manage: true });
    for (const l of await ctx.store.table('subscription_devices').findMany({ device_id: id, removed_at: null })) {
      const s = await subs.get(l.subscription_id);
      if (s && (COVERING as readonly string[]).includes(s.status)) throw Conflict('Uno dei dispositivi è già coperto da un piano');
    }
  }
  const now = nowIso(ctx);
  const sub = await subs.insert({
    id: uuid(),
    plan_id: plan.id,
    owner_user_id: actor.userId,
    org_id: null,
    interval: input.interval,
    status: 'incomplete',
    price_cents: input.interval === 'month' ? plan.monthly_cents : plan.yearly_cents,
    current_period_start: null,
    current_period_end: null,
    cancel_at_period_end: false,
    cancelled_at: null,
    grace_until: null,
    provider_ref: null,
    terms_version: input.acceptedTermsVersion,
    renewal_reminder_for: null,
    benefit_reminder_for: null,
    created_at: now,
    updated_at: now,
  });
  for (const id of deviceIds) {
    await ctx.store.table('subscription_devices').insert({ id: uuid(), subscription_id: sub.id, device_id: id, added_at: now, removed_at: null });
  }
  await audit(ctx, { actorKind: 'user', actorId: actor.userId, action: 'subscription.created', entity: 'subscription', entityId: sub.id, meta: { plan: plan.code, interval: input.interval } });
  const payment = await createPaymentIntent(ctx, actor, { purpose: 'subscription', referenceId: sub.id, idempotencyKey: `sub-${sub.id}` });
  return { subscription: await toSubscriptionDTO(ctx, sub), payment };
}

/** Chiamata quando il pagamento del piano riesce. */
export async function activateSubscription(ctx: Ctx, subscriptionId: string): Promise<SubscriptionRow | null> {
  const t = ctx.store.table('subscriptions');
  const sub = await t.get(subscriptionId);
  if (!sub || sub.status === 'cancelled') return sub;
  const now = ctx.clock.now();
  const firstActivation = !sub.current_period_start;
  const start = sub.status === 'active' && sub.current_period_end ? new Date(sub.current_period_end) : now;
  const end = addMonths(start, sub.interval === 'month' ? 1 : 12);
  const updated = await t.update(sub.id, {
    status: 'active',
    current_period_start: start.toISOString(),
    current_period_end: end.toISOString(),
    grace_until: null,
    updated_at: now.toISOString(),
  });
  if (firstActivation) {
    const plan = await ctx.store.table('plans').get(sub.plan_id);
    const user = await ctx.store.table('users').get(sub.owner_user_id);
    const links = await ctx.store.table('subscription_devices').findMany({ subscription_id: sub.id, removed_at: null });
    const models: string[] = [];
    for (const l of links) {
      const d = await ctx.store.table('devices').get(l.device_id);
      if (d) models.push(d.model);
    }
    if (plan) {
      await generatePdfDocument(ctx, {
        ownerUserId: sub.owner_user_id,
        kind: 'plan_contract',
        title: `Piano Assistenza ${plan.name}`,
        subtitle: 'Riepilogo del contratto di servizio',
        sections: [
          {
            heading: 'Riepilogo',
            rows: [
              ['Intestatario', user?.full_name ?? ''],
              ['Piano', plan.name],
              ['Periodicità', BILLING_INTERVAL_LABELS[sub.interval]],
              ['Prezzo (IVA inclusa)', formatEuro(sub.price_cents)],
              ['Dispositivi coperti', models.join(', ') || '—'],
              ['Attivo dal', formatDate(now.toISOString())],
              ['Versione condizioni', sub.terms_version],
            ],
          },
          { heading: 'Cosa comprende', paragraphs: plan.benefits.map((b) => `• ${b.label}: ${b.detail}`) },
          {
            heading: 'Cosa non è',
            paragraphs: [
              plan.legal_note,
              `Puoi recedere entro ${WITHDRAWAL_DAYS} giorni dall’attivazione e disdire in qualsiasi momento dall’app, con effetto alla fine del periodo pagato.`,
            ],
          },
        ],
      });
    }
  }
  return updated;
}

export async function markSubscriptionPastDue(ctx: Ctx, subscriptionId: string): Promise<void> {
  const t = ctx.store.table('subscriptions');
  const sub = await t.get(subscriptionId);
  if (!sub || sub.status !== 'active') return;
  await t.update(sub.id, {
    status: 'past_due',
    grace_until: new Date(ctx.clock.now().getTime() + GRACE_DAYS * DAY).toISOString(),
    updated_at: nowIso(ctx),
  });
}

export async function cancelSubscription(ctx: Ctx, actor: Actor, subscriptionId: string): Promise<{ subscription: SubscriptionDTO; message: string }> {
  const sub = await requireSubscription(ctx, actor.userId, subscriptionId);
  const t = ctx.store.table('subscriptions');
  const now = ctx.clock.now();
  let message: string;
  if (sub.status === 'cancelled') {
    message = 'Il piano è già cancellato.';
  } else if (sub.status === 'incomplete' || sub.status === 'suspended') {
    await t.update(sub.id, { status: 'cancelled', cancelled_at: now.toISOString(), updated_at: now.toISOString() });
    message = 'Piano cancellato.';
  } else {
    const withinWithdrawal = now.getTime() - new Date(sub.created_at).getTime() <= WITHDRAWAL_DAYS * DAY;
    const used = await ctx.store.table('benefit_usages').count({ subscription_id: sub.id });
    if (withinWithdrawal && used === 0) {
      // Recesso: rimborso integrale dei pagamenti del piano.
      for (const p of await ctx.store.table('payments').findMany({ reference_id: sub.id, status: 'succeeded' })) {
        if (p.provider_ref && p.provider !== 'in_store') await ctx.payments.refund(p.provider_ref, p.amount_cents);
        await ctx.store.table('payments').update(p.id, { status: 'refunded', updated_at: now.toISOString() });
      }
      await t.update(sub.id, { status: 'cancelled', cancelled_at: now.toISOString(), updated_at: now.toISOString() });
      message = 'Recesso registrato: ti rimborsiamo l’intero importo.';
    } else {
      await t.update(sub.id, { cancel_at_period_end: true, updated_at: now.toISOString() });
      message = sub.current_period_end
        ? `Disdetta registrata: il piano resta attivo fino al ${formatDate(sub.current_period_end)}.`
        : 'Disdetta registrata.';
    }
  }
  if (sub.status !== 'cancelled') {
    const after = await t.get(sub.id);
    if (after?.status === 'cancelled') {
      for (const l of await ctx.store.table('subscription_devices').findMany({ subscription_id: sub.id, removed_at: null })) {
        await ctx.store.table('subscription_devices').update(l.id, { removed_at: now.toISOString() });
      }
    }
  }
  await audit(ctx, { actorKind: 'user', actorId: actor.userId, action: 'subscription.cancelled', entity: 'subscription', entityId: sub.id });
  return { subscription: await toSubscriptionDTO(ctx, (await t.get(sub.id))!), message };
}

/** Trasferisce la copertura da un dispositivo a un altro (es. telefono nuovo). */
export async function replaceDevice(ctx: Ctx, actor: Actor, subscriptionId: string, fromId: string, toId: string): Promise<SubscriptionDTO> {
  const sub = await requireSubscription(ctx, actor.userId, subscriptionId);
  if (sub.status !== 'active') throw Conflict('Si può trasferire solo un piano attivo');
  await requireDevice(ctx, actor.userId, toId, { manage: true });
  const links = ctx.store.table('subscription_devices');
  const from = await links.findOne({ subscription_id: sub.id, device_id: fromId, removed_at: null });
  if (!from) throw NotFound('Il dispositivo non è coperto da questo piano');
  for (const l of await links.findMany({ device_id: toId, removed_at: null })) {
    const s = await ctx.store.table('subscriptions').get(l.subscription_id);
    if (s && (COVERING as readonly string[]).includes(s.status)) throw Conflict('Il nuovo dispositivo è già coperto da un piano');
  }
  const now = nowIso(ctx);
  await links.update(from.id, { removed_at: now });
  await links.insert({ id: uuid(), subscription_id: sub.id, device_id: toId, added_at: now, removed_at: null });
  await audit(ctx, { actorKind: 'user', actorId: actor.userId, action: 'subscription.device_replaced', entity: 'subscription', entityId: sub.id });
  return toSubscriptionDTO(ctx, (await ctx.store.table('subscriptions').get(sub.id))!);
}

/* ------------------------------------------------------------------ */
/* Job pianificati                                                     */
/* ------------------------------------------------------------------ */

export async function runSubscriptionJobs(ctx: Ctx): Promise<{ reminders: number; suspended: number; ended: number; benefits: number }> {
  const t = ctx.store.table('subscriptions');
  const now = ctx.clock.now();
  let reminders = 0;
  let suspended = 0;
  let ended = 0;
  let benefits = 0;
  for (const sub of await t.findMany({ status: { in: ['active', 'past_due'] } })) {
    const plan = await ctx.store.table('plans').get(sub.plan_id);
    const planName = plan?.name ?? '';
    const end = sub.current_period_end ? new Date(sub.current_period_end) : null;

    if (sub.status === 'past_due' && sub.grace_until && new Date(sub.grace_until) < now) {
      await t.update(sub.id, { status: 'suspended', updated_at: now.toISOString() });
      await notify(ctx, { userId: sub.owner_user_id, type: 'subscription.suspended', params: { plan: planName }, path: routes.plans() });
      suspended++;
      continue;
    }
    if (end && end <= now && sub.cancel_at_period_end) {
      await t.update(sub.id, { status: 'cancelled', cancelled_at: now.toISOString(), updated_at: now.toISOString() });
      ended++;
      continue;
    }
    // Promemoria di rinnovo solo per gli annuali, 7 giorni prima.
    if (end && sub.interval === 'year' && !sub.cancel_at_period_end && sub.renewal_reminder_for !== sub.current_period_end) {
      const days = (end.getTime() - now.getTime()) / DAY;
      if (days <= 7 && days > 0) {
        await t.update(sub.id, { renewal_reminder_for: sub.current_period_end });
        await notify(ctx, { userId: sub.owner_user_id, type: 'subscription.renewal', params: { plan: planName, date: formatDate(end.toISOString()) }, path: routes.plans() });
        reminders++;
      }
    }
    // Beneficio annuale non usato in scadenza entro 30 giorni.
    if (plan && sub.status === 'active') {
      const year = planYear(sub, now);
      const key = year.end.toISOString();
      const daysLeft = (year.end.getTime() - now.getTime()) / DAY;
      if (daysLeft <= 30 && daysLeft > 0 && sub.benefit_reminder_for !== key) {
        const usages = await ctx.store.table('benefit_usages').findMany({ subscription_id: sub.id, used_at: { gte: year.start.toISOString() } });
        const unused = plan.benefits.find((b) => b.perYear != null && usages.filter((u) => u.benefit_code === b.code).length < b.perYear);
        if (unused) {
          await t.update(sub.id, { benefit_reminder_for: key });
          await notify(ctx, { userId: sub.owner_user_id, type: 'benefit.expiring', params: { benefit: unused.label, date: formatDate(key) }, path: routes.plans() });
          benefits++;
        }
      }
    }
  }
  return { reminders, suspended, ended, benefits };
}
