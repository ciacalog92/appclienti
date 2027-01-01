import { REPAIR_PROGRESS, type GestionaleQuote, type RepairStatus } from '@bottega/shared';
import { uuid } from '../lib/crypto';
import { Conflict, NotEnabled, NotFound } from '../lib/errors';
import { DAY, HOUR } from '../lib/time';
import type { Actor, Ctx } from './context';
import { requireBooking, requireRepair } from './policy';
import { estimate } from './pricing';
import { currentQuote, publishQuote } from './quotes';
import { applyRepairEvent, getRepair, upsertRepairFromGestionale } from './repairs';
import { postStaffMessage } from './support';

/**
 * Strumenti DEMO: simulano ciò che in produzione fa il gestionale del negozio,
 * passando dalle stesse funzioni usate dagli endpoint di integrazione.
 * Disponibili solo con DEMO_MODE=true e solo sui dati dell'utente.
 */

function assertDemo(ctx: Ctx) {
  if (!ctx.config.DEMO_MODE) throw NotEnabled('Strumenti demo disattivati');
}

const NOTES: Partial<Record<RepairStatus, string>> = {
  diagnosis: 'Il tecnico ha aperto il dispositivo e sta verificando i componenti.',
  awaiting_part: 'Ricambio ordinato al fornitore: arrivo previsto in 1–2 giorni lavorativi.',
  in_repair: 'Sostituzione in corso.',
  testing: 'Collaudo: schermo, touch, fotocamere, audio, ricarica, Face ID.',
  ready: 'Riparazione completata e collaudata. Puoi passare al ritiro.',
  delivered: 'Consegnato al cliente. Garanzia attiva.',
};

async function demoQuote(ctx: Ctx, repairId: string): Promise<GestionaleQuote> {
  const repair = (await ctx.store.table('repairs').get(repairId))!;
  const device = (await ctx.store.table('devices').get(repair.device_id))!;
  const booking = repair.booking_id ? await ctx.store.table('bookings').get(repair.booking_id) : null;
  const est = await estimate(ctx, device, booking?.problem_category ?? 'other');
  const option = est.options.find((o) => o.tier === 'premium') ?? est.options[0];
  const labor = 2500;
  const lines: GestionaleQuote['lines'] = option
    ? [
        {
          kind: 'part',
          description: option.repairType,
          partTier: option.tier ?? undefined,
          qty: 1,
          unitPriceCents: Math.max(0, option.priceCents - labor),
          isDowngrade: option.isDowngrade,
          warrantyMonths: option.warrantyMonths,
        },
        { kind: 'labor', description: 'Manodopera', qty: 1, unitPriceCents: Math.min(labor, option.priceCents) },
      ]
    : [{ kind: 'labor', description: 'Diagnosi approfondita e intervento', qty: 1, unitPriceCents: 4900 }];
  const latest = await currentQuote(ctx, repairId);
  return {
    version: (latest?.version ?? 0) + 1,
    validUntil: new Date(ctx.clock.now().getTime() + 7 * DAY).toISOString(),
    notes: 'Preventivo DEMO generato dal simulatore del gestionale.',
    lines,
  };
}

/** Porta la riparazione al passo successivo, come farebbe il banco. */
export async function advanceRepair(ctx: Ctx, actor: Actor, repairId: string) {
  assertDemo(ctx);
  const r = await requireRepair(ctx, actor.userId, repairId);
  if (r.customer_user_id !== actor.userId) throw NotFound('Riparazione non trovata');
  const quote = await currentQuote(ctx, r.id);
  let next: RepairStatus | null;
  let partArrived = false;
  switch (r.status) {
    case 'received':
      next = 'diagnosis';
      break;
    case 'diagnosis':
      await publishQuote(ctx, r.gestionale_ref, await demoQuote(ctx, r.id));
      return getRepair(ctx, actor, r.id);
    case 'awaiting_approval':
      if (!quote || quote.status === 'pending') throw Conflict('Approva o rifiuta il preventivo per andare avanti');
      next = quote.status === 'approved' ? 'awaiting_part' : 'ready';
      break;
    case 'awaiting_part':
      next = 'in_repair';
      partArrived = true;
      break;
    case 'delivered':
    case 'cancelled':
      next = null;
      break;
    default: {
      const i = REPAIR_PROGRESS.indexOf(r.status);
      next = REPAIR_PROGRESS[i + 1] ?? null;
    }
  }
  if (!next) throw Conflict('La riparazione è già conclusa');
  const now = ctx.clock.now();
  await applyRepairEvent(ctx, r.gestionale_ref, {
    eventId: `demo:${uuid()}`,
    status: next,
    occurredAt: new Date(Math.max(now.getTime(), new Date(r.status_changed_at).getTime() + 1000)).toISOString(),
    publicNote: next === 'ready' && quote?.status === 'rejected' ? 'Dispositivo pronto per la restituzione, senza intervento.' : NOTES[next],
    technicianName: r.technician_name ?? 'Tecnico demo',
    partArrived,
    ...(next === 'awaiting_part' ? { estimatedReadyAt: new Date(now.getTime() + 2 * DAY).toISOString() } : {}),
  });
  return getRepair(ctx, actor, r.id);
}

/** Simula l'accettazione in negozio: dalla prenotazione nasce la riparazione. */
export async function checkInBooking(ctx: Ctx, actor: Actor, bookingId: string) {
  assertDemo(ctx);
  const b = await requireBooking(ctx, actor.userId, bookingId);
  if (b.status !== 'confirmed' && b.status !== 'requested') throw Conflict('Prenotazione non attiva');
  const existing = await ctx.store.table('repairs').findOne({ booking_id: b.id });
  if (existing) return getRepair(ctx, actor, existing.id);
  const n = (await ctx.store.table('repairs').count()) + 140;
  const now = ctx.clock.now();
  const repair = await upsertRepairFromGestionale(ctx, {
    ref: `DEMO-${uuid().slice(0, 8)}`,
    code: `BT-${now.getUTCFullYear()}-${String(n).padStart(4, '0')}`,
    customerId: b.customer_user_id,
    deviceId: b.device_id,
    bookingId: b.id,
    status: 'received',
    problemSummary: b.problem_description || 'Verifica del problema segnalato in prenotazione',
    technicianName: 'Tecnico demo',
    estimatedReadyAt: new Date(now.getTime() + 2 * DAY + 4 * HOUR).toISOString(),
    intakeAt: now.toISOString(),
  });
  return getRepair(ctx, actor, repair.id);
}

/** Simula la risposta del tecnico in chat. */
export async function staffReply(ctx: Ctx, actor: Actor, ticketId: string) {
  assertDemo(ctx);
  const t = await ctx.store.table('support_tickets').get(ticketId);
  if (!t || t.user_id !== actor.userId) throw NotFound('Conversazione non trovata');
  await postStaffMessage(ctx, t.id, {
    authorName: 'Tecnico demo',
    body: 'Ciao, grazie per il messaggio! Ho visto la richiesta: se vuoi possiamo fissare un controllo in negozio, ci vogliono circa 15 minuti. (Risposta DEMO)',
  });
}
