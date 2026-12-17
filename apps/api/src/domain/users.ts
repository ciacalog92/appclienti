import {
  CONSENT_KINDS,
  CONSENT_LABELS,
  REPAIR_TERMINAL_STATUSES,
  type ConsentDTO,
  type ConsentKind,
  type MeDTO,
  type ProfileUpdateInput,
} from '@bottega/shared';
import { uuid } from '../lib/crypto';
import { Conflict } from '../lib/errors';
import { audit } from './audit';
import { leaveAllOrgs } from './organizations';
import { activeUser, logoutAll, meDTO, reauthenticate } from './auth';
import { nowIso, type Actor, type Ctx } from './context';

export async function getMe(ctx: Ctx, actor: Actor): Promise<MeDTO> {
  return meDTO(ctx, await activeUser(ctx, actor.userId));
}

export async function updateProfile(ctx: Ctx, actor: Actor, input: ProfileUpdateInput): Promise<MeDTO> {
  await activeUser(ctx, actor.userId);
  const user = await ctx.store.table('users').update(actor.userId, {
    ...(input.fullName !== undefined ? { full_name: input.fullName } : {}),
    ...(input.seniorMode !== undefined ? { senior_mode: input.seniorMode } : {}),
    updated_at: nowIso(ctx),
  });
  return meDTO(ctx, user);
}

/* ---------------- consensi (storico append-only) ---------------- */

export async function listConsents(ctx: Ctx, actor: Actor): Promise<ConsentDTO[]> {
  const rows = await ctx.store.table('consents').findMany({ user_id: actor.userId }, { orderBy: 'created_at', desc: true });
  return CONSENT_KINDS.map((kind) => {
    const latest = rows.find((r) => r.kind === kind);
    return { kind, ...CONSENT_LABELS[kind], granted: latest?.granted ?? false, updatedAt: latest?.created_at ?? null };
  });
}

export async function setConsent(ctx: Ctx, actor: Actor, kind: ConsentKind, granted: boolean): Promise<ConsentDTO[]> {
  await ctx.store.table('consents').insert({
    id: uuid(),
    user_id: actor.userId,
    kind,
    granted,
    policy_version: ctx.config.TERMS_VERSION,
    source: 'app',
    created_at: nowIso(ctx),
  });
  await audit(ctx, { actorKind: 'user', actorId: actor.userId, action: granted ? 'consent.granted' : 'consent.revoked', meta: { kind } });
  return listConsents(ctx, actor);
}

/* ---------------- esportazione dati (art. 15 e 20 GDPR) ---------------- */

export async function exportData(ctx: Ctx, actor: Actor): Promise<Record<string, unknown>> {
  const s = ctx.store;
  const user = await activeUser(ctx, actor.userId);
  const devices = await s.table('devices').findMany({ owner_user_id: user.id });
  const repairs = await s.table('repairs').findMany({ customer_user_id: user.id });
  const repairIds = repairs.map((r) => r.id);
  const quotes = repairIds.length ? await s.table('quotes').findMany({ repair_id: { in: repairIds } }) : [];
  const tickets = await s.table('support_tickets').findMany({ user_id: user.id });
  const ticketIds = tickets.map((t) => t.id);
  await audit(ctx, { actorKind: 'user', actorId: user.id, action: 'privacy.export' });
  return {
    generatedAt: nowIso(ctx),
    note: 'Esportazione dei tuoi dati personali trattati da Bottega Tech tramite l’app.',
    profile: { email: user.email, fullName: user.full_name, phone: user.phone, createdAt: user.created_at, seniorMode: user.senior_mode },
    identities: (await s.table('auth_identities').findMany({ user_id: user.id })).map((i) => ({ provider: i.provider, email: i.email, linkedAt: i.created_at })),
    devices: devices.map((d) => ({
      id: d.id,
      category: d.category,
      model: d.model,
      capacityGb: d.capacity_gb,
      color: d.color,
      nickname: d.nickname,
      serial: d.serial_enc ? ctx.cipher.decrypt(d.serial_enc) : null,
      imei: d.imei_enc ? ctx.cipher.decrypt(d.imei_enc) : null,
      purchaseDate: d.purchase_date,
      archivedAt: d.archived_at,
    })),
    bookings: (await s.table('bookings').findMany({ customer_user_id: user.id })).map((b) => ({
      id: b.id,
      startsAt: b.starts_at,
      status: b.status,
      problemCategory: b.problem_category,
      problemDescription: b.problem_description,
    })),
    repairs: repairs.map((r) => ({ id: r.id, code: r.code, status: r.status, problem: r.problem_summary, intakeAt: r.intake_at, completedAt: r.completed_at })),
    quotes: quotes.map((q) => ({ repairId: q.repair_id, version: q.version, status: q.status, totalCents: q.total_cents, decidedAt: q.decided_at })),
    payments: (await s.table('payments').findMany({ user_id: user.id })).map((p) => ({
      id: p.id,
      purpose: p.purpose,
      amountCents: p.amount_cents,
      status: p.status,
      createdAt: p.created_at,
    })),
    subscriptions: (await s.table('subscriptions').findMany({ owner_user_id: user.id })).map((x) => ({
      id: x.id,
      interval: x.interval,
      status: x.status,
      priceCents: x.price_cents,
      createdAt: x.created_at,
    })),
    supportTickets: tickets.map((t) => ({ id: t.id, subject: t.subject, status: t.status, createdAt: t.created_at })),
    supportMessages: ticketIds.length
      ? (await s.table('ticket_messages').findMany({ ticket_id: { in: ticketIds } })).map((m) => ({ ticketId: m.ticket_id, author: m.author_kind, body: m.body, at: m.created_at }))
      : [],
    notifications: (await s.table('notifications').findMany({ user_id: user.id })).map((n) => ({ type: n.type, title: n.title, body: n.body, at: n.created_at })),
    consents: (await s.table('consents').findMany({ user_id: user.id })).map((c) => ({ kind: c.kind, granted: c.granted, policyVersion: c.policy_version, at: c.created_at })),
    documents: (await s.table('documents').findMany({ owner_user_id: user.id })).map((d) => ({ kind: d.kind, title: d.title, issuedAt: d.issued_at })),
    sessions: (await s.table('sessions').findMany({ user_id: user.id })).map((x) => ({ device: x.device_name, platform: x.platform, createdAt: x.created_at, revokedAt: x.revoked_at })),
    groups: await Promise.all(
      (await s.table('memberships').findMany({ user_id: user.id })).map(async (m) => ({
        group: (await s.table('organizations').get(m.org_id))?.name ?? null,
        role: m.role,
        status: m.status,
        canApproveQuotes: m.can_approve_quotes,
        spendingLimitCents: m.spending_limit_cents,
        since: m.created_at,
      })),
    ),
    approvalRequests: (await s.table('approval_requests').findMany({ requested_by_user_id: user.id })).map((a) => ({ amountCents: a.amount_cents, status: a.status, note: a.note, at: a.created_at })),
    diagnoses: (await s.table('diagnosis_sessions').findMany({ user_id: user.id })).map((d) => ({
      description: d.description,
      answers: d.questions.map((q) => ({ question: q.text, answer: q.answer })),
      result: d.result,
      confidencePct: d.confidence_pct,
      engine: d.engine,
      createdAt: d.created_at,
    })),
  };
}

/* ---------------- cancellazione account (art. 17 GDPR) ---------------- */

/**
 * Cancella l'account: anonimizza il profilo, revoca sessioni e push, elimina
 * dispositivi, chat, notifiche e documenti non fiscali. Ricevute e fatture
 * restano 10 anni (obbligo civilistico e fiscale), collegate a un profilo anonimo.
 */
export async function deleteAccount(
  ctx: Ctx,
  actor: Actor,
  proof: { password?: string; otpChallengeId?: string; otpCode?: string },
): Promise<void> {
  await reauthenticate(ctx, actor, proof);
  const s = ctx.store;
  const userId = actor.userId;
  const now = nowIso(ctx);

  const openRepairs = (await s.table('repairs').findMany({ customer_user_id: userId })).filter((r) => !REPAIR_TERMINAL_STATUSES.includes(r.status));
  if (openRepairs.length) throw Conflict('Hai una riparazione in corso: potrai eliminare l’account dopo il ritiro.');

  for (const b of await s.table('bookings').findMany({ customer_user_id: userId, status: { in: ['requested', 'confirmed'] } })) {
    if (new Date(b.starts_at) > ctx.clock.now()) {
      try {
        await ctx.gestionale.cancelBooking(b.gestionale_ref ?? b.id, 'Account eliminato');
      } catch (err) {
        ctx.log.warn('Annullo prenotazione non riuscito durante la cancellazione account', { error: String(err) });
      }
    }
    await s.table('bookings').update(b.id, { status: 'cancelled', cancelled_at: now, problem_description: '', updated_at: now });
  }
  for (const sub of await s.table('subscriptions').findMany({ owner_user_id: userId, status: { in: ['incomplete', 'active', 'past_due', 'suspended'] } })) {
    await s.table('subscriptions').update(sub.id, { status: 'cancelled', cancelled_at: now, updated_at: now });
  }

  await logoutAll(ctx, userId, 'account_deleted');
  await s.table('push_tokens').deleteWhere({ user_id: userId });
  await s.table('auth_identities').deleteWhere({ user_id: userId });
  await s.table('notifications').deleteWhere({ user_id: userId });
  await s.table('otp_challenges').deleteWhere({ user_id: userId });

  await s.table('diagnosis_sessions').deleteWhere({ user_id: userId });
  await leaveAllOrgs(ctx, userId);
  for (const t of await s.table('support_tickets').findMany({ user_id: userId })) {
    await s.table('ticket_messages').deleteWhere({ ticket_id: t.id });
    await s.table('support_tickets').delete(t.id);
  }
  for (const d of await s.table('devices').findMany({ owner_user_id: userId })) {
    await s.table('battery_readings').deleteWhere({ device_id: d.id });
    await s.table('devices').update(d.id, {
      archived_at: d.archived_at ?? now,
      is_primary: false,
      nickname: null,
      serial_enc: null,
      serial_last4: null,
      imei_enc: null,
      imei_last4: null,
      color: null,
    });
  }
  for (const doc of await s.table('documents').findMany({ owner_user_id: userId })) {
    if (doc.fiscal) continue;
    await ctx.files.delete(doc.file_key);
    await s.table('documents').delete(doc.id);
  }
  await s.table('users').update(userId, {
    email: null,
    phone: null,
    phone_verified_at: null,
    email_verified_at: null,
    password_hash: null,
    full_name: 'Account eliminato',
    senior_mode: false,
    deleted_at: now,
    updated_at: now,
  });
  await audit(ctx, { actorKind: 'user', actorId: userId, action: 'privacy.account_deleted' });
}
