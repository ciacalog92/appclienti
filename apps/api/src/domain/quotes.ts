import {
  DOWNGRADE_NOTE,
  PART_TIER_DESCRIPTIONS,
  PART_TIER_LABELS,
  QUOTE_STATUS_LABELS,
  REPAIR_TERMINAL_STATUSES,
  routes,
  type GestionaleQuote,
  type QuoteDecisionInput,
  type QuoteDTO,
} from '@bottega/shared';
import { uuid } from '../lib/crypto';
import { Conflict, NotFound } from '../lib/errors';
import type { QuoteRow } from '../infra/store/schema';
import { UniqueViolation } from '../infra/store/types';
import { audit } from './audit';
import { nowIso, type Actor, type Ctx } from './context';
import { notify } from './notifications';
import { canApproveQuote, requireRepair } from './policy';
import { applyRepairEvent, getRepair } from './repairs';
import { approvalNeeded, quoteApproval, requestApproval } from './budget';
import type { RepairRow } from '../infra/store/schema';

export async function currentQuote(ctx: Ctx, repairId: string): Promise<QuoteRow | null> {
  const [q] = await ctx.store.table('quotes').findMany({ repair_id: repairId }, { orderBy: 'version', desc: true, limit: 1 });
  return q ?? null;
}

export async function toQuoteDTO(ctx: Ctx, q: QuoteRow, canDecide: boolean): Promise<QuoteDTO> {
  const lines = await ctx.store.table('quote_lines').findMany({ quote_id: q.id }, { orderBy: 'position' });
  const expired = q.status === 'pending' && new Date(q.valid_until) < ctx.clock.now();
  const status = expired ? 'expired' : q.status;
  return {
    id: q.id,
    repairId: q.repair_id,
    version: q.version,
    status,
    statusLabel: QUOTE_STATUS_LABELS[status],
    lines: lines.map((l) => ({
      kind: l.kind,
      description: l.description,
      partTier: l.part_tier,
      partTierLabel: l.part_tier ? PART_TIER_LABELS[l.part_tier] : null,
      partTierDescription: l.part_tier ? PART_TIER_DESCRIPTIONS[l.part_tier] : null,
      qty: l.qty,
      unitPriceCents: l.unit_price_cents,
      totalCents: l.qty * l.unit_price_cents,
      isDowngrade: l.is_downgrade,
      downgradeNote: l.is_downgrade ? DOWNGRADE_NOTE : null,
    })),
    totalCents: q.total_cents,
    vatIncluded: true,
    validUntil: q.valid_until,
    decidedAt: q.decided_at,
    notes: q.notes,
    canDecide: canDecide && status === 'pending',
    approval: await quoteApproval(ctx, q),
  };
}

/**
 * Il gestionale pubblica un preventivo (nuova versione). Il totale è
 * ricalcolato qui dalle righe: non si fida di totali esterni.
 */
export async function publishQuote(ctx: Ctx, repairRef: string, input: GestionaleQuote): Promise<QuoteRow> {
  const repair = await ctx.store.table('repairs').findOne({ gestionale_ref: repairRef });
  if (!repair) throw NotFound('Riparazione non trovata');
  if (REPAIR_TERMINAL_STATUSES.includes(repair.status)) throw Conflict('Riparazione già conclusa');
  const quotes = ctx.store.table('quotes');
  const same = await quotes.findOne({ repair_id: repair.id, version: input.version });
  if (same) return same; // stessa versione già ricevuta: idempotente
  const latest = await currentQuote(ctx, repair.id);
  if (latest && latest.version > input.version) throw Conflict(`Esiste già la versione ${latest.version}`);

  for (const q of await quotes.findMany({ repair_id: repair.id, status: 'pending' })) {
    await quotes.update(q.id, { status: 'superseded' });
    await ctx.store.table('approval_requests').deleteWhere({ quote_id: q.id, status: 'pending' });
  }
  const lines = input.lines.map((l, i) => ({
    position: i,
    kind: l.kind,
    description: l.description,
    part_tier: l.partTier ?? null,
    qty: l.qty ?? 1,
    unit_price_cents: l.unitPriceCents,
    is_downgrade: l.isDowngrade ?? false,
    warranty_months: l.warrantyMonths ?? null,
  }));
  const total = lines.reduce((s, l) => s + l.qty * l.unit_price_cents, 0);
  let quote: QuoteRow;
  try {
    quote = await quotes.insert({
      id: uuid(),
      repair_id: repair.id,
      version: input.version,
      status: 'pending',
      total_cents: Math.max(0, total),
      valid_until: input.validUntil,
      notes: input.notes ?? null,
      decided_at: null,
      decided_by_user_id: null,
      rejection_reason: null,
      created_at: nowIso(ctx),
    });
  } catch (err) {
    if (err instanceof UniqueViolation) return (await quotes.findOne({ repair_id: repair.id, version: input.version }))!;
    throw err;
  }
  for (const l of lines) await ctx.store.table('quote_lines').insert({ id: uuid(), quote_id: quote.id, ...l });
  const device = await ctx.store.table('devices').get(repair.device_id);
  await audit(ctx, { actorKind: 'gestionale', action: 'quote.published', entity: 'quote', entityId: quote.id, meta: { version: quote.version } });

  await applyRepairEvent(
    ctx,
    repairRef,
    {
      eventId: `quote:${repairRef}:v${input.version}`,
      status: 'awaiting_approval',
      occurredAt: nowIso(ctx),
      publicNote: input.version > 1 ? `Preventivo aggiornato (versione ${input.version}).` : 'Preventivo pronto da approvare.',
    },
    { source: 'system', notify: false },
  );
  await notify(ctx, {
    userId: repair.customer_user_id,
    type: 'quote.ready',
    params: { model: device?.model ?? 'dispositivo' },
    path: routes.repairQuote(repair.id),
  });
  return quote;
}

export async function decideQuote(ctx: Ctx, actor: Actor, repairId: string, input: QuoteDecisionInput) {
  const repair = await requireRepair(ctx, actor.userId, repairId);
  if (!(await canApproveQuote(ctx, actor.userId, repair))) throw NotFound('Preventivo non trovato');
  const quote = await currentQuote(ctx, repair.id);
  if (!quote) throw NotFound('Preventivo non trovato');
  if (quote.version !== input.quoteVersion) {
    throw Conflict('Il negozio ha aggiornato il preventivo: controlla la nuova versione.', { currentVersion: quote.version });
  }
  if (quote.status !== 'pending') throw Conflict('Hai già risposto a questo preventivo.');
  if (new Date(quote.valid_until) < ctx.clock.now()) {
    await ctx.store.table('quotes').update(quote.id, { status: 'expired' });
    throw Conflict('Il preventivo è scaduto: chiedi al negozio di aggiornarlo.');
  }
  if (input.decision === 'approve') {
    const reason = await approvalNeeded(ctx, actor.userId, repair, quote);
    if (reason) {
      const last = await quoteApproval(ctx, quote);
      if (last?.status === 'rejected') throw Conflict('Il responsabile non ha approvato questo preventivo. Puoi rifiutarlo o chiedere chiarimenti al responsabile.');
      await requestApproval(ctx, actor.userId, repair, quote, reason);
      return getRepair(ctx, actor, repair.id);
    }
  }
  await applyQuoteDecision(ctx, actor.userId, repair, quote, input.decision, input.reason);
  return getRepair(ctx, actor, repair.id);
}

/** Registra la decisione sul preventivo (dal cliente o dal responsabile del gruppo) e la manda al gestionale. */
export async function applyQuoteDecision(
  ctx: Ctx,
  userId: string,
  repair: RepairRow,
  quote: QuoteRow,
  decision: 'approve' | 'reject',
  reason?: string,
): Promise<void> {
  const approved = decision === 'approve';
  const at = nowIso(ctx);
  await ctx.store.table('quotes').update(quote.id, {
    status: approved ? 'approved' : 'rejected',
    decided_at: at,
    decided_by_user_id: userId,
    rejection_reason: approved ? null : (reason ?? null),
  });
  await ctx.store.table('repair_events').insert({
    id: uuid(),
    repair_id: repair.id,
    status: repair.status,
    occurred_at: at,
    public_note: approved ? `Preventivo approvato (versione ${quote.version}).` : 'Preventivo rifiutato. Il negozio ti contatterà per la restituzione.',
    technician_name: null,
    photos: [],
    external_event_id: null,
    source: 'app',
    created_at: at,
  });
  await ctx.store.table('outbox').insert({
    id: uuid(),
    topic: 'quote_decision',
    payload: { repairRef: repair.gestionale_ref, quoteVersion: quote.version, decision: decision, ...(reason ? { reason: reason } : {}) },
    status: 'pending',
    attempts: 0,
    last_error: null,
    created_at: at,
    processed_at: null,
  });
  await audit(ctx, {
    actorKind: 'user',
    actorId: userId,
    action: approved ? 'quote.approved' : 'quote.rejected',
    entity: 'quote',
    entityId: quote.id,
    meta: { version: quote.version, totalCents: quote.total_cents },
  });
  // Una richiesta al responsabile ancora aperta non serve più.
  for (const a of await ctx.store.table('approval_requests').findMany({ quote_id: quote.id, status: 'pending' })) {
    await ctx.store.table('approval_requests').update(a.id, { status: approved ? 'approved' : 'cancelled', decided_at: at, decided_by_user_id: approved ? userId : null });
  }
}
