import {
  BILLING_INTERVAL_LABELS,
  PAYMENT_STATUS_LABELS,
  routes,
  type PaymentDTO,
  type PaymentIntentDTO,
  type PaymentIntentInput,
} from '@bottega/shared';
import { uuid } from '../lib/crypto';
import { Conflict, NotEnabled, NotFound } from '../lib/errors';
import type { PaymentRow, RepairRow, SubscriptionRow } from '../infra/store/schema';
import { UniqueViolation } from '../infra/store/types';
import { audit } from './audit';
import { nowIso, type Actor, type Ctx } from './context';
import { generatePdfDocument, receiptSections } from './documents';
import { notify } from './notifications';
import { requireRepair, requireSubscription } from './policy';
import { activateSubscription, markSubscriptionPastDue } from './plans';
import { amountDue } from './repairs';

export function toPaymentDTO(p: PaymentRow): PaymentDTO {
  return {
    id: p.id,
    purpose: p.purpose,
    amountCents: p.amount_cents,
    status: p.status,
    statusLabel: PAYMENT_STATUS_LABELS[p.status],
    provider: p.provider,
    createdAt: p.created_at,
    receiptDocumentId: p.receipt_document_id,
  };
}

function toIntentDTO(ctx: Ctx, p: PaymentRow, description: string, clientSecret: string | null): PaymentIntentDTO {
  return {
    paymentId: p.id,
    amountCents: p.amount_cents,
    currency: 'EUR',
    status: p.status,
    provider: p.provider === 'stripe' ? 'stripe' : 'demo',
    description,
    clientSecret,
    demo: ctx.payments.name === 'demo',
  };
}

interface Target {
  amountCents: number;
  description: string;
  repair?: RepairRow;
  subscription?: SubscriptionRow;
}

/** L'importo si calcola sempre qui, dai dati del backend: il client non lo invia mai. */
async function resolveTarget(ctx: Ctx, actor: Actor, input: PaymentIntentInput): Promise<Target> {
  if (input.purpose === 'repair') {
    const repair = await requireRepair(ctx, actor.userId, input.referenceId);
    if (repair.customer_user_id !== actor.userId) throw NotFound('Riparazione non trovata');
    const due = await amountDue(ctx, repair);
    if (due <= 0) throw Conflict('Non ci sono importi da pagare per questa riparazione');
    return { amountCents: due, description: `Riparazione ${repair.code}`, repair };
  }
  if (input.purpose === 'subscription') {
    const sub = await requireSubscription(ctx, actor.userId, input.referenceId);
    if (!['incomplete', 'past_due', 'suspended'].includes(sub.status)) throw Conflict('Il piano non ha pagamenti in sospeso');
    const plan = await ctx.store.table('plans').get(sub.plan_id);
    return {
      amountCents: sub.price_cents,
      description: `Piano ${plan?.name ?? ''} · ${BILLING_INTERVAL_LABELS[sub.interval].toLowerCase()}`,
      subscription: sub,
    };
  }
  throw NotEnabled('La caparra per bloccare il ricambio arriverà con la diagnosi AI (Fase 2)');
}

async function describePayment(ctx: Ctx, p: PaymentRow): Promise<string> {
  if (p.purpose === 'repair') {
    const r = await ctx.store.table('repairs').get(p.reference_id);
    return r ? `Riparazione ${r.code}` : 'Riparazione';
  }
  if (p.purpose === 'subscription') {
    const sub = await ctx.store.table('subscriptions').get(p.reference_id);
    const plan = sub ? await ctx.store.table('plans').get(sub.plan_id) : null;
    return plan ? `Piano ${plan.name}` : 'Piano di assistenza';
  }
  return 'Pagamento';
}

export async function createPaymentIntent(ctx: Ctx, actor: Actor, input: PaymentIntentInput): Promise<PaymentIntentDTO> {
  const t = ctx.store.table('payments');
  // Un nuovo tentativo con la stessa chiave restituisce lo stesso pagamento,
  // anche se nel frattempo è già andato a buon fine.
  const same = await t.findOne({ idempotency_key: input.idempotencyKey });
  if (same) {
    if (same.user_id !== actor.userId || same.purpose !== input.purpose || same.reference_id !== input.referenceId) {
      throw Conflict('Chiave di idempotenza già usata per un altro pagamento');
    }
    return toIntentDTO(ctx, same, await describePayment(ctx, same), null);
  }
  const target = await resolveTarget(ctx, actor, input);
  // Un solo pagamento aperto per volta sullo stesso oggetto e con lo stesso importo.
  const open = await t.findOne({ user_id: actor.userId, reference_id: input.referenceId, status: 'requires_confirmation' });
  if (open && open.amount_cents === target.amountCents) return toIntentDTO(ctx, open, target.description, null);

  const created = await ctx.payments.createPayment({
    amountCents: target.amountCents,
    currency: 'EUR',
    description: target.description,
    idempotencyKey: input.idempotencyKey,
    customerRef: actor.userId,
    metadata: { purpose: input.purpose, referenceId: input.referenceId },
  });
  const now = nowIso(ctx);
  let row: PaymentRow;
  try {
    row = await t.insert({
      id: uuid(),
      user_id: actor.userId,
      purpose: input.purpose,
      reference_id: input.referenceId,
      amount_cents: target.amountCents,
      currency: 'EUR',
      status: 'requires_confirmation',
      provider: ctx.payments.name === 'stripe' ? 'stripe' : 'demo',
      provider_ref: created.providerRef,
      idempotency_key: input.idempotencyKey,
      failure_reason: null,
      receipt_document_id: null,
      created_at: now,
      updated_at: now,
      succeeded_at: null,
    });
  } catch (err) {
    if (err instanceof UniqueViolation) {
      const again = await t.findOne({ idempotency_key: input.idempotencyKey });
      if (again) return toIntentDTO(ctx, again, target.description, null);
    }
    throw err;
  }
  await audit(ctx, { actorKind: 'user', actorId: actor.userId, action: 'payment.intent_created', entity: 'payment', entityId: row.id, meta: { purpose: row.purpose, amountCents: row.amount_cents } });
  return toIntentDTO(ctx, row, target.description, created.clientSecret);
}

export async function getPayment(ctx: Ctx, actor: Actor, paymentId: string): Promise<PaymentDTO> {
  const p = await ctx.store.table('payments').get(paymentId);
  if (!p || p.user_id !== actor.userId) throw NotFound('Pagamento non trovato');
  return toPaymentDTO(p);
}

/** Solo provider DEMO: simula l'esito che con Stripe arriverebbe dal webhook. */
export async function confirmDemoPayment(ctx: Ctx, actor: Actor, paymentId: string, outcome: 'success' | 'failure'): Promise<PaymentDTO> {
  const p = await ctx.store.table('payments').get(paymentId);
  if (!p || p.user_id !== actor.userId) throw NotFound('Pagamento non trovato');
  if (p.provider !== 'demo' || ctx.payments.name !== 'demo') throw NotEnabled('Conferma demo non disponibile');
  return toPaymentDTO(await handlePaymentResult(ctx, p.id, outcome === 'success' ? 'succeeded' : 'failed', outcome === 'failure' ? 'Carta rifiutata (simulazione)' : undefined));
}

/**
 * Esito di un pagamento (webhook Stripe o demo). Idempotente: un pagamento già
 * riuscito non viene rielaborato.
 */
export async function handlePaymentResult(ctx: Ctx, paymentId: string, result: 'succeeded' | 'failed', reason?: string): Promise<PaymentRow> {
  const t = ctx.store.table('payments');
  const p = await t.get(paymentId);
  if (!p) throw NotFound('Pagamento non trovato');
  if (p.status === 'succeeded' || p.status === 'refunded' || (p.status === 'failed' && result === 'failed')) return p;
  const now = nowIso(ctx);

  if (result === 'failed') {
    const failed = await t.update(p.id, { status: 'failed', failure_reason: reason ?? null, updated_at: now });
    if (p.purpose === 'subscription') await markSubscriptionPastDue(ctx, p.reference_id);
    await notify(ctx, {
      userId: p.user_id,
      type: 'payment.failed',
      path: p.purpose === 'repair' ? routes.repair(p.reference_id) : routes.plans(),
    });
    await audit(ctx, { actorKind: 'system', action: 'payment.failed', entity: 'payment', entityId: p.id });
    return failed;
  }

  // Due webhook in parallelo per lo stesso pagamento: il vincolo unico fa
  // passare solo il primo, così ricevuta e attivazioni non si duplicano.
  try {
    await ctx.store.table('idempotency_keys').insert({ id: uuid(), scope: 'payment.succeeded', key: p.id, response: { status: 200, body: null }, created_at: now });
  } catch (err) {
    if (err instanceof UniqueViolation) return (await t.get(p.id)) ?? p;
    throw err;
  }
  let paid = await t.update(p.id, { status: 'succeeded', succeeded_at: now, failure_reason: null, updated_at: now });
  const user = await ctx.store.table('users').get(p.user_id);
  let description = 'Pagamento';
  let repairId: string | null = null;
  let deviceId: string | null = null;
  if (p.purpose === 'repair' || p.purpose === 'deposit') {
    const repair = await ctx.store.table('repairs').get(p.reference_id);
    if (repair) {
      const device = await ctx.store.table('devices').get(repair.device_id);
      description = `Riparazione ${repair.code}${device ? ` · ${device.model}` : ''}`;
      repairId = repair.id;
      deviceId = repair.device_id;
      await ctx.store.table('repair_events').insert({
        id: uuid(),
        repair_id: repair.id,
        status: repair.status,
        occurred_at: now,
        public_note: 'Pagamento in app ricevuto.',
        technician_name: null,
        photos: [],
        external_event_id: null,
        source: 'app',
        created_at: now,
      });
      await ctx.store.table('outbox').insert({
        id: uuid(),
        topic: 'payment_sync',
        payload: { paymentId: p.id, repairRef: repair.gestionale_ref, purpose: p.purpose, amountCents: p.amount_cents },
        status: 'pending',
        attempts: 0,
        last_error: null,
        created_at: now,
        processed_at: null,
      });
    }
  } else if (p.purpose === 'subscription') {
    const sub = await activateSubscription(ctx, p.reference_id);
    const plan = sub ? await ctx.store.table('plans').get(sub.plan_id) : null;
    description = `Piano ${plan?.name ?? ''} · ${sub ? BILLING_INTERVAL_LABELS[sub.interval].toLowerCase() : ''}`;
  }

  const receipt = await generatePdfDocument(ctx, {
    ownerUserId: p.user_id,
    kind: 'receipt',
    title: 'Ricevuta di pagamento',
    subtitle: `N. ${p.id.slice(0, 8).toUpperCase()}`,
    repairId,
    deviceId,
    paymentId: p.id,
    sections: receiptSections({
      customerName: user?.full_name ?? '',
      description,
      amountCents: p.amount_cents,
      method: p.provider === 'demo' ? 'Pagamento in app (DEMO, nessun addebito)' : 'Pagamento in app',
      paidAt: now,
    }),
  });
  paid = await t.update(p.id, { receipt_document_id: receipt.id });
  await notify(ctx, { userId: p.user_id, type: 'payment.succeeded', path: routes.documents() });
  await audit(ctx, { actorKind: 'system', action: 'payment.succeeded', entity: 'payment', entityId: p.id, meta: { amountCents: p.amount_cents } });
  return paid;
}

/** Pagamento registrato al banco dal gestionale. */
export async function recordInStorePayment(
  ctx: Ctx,
  repairRef: string,
  input: { paymentRef: string; amountCents: number; paidAt: string; method: string },
): Promise<PaymentRow> {
  const repair = await ctx.store.table('repairs').findOne({ gestionale_ref: repairRef });
  if (!repair) throw NotFound('Riparazione non trovata');
  const key = `gestionale:${input.paymentRef}`;
  const t = ctx.store.table('payments');
  const existing = await t.findOne({ idempotency_key: key });
  if (existing) return existing;
  const row = await t.insert({
    id: uuid(),
    user_id: repair.customer_user_id,
    purpose: 'repair',
    reference_id: repair.id,
    amount_cents: input.amountCents,
    currency: 'EUR',
    status: 'succeeded',
    provider: 'in_store',
    provider_ref: input.paymentRef,
    idempotency_key: key,
    failure_reason: null,
    receipt_document_id: null,
    created_at: nowIso(ctx),
    updated_at: nowIso(ctx),
    succeeded_at: input.paidAt,
  });
  await audit(ctx, { actorKind: 'gestionale', action: 'payment.in_store', entity: 'payment', entityId: row.id, meta: { method: input.method } });
  return row;
}
