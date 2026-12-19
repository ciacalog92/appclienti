import {
  PART_TIER_LABELS,
  REPAIR_STATUS_DESCRIPTIONS,
  REPAIR_STATUS_LABELS,
  REPAIR_TERMINAL_STATUSES,
  formatDate,
  formatDateTime,
  routes,
  type GestionaleRepairEvent,
  type GestionaleRepairUpsert,
  type RepairDTO,
  type RepairSummaryDTO,
} from '@bottega/shared';
import { pickupCode, safeEqual, sha256, uuid } from '../lib/crypto';
import { BadRequest, Conflict, NotFound } from '../lib/errors';
import { addMonths, DAY } from '../lib/time';
import type { DeviceRow, RepairEventRow, RepairRow } from '../infra/store/schema';
import { UniqueViolation, VersionConflict } from '../infra/store/types';
import { audit } from './audit';
import { nowIso, type Actor, type Ctx } from './context';
import { generatePdfDocument, toDocumentDTO } from './documents';
import { notify } from './notifications';
import { toPaymentDTO } from './payments';
import { accessibleRepairs, canAccessDevice, canApproveQuote, requireRepair } from './policy';
import { currentQuote, toQuoteDTO } from './quotes';

/* ------------------------------------------------------------------ */
/* Lettura                                                             */
/* ------------------------------------------------------------------ */

async function deviceOf(ctx: Ctx, r: RepairRow, device?: DeviceRow): Promise<DeviceRow> {
  const d = device ?? (await ctx.store.table('devices').get(r.device_id));
  if (!d) throw NotFound('Dispositivo non trovato');
  return d;
}

export async function amountDue(ctx: Ctx, r: RepairRow): Promise<number> {
  const quote = await currentQuote(ctx, r.id);
  if (!quote || quote.status !== 'approved') return 0;
  const paid = await ctx.store.table('payments').findMany({ reference_id: r.id, status: 'succeeded' });
  return Math.max(0, quote.total_cents - paid.reduce((s, p) => s + p.amount_cents, 0));
}

/**
 * Dopo la risposta al preventivo la pratica resta "attesa approvazione" finché
 * il banco non la fa avanzare: la descrizione dice al cliente che ha già risposto.
 */
function labelStatus(status: RepairRow['status'], quoteStatus: string | undefined): string {
  if (status === 'awaiting_approval' && quoteStatus === 'approved') return 'Preventivo approvato';
  if (status === 'awaiting_approval' && quoteStatus === 'rejected') return 'Preventivo rifiutato';
  return REPAIR_STATUS_LABELS[status];
}

function describeStatus(status: RepairRow['status'], quoteStatus: string | undefined): string {
  if (status === 'awaiting_approval' && quoteStatus === 'approved') return 'Hai approvato il preventivo: il tecnico procede appena possibile.';
  if (status === 'awaiting_approval' && quoteStatus === 'rejected') return 'Hai rifiutato il preventivo: il negozio ti contatterà per la restituzione.';
  return REPAIR_STATUS_DESCRIPTIONS[status];
}

export async function toRepairSummary(ctx: Ctx, r: RepairRow, device?: DeviceRow): Promise<RepairSummaryDTO> {
  const d = await deviceOf(ctx, r, device);
  const quote = await currentQuote(ctx, r.id);
  return {
    id: r.id,
    code: r.code,
    status: r.status,
    statusLabel: labelStatus(r.status, quote?.status),
    statusDescription: describeStatus(r.status, quote?.status),
    device: { id: d.id, model: d.model, category: d.category },
    problemSummary: r.problem_summary,
    intakeAt: r.intake_at,
    estimatedReadyAt: r.estimated_ready_at,
    completedAt: r.completed_at,
    needsAction: quote?.status === 'pending' || r.status === 'ready',
  };
}

export async function listRepairs(ctx: Ctx, actor: Actor): Promise<RepairSummaryDTO[]> {
  const rows = await accessibleRepairs(ctx, actor.userId);
  return Promise.all(rows.map((r) => toRepairSummary(ctx, r)));
}

export async function getRepair(ctx: Ctx, actor: Actor, repairId: string): Promise<RepairDTO> {
  const r = await requireRepair(ctx, actor.userId, repairId);
  const summary = await toRepairSummary(ctx, r);
  const events = await ctx.store.table('repair_events').findMany({ repair_id: r.id }, { orderBy: 'occurred_at' });
  const quote = await currentQuote(ctx, r.id);
  const payments = await ctx.store.table('payments').findMany({ reference_id: r.id }, { orderBy: 'created_at', desc: true });
  const docs = await ctx.store.table('documents').findMany({ repair_id: r.id }, { orderBy: 'issued_at', desc: true });
  const due = await amountDue(ctx, r);
  const isOwner = r.customer_user_id === actor.userId;
  const code = r.status === 'ready' && isOwner && r.pickup_code_enc ? ctx.cipher.decrypt(r.pickup_code_enc) : null;
  return {
    ...summary,
    technicianName: r.technician_name,
    events: events.map((e) => ({
      id: e.id,
      status: e.status,
      statusLabel: REPAIR_STATUS_LABELS[e.status],
      occurredAt: e.occurred_at,
      note: e.public_note,
      technicianName: e.technician_name,
      photos: e.photos,
    })),
    quote: quote ? await toQuoteDTO(ctx, quote, await canApproveQuote(ctx, actor.userId, r)) : null,
    payments: payments.map(toPaymentDTO),
    documents: docs.map(toDocumentDTO),
    amountDueCents: due,
    canPayInApp: due > 0 && r.status !== 'cancelled' && isOwner && ctx.payments.name !== 'off',
    pickup: {
      available: r.status === 'ready',
      code,
      qrPayload: code ? `BTPICKUP:${r.code}:${code}` : null,
      delegateName: r.pickup_delegate_name,
    },
  };
}

/* ------------------------------------------------------------------ */
/* Ritiro                                                              */
/* ------------------------------------------------------------------ */

export async function setDelegate(ctx: Ctx, actor: Actor, repairId: string, name: string | null): Promise<RepairDTO> {
  const r = await requireRepair(ctx, actor.userId, repairId);
  if (r.customer_user_id !== actor.userId) throw NotFound('Riparazione non trovata');
  if (REPAIR_TERMINAL_STATUSES.includes(r.status)) throw Conflict('La riparazione è già conclusa');
  await ctx.store.table('repairs').update(r.id, { pickup_delegate_name: name, updated_at: nowIso(ctx) });
  await audit(ctx, { actorKind: 'user', actorId: actor.userId, action: name ? 'repair.delegate_set' : 'repair.delegate_removed', entity: 'repair', entityId: r.id });
  return getRepair(ctx, actor, r.id);
}

/** Chiamata dal gestionale quando il banco scansiona il QR o digita il codice. */
export async function verifyPickup(ctx: Ctx, ref: string, code: string) {
  const r = await ctx.store.table('repairs').findOne({ gestionale_ref: ref });
  if (!r) throw NotFound('Riparazione non trovata');
  const valid = r.status === 'ready' && !!r.pickup_code_hash && safeEqual(sha256(code.toUpperCase()), r.pickup_code_hash);
  await audit(ctx, { actorKind: 'gestionale', action: valid ? 'repair.pickup_verified' : 'repair.pickup_rejected', entity: 'repair', entityId: r.id });
  if (!valid) return { valid: false as const };
  const customer = await ctx.store.table('users').get(r.customer_user_id);
  return { valid: true as const, customerName: customer?.full_name ?? '', delegateName: r.pickup_delegate_name };
}

/* ------------------------------------------------------------------ */
/* Integrazione gestionale                                             */
/* ------------------------------------------------------------------ */

export async function upsertRepairFromGestionale(ctx: Ctx, input: GestionaleRepairUpsert): Promise<RepairRow> {
  const t = ctx.store.table('repairs');
  const customer = await ctx.store.table('users').get(input.customerId);
  const device = await ctx.store.table('devices').get(input.deviceId);
  if (!customer || customer.deleted_at || !device) throw BadRequest('Cliente o dispositivo sconosciuto');
  if (!(await canAccessDevice(ctx, customer.id, device))) throw BadRequest('Il dispositivo non appartiene al cliente');

  const existing = await t.findOne({ gestionale_ref: input.ref });
  const now = nowIso(ctx);
  if (existing) {
    return t.update(
      existing.id,
      {
        problem_summary: input.problemSummary,
        technician_name: input.technicianName ?? existing.technician_name,
        estimated_ready_at: input.estimatedReadyAt ?? existing.estimated_ready_at,
        version: existing.version + 1,
        updated_at: now,
      },
      { expectVersion: existing.version },
    );
  }
  let repair: RepairRow;
  try {
    repair = await t.insert({
      id: uuid(),
      code: input.code,
      gestionale_ref: input.ref,
      customer_user_id: customer.id,
      org_id: device.org_id,
      device_id: device.id,
      booking_id: input.bookingId ?? null,
      status: 'received',
      status_changed_at: input.intakeAt,
      problem_summary: input.problemSummary,
      technician_name: input.technicianName ?? null,
      intake_at: input.intakeAt,
      estimated_ready_at: input.estimatedReadyAt ?? null,
      ready_at: null,
      completed_at: null,
      pickup_code_hash: null,
      pickup_code_enc: null,
      pickup_delegate_name: null,
      pickup_reminder_sent_at: null,
      version: 1,
      created_at: now,
      updated_at: now,
    });
  } catch (err) {
    if (err instanceof UniqueViolation) return (await t.findOne({ gestionale_ref: input.ref }))!;
    throw err;
  }
  if (input.bookingId) {
    const booking = await ctx.store.table('bookings').get(input.bookingId);
    if (booking && booking.customer_user_id === customer.id) {
      await ctx.store.table('bookings').update(booking.id, { status: 'completed', updated_at: now });
    }
  }
  await audit(ctx, { actorKind: 'gestionale', action: 'repair.created', entity: 'repair', entityId: repair.id });
  const result = await applyRepairEvent(ctx, input.ref, {
    eventId: `${input.ref}:intake`,
    status: input.status,
    occurredAt: input.intakeAt,
    technicianName: input.technicianName,
    estimatedReadyAt: input.estimatedReadyAt,
    publicNote: 'Dispositivo registrato in negozio.',
  });
  // Scheda aperta già in «ricevuto»: lo stato non cambia, ma il cliente va avvisato.
  if (!result.statusChanged && result.repair.status === 'received') {
    await notify(ctx, { userId: customer.id, type: 'repair.received', params: { model: device.model }, path: routes.repair(repair.id) });
  }
  return result.repair;
}

export interface ApplyResult {
  repair: RepairRow;
  duplicate: boolean;
  statusChanged: boolean;
}

/**
 * Applica un evento di stato. Idempotente su `eventId`; gli eventi fuori
 * ordine entrano in timeline senza far tornare indietro lo stato; gli stati
 * finali non si riaprono.
 */
export async function applyRepairEvent(
  ctx: Ctx,
  ref: string,
  ev: GestionaleRepairEvent,
  opts: { source?: RepairEventRow['source']; notify?: boolean } = {},
): Promise<ApplyResult> {
  const repairs = ctx.store.table('repairs');
  const events = ctx.store.table('repair_events');
  const existing = await events.findOne({ external_event_id: ev.eventId });
  const initial = await repairs.findOne({ gestionale_ref: ref });
  if (!initial) throw NotFound('Riparazione non trovata');
  if (existing) return { repair: initial, duplicate: true, statusChanged: false };

  try {
    await events.insert({
      id: uuid(),
      repair_id: initial.id,
      status: ev.status,
      occurred_at: ev.occurredAt,
      public_note: ev.publicNote ?? null,
      technician_name: ev.technicianName ?? null,
      photos: (ev.photos ?? []).map((p) => ({ id: uuid(), url: p.url, caption: p.caption ?? null, stage: p.stage })),
      external_event_id: ev.eventId,
      source: opts.source ?? 'gestionale',
      created_at: nowIso(ctx),
    });
  } catch (err) {
    if (err instanceof UniqueViolation) return { repair: initial, duplicate: true, statusChanged: false };
    throw err;
  }

  // Aggiornamento con concorrenza ottimistica (un nuovo tentativo in caso di conflitto).
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = attempt === 0 ? initial : (await repairs.get(initial.id))!;
    const terminal = REPAIR_TERMINAL_STATUSES.includes(r.status);
    const inOrder = new Date(ev.occurredAt).getTime() >= new Date(r.status_changed_at).getTime();
    const changeStatus = !terminal && inOrder && ev.status !== r.status;
    const prevEta = r.estimated_ready_at;
    const patch: Partial<RepairRow> = {
      version: r.version + 1,
      updated_at: nowIso(ctx),
      ...(ev.technicianName ? { technician_name: ev.technicianName } : {}),
      ...(ev.estimatedReadyAt && !terminal ? { estimated_ready_at: ev.estimatedReadyAt } : {}),
    };
    let code: string | null = null;
    if (changeStatus) {
      patch.status = ev.status;
      patch.status_changed_at = ev.occurredAt;
      // Le schede del gestionale collegate con il codice non hanno codice di
      // ritiro in app: in negozio si ritira con la ricevuta.
      if (ev.status === 'ready') {
        patch.ready_at = ev.occurredAt;
        patch.pickup_reminder_sent_at = null;
        if (!r.gestionale_ref.startsWith('gdb:')) {
          code = pickupCode();
          patch.pickup_code_hash = sha256(code);
          patch.pickup_code_enc = ctx.cipher.encrypt(code);
        }
      }
      if (ev.status === 'delivered' || ev.status === 'cancelled') {
        patch.completed_at = ev.occurredAt;
        patch.pickup_code_hash = null;
        patch.pickup_code_enc = null;
      }
    }
    let updated: RepairRow;
    try {
      updated = await repairs.update(r.id, patch, { expectVersion: r.version });
    } catch (err) {
      if (err instanceof VersionConflict && attempt < 2) continue;
      throw err;
    }
    await audit(ctx, {
      actorKind: opts.source === 'app' ? 'user' : 'gestionale',
      action: changeStatus ? 'repair.status_changed' : 'repair.event_recorded',
      entity: 'repair',
      entityId: r.id,
      meta: { from: r.status, to: ev.status, applied: changeStatus },
    });
    if (opts.notify !== false) await sideEffects(ctx, updated, ev, changeStatus, prevEta);
    return { repair: updated, duplicate: false, statusChanged: changeStatus };
  }
  throw Conflict('Aggiornamento concorrente, riprova');
}

async function sideEffects(
  ctx: Ctx,
  r: RepairRow,
  ev: GestionaleRepairEvent,
  changed: boolean,
  prevEta: string | null,
): Promise<void> {
  const device = await ctx.store.table('devices').get(r.device_id);
  const model = device?.model ?? 'dispositivo';
  const path = routes.repair(r.id);
  const base = { userId: r.customer_user_id, params: { model }, path };

  if (ev.partArrived) {
    await notify(ctx, { ...base, type: 'repair.part_arrived' });
  } else if (changed) {
    switch (r.status) {
      case 'received':
        await notify(ctx, { ...base, type: 'repair.received' });
        break;
      case 'ready':
        await notify(ctx, {
          ...base,
          type: 'repair.ready',
          ...(r.gestionale_ref.startsWith('gdb:') ? { params: { model, how: 'Porta con te la ricevuta.' } } : {}),
        });
        break;
      case 'delivered':
        await onDelivered(ctx, r, device);
        await notify(ctx, { ...base, type: 'repair.status', params: { model, statusText: REPAIR_STATUS_DESCRIPTIONS.delivered }, push: false });
        break;
      case 'awaiting_approval':
        // Se il preventivo è già pubblicato la notifica dedicata è già partita.
        if ((await currentQuote(ctx, r.id))?.status !== 'pending') {
          await notify(ctx, { ...base, type: 'repair.status', params: { model, statusText: 'il preventivo è in preparazione.' } });
        }
        break;
      default:
        await notify(ctx, {
          ...base,
          type: 'repair.status',
          params: { model, statusText: REPAIR_STATUS_DESCRIPTIONS[r.status] },
          push: r.status !== 'testing',
        });
    }
  }
  // Ritardo rilevante: la data prevista slitta di oltre 24 ore.
  if (ev.estimatedReadyAt && prevEta && !REPAIR_TERMINAL_STATUSES.includes(r.status)) {
    const delay = new Date(ev.estimatedReadyAt).getTime() - new Date(prevEta).getTime();
    if (delay > DAY) {
      await notify(ctx, { ...base, type: 'repair.delayed', params: { model, when: formatDateTime(ev.estimatedReadyAt) } });
    }
  }
}

async function onDelivered(ctx: Ctx, r: RepairRow, device: DeviceRow | null): Promise<void> {
  if (!device) return;
  const quote = await currentQuote(ctx, r.id);
  const lines = quote && quote.status === 'approved' ? await ctx.store.table('quote_lines').findMany({ quote_id: quote.id }) : [];
  const months = Math.max(0, ...lines.map((l) => l.warranty_months ?? 0)) || ctx.config.SHOP_WARRANTY_MONTHS;
  const deliveredAt = new Date(r.completed_at ?? nowIso(ctx));
  const until = addMonths(deliveredAt, months).toISOString().slice(0, 10);
  if (!device.shop_warranty_until || device.shop_warranty_until < until) {
    await ctx.store.table('devices').update(device.id, { shop_warranty_until: until });
  }
  const customer = await ctx.store.table('users').get(r.customer_user_id);
  const parts = lines.filter((l) => l.kind === 'part');
  await generatePdfDocument(ctx, {
    ownerUserId: r.customer_user_id,
    kind: 'warranty',
    title: `Garanzia riparazione ${r.code}`,
    subtitle: device.model,
    deviceId: device.id,
    repairId: r.id,
    sections: [
      {
        heading: 'Riparazione',
        rows: [
          ['Cliente', customer?.full_name ?? ''],
          ['Dispositivo', device.model],
          ['Riparazione n.', r.code],
          ['Intervento', r.problem_summary],
          ...parts.map((p): [string, string] => ['Ricambio', `${p.description}${p.part_tier ? ` (${PART_TIER_LABELS[p.part_tier]})` : ''}`]),
          ['Consegnata il', formatDate(deliveredAt.toISOString())],
          ['Garanzia valida fino al', formatDate(`${until}T12:00:00Z`)],
        ],
      },
      {
        heading: 'Condizioni',
        paragraphs: [
          `La garanzia Bottega Tech copre per ${months} mesi i difetti del ricambio installato e della lavorazione eseguita.`,
          'Non copre danni accidentali, contatto con liquidi, uso improprio o interventi successivi di terzi.',
          'Restano salvi i diritti del consumatore previsti dal Codice del consumo (D.Lgs. 206/2005).',
        ],
      },
    ],
  });
}
