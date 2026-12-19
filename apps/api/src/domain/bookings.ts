import {
  REPAIR_OPEN_STATUSES,
  BOOKING_STATUS_LABELS,
  PROBLEM_CATEGORY_LABELS,
  SERVICE_MODE_LABELS,
  formatTime,
  formatWeekday,
  routes,
  type BookingCreateInput,
  type BookingDTO,
  type DeviceCategory,
  type LocationDTO,
  type PriceEstimateDTO,
  type ProblemCategory,
  type ServiceMode,
  type SignedLinkDTO,
  type SlotDTO,
} from '@bottega/shared';
import { uuid } from '../lib/crypto';
import { Conflict, NotFound, Validation } from '../lib/errors';
import { HOUR, MINUTE, romeDate } from '../lib/time';
import type { BookingRow, DeviceRow, LocationRow } from '../infra/store/schema';
import { audit } from './audit';
import { nowIso, type Actor, type Ctx } from './context';
import { signedUrl } from './documents';
import { notify } from './notifications';
import { requireBooking, requireDevice } from './policy';
import { estimate } from './pricing';

const MIN_CHANGE_NOTICE_MS = 2 * HOUR;

export function toLocationDTO(l: LocationRow): LocationDTO {
  return { id: l.id, name: l.name, address: l.address, phone: l.phone, openingHours: l.opening_hours, serviceModes: l.service_modes };
}

export async function listLocations(ctx: Ctx): Promise<LocationDTO[]> {
  return (await ctx.store.table('locations').findMany({ active: true })).map(toLocationDTO);
}

async function requireLocation(ctx: Ctx, id: string, mode?: ServiceMode): Promise<LocationRow> {
  const l = await ctx.store.table('locations').get(id);
  if (!l || !l.active) throw NotFound('Sede non trovata');
  if (mode && !l.service_modes.includes(mode)) throw Validation('Modalità non disponibile per questa sede');
  return l;
}

export async function getSlots(
  ctx: Ctx,
  q: { locationId: string; serviceMode: ServiceMode; from?: string; days: number },
): Promise<SlotDTO[]> {
  await requireLocation(ctx, q.locationId, q.serviceMode);
  const today = romeDate(ctx.clock.now());
  const from = q.from && q.from > today ? q.from : today;
  const now = ctx.clock.now().getTime();
  const slots = await ctx.gestionale.getSlots({ locationId: q.locationId, serviceMode: q.serviceMode, from, days: q.days });
  return slots.filter((s) => new Date(s.startsAt).getTime() > now);
}

export async function getEstimate(ctx: Ctx, actor: Actor, deviceId: string, problem: ProblemCategory): Promise<PriceEstimateDTO> {
  const device = await requireDevice(ctx, actor.userId, deviceId);
  return estimate(ctx, device, problem);
}

/** Cosa preparare prima dell'appuntamento. */
export function bookingChecklist(category: DeviceCategory, problem: ProblemCategory, mode: ServiceMode): string[] {
  const findMy: Record<DeviceCategory, string> = {
    iphone: 'Disattiva Dov’è (Trova il mio iPhone): Impostazioni › il tuo nome › Dov’è.',
    ipad: 'Disattiva Dov’è (Trova il mio iPad): Impostazioni › il tuo nome › Dov’è.',
    mac: 'Disattiva Dov’è sul Mac: Impostazioni di Sistema › il tuo nome › iCloud › Dov’è.',
    watch: 'Dall’app Watch sull’iPhone, separa l’Apple Watch: così si disattiva il blocco attivazione.',
  };
  const list = [
    category === 'mac'
      ? 'Fai un backup completo con Time Machine o su iCloud prima della consegna.'
      : 'Fai un backup completo su iCloud o sul computer prima della consegna.',
    findMy[category],
    'Porta un documento d’identità.',
  ];
  if (problem === 'charging') list.push('Porta il tuo cavo e il tuo alimentatore: ci aiutano a capire il problema.');
  if (problem === 'water') list.push('Non provare a ricaricarlo e non usare il riso: spegnilo e portalo il prima possibile.');
  if (mode === 'home_pickup') list.push('Tieni il dispositivo pronto nella fascia oraria scelta.');
  if (mode === 'courier') list.push('Riceverai le istruzioni per l’imballo. Togli SIM e custodia.');
  list.push('Il codice di sblocco te lo chiederemo solo di persona, se serve per il collaudo. Mai in chat o al telefono.');
  return list;
}

export async function toBookingDTO(ctx: Ctx, b: BookingRow, device?: DeviceRow, location?: LocationRow): Promise<BookingDTO> {
  const d = device ?? (await ctx.store.table('devices').get(b.device_id));
  const l = location ?? (await ctx.store.table('locations').get(b.location_id));
  if (!d || !l) throw NotFound('Prenotazione non trovata');
  const changeable = isOpen(b) && !tooLate(ctx, b);
  return {
    id: b.id,
    status: b.status,
    statusLabel: BOOKING_STATUS_LABELS[b.status],
    device: { id: d.id, model: d.model, category: d.category },
    location: toLocationDTO(l),
    serviceMode: b.service_mode,
    serviceModeLabel: SERVICE_MODE_LABELS[b.service_mode],
    startsAt: b.starts_at,
    endsAt: b.ends_at,
    problemCategory: b.problem_category,
    problemLabel: PROBLEM_CATEGORY_LABELS[b.problem_category],
    problemDescription: b.problem_description,
    estimate: d.archived_at ? null : await estimate(ctx, d, b.problem_category),
    checklist: bookingChecklist(d.category, b.problem_category, b.service_mode),
    canModify: changeable,
    canCancel: changeable,
  };
}

export async function createBooking(ctx: Ctx, actor: Actor, input: BookingCreateInput): Promise<BookingDTO> {
  const device = await requireDevice(ctx, actor.userId, input.deviceId);
  const location = await requireLocation(ctx, input.locationId, input.serviceMode);
  const user = await ctx.store.table('users').get(actor.userId);
  const open = await ctx.store.table('bookings').findMany({ device_id: device.id, status: { in: ['requested', 'confirmed'] } });
  if (open.some((b) => new Date(b.starts_at) > ctx.clock.now())) {
    throw Conflict('Hai già un appuntamento per questo dispositivo: puoi modificarlo dalla prenotazione.');
  }
  const inRepair = await ctx.store.table('repairs').findOne({ device_id: device.id, status: { in: [...REPAIR_OPEN_STATUSES] } });
  if (inRepair) throw Conflict('Questo dispositivo è già in laboratorio: segui la riparazione in corso.');
  const id = uuid();
  const problemDescription = input.problemDescription ?? '';
  const result = await ctx.gestionale.createBooking({
    bookingId: id,
    customerId: actor.userId,
    customerName: user?.full_name ?? '',
    deviceId: device.id,
    deviceModel: device.model,
    locationId: location.id,
    serviceMode: input.serviceMode,
    slotId: input.slotId,
    problemCategory: input.problemCategory,
    problemDescription,
  });
  const est = await estimate(ctx, device, input.problemCategory);
  const now = nowIso(ctx);
  const row = await ctx.store.table('bookings').insert({
    id,
    customer_user_id: actor.userId,
    device_id: device.id,
    location_id: location.id,
    service_mode: input.serviceMode,
    slot_id: input.slotId,
    starts_at: result.startsAt,
    ends_at: result.endsAt,
    problem_category: input.problemCategory,
    problem_description: problemDescription,
    est_min_cents: est.minCents,
    est_max_cents: est.maxCents,
    status: result.status,
    gestionale_ref: result.ref,
    reminder_sent_at: null,
    created_at: now,
    updated_at: now,
    cancelled_at: null,
  });
  await audit(ctx, { actorKind: 'user', actorId: actor.userId, action: 'booking.created', entity: 'booking', entityId: row.id });
  if (row.status === 'confirmed') {
    await notify(ctx, {
      userId: actor.userId,
      type: 'booking.confirmed',
      params: { model: device.model, when: `${formatWeekday(row.starts_at)} alle ${formatTime(row.starts_at)}` },
      path: routes.booking(row.id),
    });
  }
  return toBookingDTO(ctx, row, device, location);
}

export async function listBookings(ctx: Ctx, actor: Actor): Promise<BookingDTO[]> {
  const rows = await ctx.store.table('bookings').findMany({ customer_user_id: actor.userId }, { orderBy: 'starts_at', desc: true });
  return Promise.all(rows.map((b) => toBookingDTO(ctx, b)));
}

export async function getBooking(ctx: Ctx, actor: Actor, id: string): Promise<BookingDTO> {
  return toBookingDTO(ctx, await requireBooking(ctx, actor.userId, id));
}

const isOpen = (b: BookingRow) => b.status === 'confirmed' || b.status === 'requested';
const tooLate = (ctx: Ctx, b: BookingRow) => new Date(b.starts_at).getTime() - ctx.clock.now().getTime() < MIN_CHANGE_NOTICE_MS;

function assertChangeable(ctx: Ctx, b: BookingRow) {
  if (!isOpen(b)) throw Conflict('Questa prenotazione non si può più modificare');
  if (tooLate(ctx, b)) {
    throw Conflict('Mancano meno di 2 ore: per modifiche chiama il negozio');
  }
}

export async function rescheduleBooking(ctx: Ctx, actor: Actor, id: string, slotId: string): Promise<BookingDTO> {
  const b = await requireBooking(ctx, actor.userId, id);
  if (b.customer_user_id !== actor.userId) throw NotFound('Prenotazione non trovata');
  assertChangeable(ctx, b);
  if (!slotId.startsWith(`${b.location_id}|${b.service_mode}|`)) throw Validation('Scegli un orario della stessa sede e modalità');
  const result = await ctx.gestionale.rescheduleBooking(b.gestionale_ref ?? b.id, slotId);
  const row = await ctx.store.table('bookings').update(b.id, {
    slot_id: slotId,
    starts_at: result.startsAt,
    ends_at: result.endsAt,
    status: result.status,
    reminder_sent_at: null,
    updated_at: nowIso(ctx),
  });
  await audit(ctx, { actorKind: 'user', actorId: actor.userId, action: 'booking.rescheduled', entity: 'booking', entityId: b.id });
  return toBookingDTO(ctx, row);
}

export async function cancelBooking(ctx: Ctx, actor: Actor, id: string): Promise<BookingDTO> {
  const b = await requireBooking(ctx, actor.userId, id);
  if (b.customer_user_id !== actor.userId) throw NotFound('Prenotazione non trovata');
  assertChangeable(ctx, b);
  await ctx.gestionale.cancelBooking(b.gestionale_ref ?? b.id, 'Annullata dal cliente in app');
  const row = await ctx.store.table('bookings').update(b.id, { status: 'cancelled', cancelled_at: nowIso(ctx), updated_at: nowIso(ctx) });
  await audit(ctx, { actorKind: 'user', actorId: actor.userId, action: 'booking.cancelled', entity: 'booking', entityId: b.id });
  return toBookingDTO(ctx, row);
}

/* ---------------- calendario (.ics) ---------------- */

export async function calendarLink(ctx: Ctx, actor: Actor, id: string): Promise<SignedLinkDTO> {
  const b = await requireBooking(ctx, actor.userId, id);
  return signedUrl(ctx, 'ics', b.id, `/v1/public/bookings/${b.id}/calendar.ics`, 15 * MINUTE);
}

const icsDate = (iso: string) => iso.replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const icsText = (s: string) => s.replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1').replace(/\n/g, '\\n');

export async function bookingIcs(ctx: Ctx, bookingId: string): Promise<string> {
  const b = await ctx.store.table('bookings').get(bookingId);
  if (!b) throw NotFound('Prenotazione non trovata');
  const d = await ctx.store.table('devices').get(b.device_id);
  const l = await ctx.store.table('locations').get(b.location_id);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Bottega Tech//App clienti//IT',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${b.id}@bottegatech`,
    `DTSTAMP:${icsDate(nowIso(ctx))}`,
    `DTSTART:${icsDate(b.starts_at)}`,
    `DTEND:${icsDate(b.ends_at)}`,
    `SUMMARY:${icsText(`Bottega Tech · ${d?.model ?? 'riparazione'}`)}`,
    `LOCATION:${icsText(l ? `${l.name}, ${l.address}` : 'Bottega Tech')}`,
    `DESCRIPTION:${icsText(`${SERVICE_MODE_LABELS[b.service_mode]}. Ricorda il backup e di disattivare Dov’è.`)}`,
    b.status === 'cancelled' ? 'STATUS:CANCELLED' : 'STATUS:CONFIRMED',
    'BEGIN:VALARM',
    'TRIGGER:-PT2H',
    'ACTION:DISPLAY',
    'DESCRIPTION:Appuntamento Bottega Tech',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.join('\r\n') + '\r\n';
}

/* ---------------- promemoria ---------------- */

export async function runBookingReminders(ctx: Ctx): Promise<number> {
  const now = ctx.clock.now();
  const rows = await ctx.store.table('bookings').findMany({
    status: 'confirmed',
    reminder_sent_at: null,
    starts_at: { gt: now.toISOString() },
  });
  let sent = 0;
  for (const b of rows) {
    const until = new Date(b.starts_at).getTime() - now.getTime();
    if (until > 24 * HOUR || until < HOUR) continue;
    const d = await ctx.store.table('devices').get(b.device_id);
    await ctx.store.table('bookings').update(b.id, { reminder_sent_at: now.toISOString() });
    await notify(ctx, {
      userId: b.customer_user_id,
      type: 'booking.reminder',
      params: { model: d?.model ?? 'dispositivo', when: `${formatWeekday(b.starts_at)} alle ${formatTime(b.starts_at)}` },
      path: routes.booking(b.id),
    });
    sent++;
  }
  return sent;
}
