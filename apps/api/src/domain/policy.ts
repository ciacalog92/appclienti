import { NotFound } from '../lib/errors';
import type { BookingRow, DeviceRow, DocumentRow, MembershipRow, RepairRow, SubscriptionRow } from '../infra/store/schema';
import type { Ctx } from './context';

/**
 * Regole di accesso ai dati, in un solo posto.
 *
 * Un utente vede un dispositivo (e ciò che vi è collegato) se:
 *  1. ne è proprietario;
 *  2. è owner/admin attivo della famiglia o azienda a cui appartiene;
 *  3. il dispositivo gli è assegnato ed è membro attivo dell'organizzazione.
 * In tutti gli altri casi la risposta è 404, per non rivelare che il dato esiste.
 */

const ADMIN_ROLES = new Set(['owner', 'admin']);

async function membership(ctx: Ctx, orgId: string, userId: string): Promise<MembershipRow | null> {
  return ctx.store.table('memberships').findOne({ org_id: orgId, user_id: userId, status: 'active' });
}

export async function adminOrgIds(ctx: Ctx, userId: string): Promise<string[]> {
  const rows = await ctx.store.table('memberships').findMany({ user_id: userId, status: 'active', role: { in: ['owner', 'admin'] } });
  return rows.map((r) => r.org_id);
}

export async function canAccessDevice(ctx: Ctx, userId: string, device: DeviceRow): Promise<boolean> {
  if (device.owner_user_id === userId) return true;
  if (!device.org_id) return false;
  const m = await membership(ctx, device.org_id, userId);
  if (!m) return false;
  return ADMIN_ROLES.has(m.role) || device.assigned_user_id === userId;
}

/** Gestire = modificare, archiviare, coprire con un piano. L'assegnatario può solo vedere. */
export async function canManageDevice(ctx: Ctx, userId: string, device: DeviceRow): Promise<boolean> {
  if (device.owner_user_id === userId) return true;
  if (!device.org_id) return false;
  const m = await membership(ctx, device.org_id, userId);
  return !!m && ADMIN_ROLES.has(m.role);
}

export async function accessibleDevices(ctx: Ctx, userId: string): Promise<DeviceRow[]> {
  const t = ctx.store.table('devices');
  const own = await t.findMany({ owner_user_id: userId, archived_at: null });
  const orgs = await adminOrgIds(ctx, userId);
  const orgDevices = orgs.length ? await t.findMany({ org_id: { in: orgs }, archived_at: null }) : [];
  const assigned = await t.findMany({ assigned_user_id: userId, archived_at: null });
  const all = new Map<string, DeviceRow>();
  for (const d of [...own, ...orgDevices]) all.set(d.id, d);
  for (const d of assigned) if (await canAccessDevice(ctx, userId, d)) all.set(d.id, d);
  return [...all.values()].sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || a.created_at.localeCompare(b.created_at));
}

export async function requireDevice(ctx: Ctx, userId: string, deviceId: string, opts: { manage?: boolean } = {}): Promise<DeviceRow> {
  const device = await ctx.store.table('devices').get(deviceId);
  if (!device || device.archived_at) throw NotFound('Dispositivo non trovato');
  const ok = opts.manage ? await canManageDevice(ctx, userId, device) : await canAccessDevice(ctx, userId, device);
  if (!ok) throw NotFound('Dispositivo non trovato');
  return device;
}

export async function canAccessRepair(ctx: Ctx, userId: string, repair: RepairRow): Promise<boolean> {
  if (repair.customer_user_id === userId) return true;
  const device = await ctx.store.table('devices').get(repair.device_id);
  return !!device && (await canAccessDevice(ctx, userId, device));
}

export async function requireRepair(ctx: Ctx, userId: string, repairId: string): Promise<RepairRow> {
  const repair = await ctx.store.table('repairs').get(repairId);
  if (!repair || !(await canAccessRepair(ctx, userId, repair))) throw NotFound('Riparazione non trovata');
  return repair;
}

export async function accessibleRepairs(ctx: Ctx, userId: string): Promise<RepairRow[]> {
  const t = ctx.store.table('repairs');
  const own = await t.findMany({ customer_user_id: userId });
  const deviceIds = (await accessibleDevices(ctx, userId)).map((d) => d.id);
  const viaDevices = deviceIds.length ? await t.findMany({ device_id: { in: deviceIds } }) : [];
  const all = new Map<string, RepairRow>();
  for (const r of [...own, ...viaDevices]) all.set(r.id, r);
  return [...all.values()].sort((a, b) => b.intake_at.localeCompare(a.intake_at));
}

/**
 * Può rispondere a un preventivo chi vede la riparazione: il cliente, il proprietario
 * del dispositivo, titolare e amministratori del gruppo, o il membro a cui è assegnato.
 * Se un membro non può approvare da solo (permesso, limite o budget) la sua
 * approvazione diventa una richiesta al responsabile: vedi domain/budget.ts.
 */
export async function canApproveQuote(ctx: Ctx, userId: string, repair: RepairRow): Promise<boolean> {
  return canAccessRepair(ctx, userId, repair);
}

export async function requireBooking(ctx: Ctx, userId: string, bookingId: string): Promise<BookingRow> {
  const booking = await ctx.store.table('bookings').get(bookingId);
  if (!booking) throw NotFound('Prenotazione non trovata');
  if (booking.customer_user_id === userId) return booking;
  const device = await ctx.store.table('devices').get(booking.device_id);
  if (device && (await canAccessDevice(ctx, userId, device))) return booking;
  throw NotFound('Prenotazione non trovata');
}

export async function canAccessDocument(ctx: Ctx, userId: string, doc: DocumentRow): Promise<boolean> {
  if (doc.owner_user_id === userId) return true;
  if (doc.repair_id) {
    const repair = await ctx.store.table('repairs').get(doc.repair_id);
    if (repair && (await canAccessRepair(ctx, userId, repair))) return true;
  }
  if (doc.device_id) {
    const device = await ctx.store.table('devices').get(doc.device_id);
    if (device && (await canManageDevice(ctx, userId, device))) return true;
  }
  return false;
}

export async function requireDocument(ctx: Ctx, userId: string, documentId: string): Promise<DocumentRow> {
  const doc = await ctx.store.table('documents').get(documentId);
  if (!doc || !(await canAccessDocument(ctx, userId, doc))) throw NotFound('Documento non trovato');
  return doc;
}

export async function canAccessSubscription(ctx: Ctx, userId: string, sub: SubscriptionRow): Promise<boolean> {
  if (sub.owner_user_id === userId) return true;
  if (!sub.org_id) return false;
  const m = await membership(ctx, sub.org_id, userId);
  return !!m && ADMIN_ROLES.has(m.role);
}

export async function requireSubscription(ctx: Ctx, userId: string, id: string): Promise<SubscriptionRow> {
  const sub = await ctx.store.table('subscriptions').get(id);
  if (!sub || !(await canAccessSubscription(ctx, userId, sub))) throw NotFound('Piano non trovato');
  return sub;
}
