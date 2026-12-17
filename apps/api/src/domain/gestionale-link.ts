import type { DeviceCategory, RepairStatus } from '@bottega/shared';
import { uuid } from '../lib/crypto';
import { romeLocalToUtc } from '../lib/time';
import { BadRequest, Conflict, NotEnabled, NotFound, RateLimited } from '../lib/errors';
import type { SchedaGestionale } from '../infra/gestionale/types';
import type { RepairRow } from '../infra/store/schema';
import { UniqueViolation } from '../infra/store/types';
import { audit } from './audit';
import { nowIso, type Actor, type Ctx } from './context';
import { applyRepairEvent, upsertRepairFromGestionale } from './repairs';

/**
 * Collegamento delle schede del gestionale all'account del cliente.
 *
 * Il cliente inserisce (o inquadra) il codice stampato sulla ricevuta: è
 * l'unico modo per vedere una riparazione, mai la ricerca per nome o telefono.
 * Lo stato si aggiorna rileggendo la scheda: all'apertura dell'app, nei job
 * pianificati e quando il gestionale avvisa che una scheda è cambiata.
 */

export const GDB_PREFIX = 'gdb:';
export const isLinkedRepair = (r: Pick<RepairRow, 'gestionale_ref'>) => r.gestionale_ref.startsWith(GDB_PREFIX);

const STATI: Record<string, { status: RepairStatus; note?: string }> = {
  accettata: { status: 'received' },
  diagnosi: { status: 'diagnosis' },
  attesa_ricambi: { status: 'awaiting_part' },
  in_lavorazione: { status: 'in_repair' },
  pronta: { status: 'ready' },
  non_riparabile: { status: 'ready', note: 'Il dispositivo non è riparabile: puoi passare a ritirarlo.' },
  consegnata: { status: 'delivered' },
  annullata: { status: 'cancelled' },
};

/** Codice della ricevuta: 8 caratteri, maiuscole e cifre senza 0/O/1/I. Accetta spazi e trattini. */
export function normalizeLinkCode(raw: string): string | null {
  const c = raw.toUpperCase().replace(/[\s-]/g, '');
  return /^[A-HJ-NP-Z2-9]{8}$/.test(c) ? c : null;
}

function category(tipo: string | null, modello: string | null): DeviceCategory {
  const t = `${tipo ?? ''} ${modello ?? ''}`.toLowerCase();
  if (t.includes('ipad')) return 'ipad';
  if (t.includes('mac')) return 'mac';
  if (t.includes('watch')) return 'watch';
  return 'iphone';
}

/** La scheda ha solo il giorno: si considera pronta a fine pomeriggio, ora di Siena. */
const eta = (day: string) => romeLocalToUtc(day.slice(0, 10), 18, 0).toISOString();
const label = (s: SchedaGestionale) => (s.modello || s.tipo || 'Dispositivo').trim().slice(0, 80);
const repairCode = (s: SchedaGestionale) => `BT-${String(s.numero).padStart(5, '0')}`;

function requireSource(ctx: Ctx) {
  const find = ctx.gestionale.findSchede?.bind(ctx.gestionale);
  if (!find) throw NotEnabled('Il collegamento delle riparazioni con il codice non è attivo');
  return find;
}

/** Collega una scheda all'account. Una scheda appartiene a un solo account. */
export async function linkRepair(ctx: Ctx, actor: Actor, rawCode: string): Promise<{ repairId: string; alreadyLinked: boolean }> {
  const find = requireSource(ctx);
  const since = new Date(ctx.clock.now().getTime() - 60 * 60_000).toISOString();
  const failed = await ctx.store.table('audit_log').count({ actor_id: actor.userId, action: 'repair.link_failed', at: { gte: since } });
  if (failed >= 10) throw RateLimited('Troppi codici sbagliati: riprova tra un\'ora o chiedi in negozio');
  const code = normalizeLinkCode(rawCode);
  if (!code) throw BadRequest('Il codice ha 8 caratteri, per esempio ABCD-2345');
  const [scheda] = await find({ codes: [code] });
  if (!scheda) {
    await audit(ctx, { actorKind: 'user', actorId: actor.userId, action: 'repair.link_failed' });
    throw NotFound('Codice non trovato: controlla la ricevuta e riprova');
  }
  const ref = GDB_PREFIX + scheda.id;
  const existing = await ctx.store.table('repairs').findOne({ gestionale_ref: ref });
  if (existing) {
    if (existing.customer_user_id !== actor.userId) throw Conflict('Questa riparazione è già collegata a un altro account. Chiedi in negozio.');
    await applyScheda(ctx, existing, scheda);
    return { repairId: existing.id, alreadyLinked: true };
  }

  const device = await deviceFor(ctx, actor.userId, scheda);
  const intakeAt = scheda.storia[0]?.ts ?? scheda.created_at;
  const repair = await upsertRepairFromGestionale(ctx, {
    ref,
    code: repairCode(scheda),
    customerId: actor.userId,
    deviceId: device,
    status: 'received',
    problemSummary: (scheda.difetto || 'Riparazione').slice(0, 500),
    intakeAt,
    ...(scheda.consegna_prevista ? { estimatedReadyAt: eta(scheda.consegna_prevista) } : {}),
  });
  await audit(ctx, { actorKind: 'user', actorId: actor.userId, action: 'repair.linked', entity: 'repair', entityId: repair.id });
  // Al primo collegamento la storia passata entra in timeline senza notifiche.
  await applyScheda(ctx, repair, scheda, false);
  return { repairId: repair.id, alreadyLinked: false };
}

async function deviceFor(ctx: Ctx, userId: string, s: SchedaGestionale): Promise<string> {
  const t = ctx.store.table('devices');
  const model = label(s);
  const mine = await t.findMany({ owner_user_id: userId, archived_at: null });
  const same = mine.find((d) => d.model.toLowerCase() === model.toLowerCase());
  if (same) return same.id;
  try {
    const row = await t.insert({
      id: uuid(),
      owner_user_id: userId,
      org_id: null,
      assigned_user_id: null,
      category: category(s.tipo, s.modello),
      model,
      capacity_gb: null,
      color: null,
      nickname: null,
      serial_enc: null,
      serial_last4: null,
      imei_enc: null,
      imei_last4: null,
      purchase_date: null,
      apple_warranty_until: null,
      shop_warranty_until: null,
      is_primary: mine.length === 0,
      created_at: nowIso(ctx),
      archived_at: null,
    });
    return row.id;
  } catch (err) {
    if (err instanceof UniqueViolation) throw Conflict('Riprova tra un istante');
    throw err;
  }
}

/** Porta nella timeline dell'app i passaggi di stato della scheda (idempotente). */
async function applyScheda(ctx: Ctx, repair: RepairRow, s: SchedaGestionale, notify = true): Promise<void> {
  const steps = s.storia.length ? s.storia : [{ stato: s.stato, ts: s.updated_at }];
  for (const [i, h] of steps.entries()) {
    const m = STATI[h.stato];
    if (!m || !h.ts) continue;
    await applyRepairEvent(ctx, repair.gestionale_ref, {
      eventId: `${repair.gestionale_ref}:${i}:${h.stato}`,
      status: m.status,
      occurredAt: new Date(h.ts).toISOString(),
      ...(m.note ? { publicNote: m.note } : {}),
      ...(i === 0 && s.consegna_prevista ? { estimatedReadyAt: eta(s.consegna_prevista) } : {}),
    }, { notify });
  }
}

const lastSync = new Map<string, number>();

/**
 * Rilegge dal gestionale le schede collegate e ancora aperte. `minAgeMs`
 * evita di rileggere la stessa scheda a ogni apertura dell'app.
 */
export async function syncLinkedRepairs(ctx: Ctx, filter: { userId?: string; schedaIds?: string[] }, minAgeMs = 0): Promise<number> {
  const find = ctx.gestionale.findSchede?.bind(ctx.gestionale);
  if (!find) return 0;
  const t = ctx.store.table('repairs');
  let rows: RepairRow[];
  if (filter.schedaIds) {
    rows = [];
    for (const id of filter.schedaIds.slice(0, 50)) {
      const r = await t.findOne({ gestionale_ref: GDB_PREFIX + id });
      if (r) rows.push(r);
    }
  } else {
    rows = (await t.findMany(filter.userId ? { customer_user_id: filter.userId } : {})).filter(
      (r) => isLinkedRepair(r) && !['delivered', 'cancelled'].includes(r.status),
    );
  }
  const now = ctx.clock.now().getTime();
  rows = rows.filter((r) => now - (lastSync.get(r.id) ?? 0) >= minAgeMs);
  let applied = 0;
  for (let i = 0; i < rows.length; i += 50) {
    const batch = rows.slice(i, i + 50);
    const schede = await find({ ids: batch.map((r) => r.gestionale_ref.slice(GDB_PREFIX.length)) });
    for (const r of batch) {
      lastSync.set(r.id, now);
      const s = schede.find((x) => GDB_PREFIX + x.id === r.gestionale_ref);
      if (s) {
        await applyScheda(ctx, r, s);
        applied++;
      }
    }
  }
  if (lastSync.size > 5000) lastSync.clear();
  return applied;
}

/** Sincronizzazione all'apertura: mai bloccante se il gestionale non risponde. */
export async function syncForUser(ctx: Ctx, userId: string): Promise<void> {
  try {
    await syncLinkedRepairs(ctx, { userId }, 60_000);
  } catch (err) {
    ctx.log.warn('Sincronizzazione con il gestionale non riuscita', { error: String(err) });
  }
}
