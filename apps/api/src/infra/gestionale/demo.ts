import { createHash } from 'node:crypto';
import type { ServiceMode, SlotDTO } from '@bottega/shared';
import { Conflict } from '../../lib/errors';
import { HOUR, nextDate, romeDate, romeLocalToUtc, romeWeekday, type Clock } from '../../lib/time';
import type { Store } from '../store/types';
import type { BookingRequest, BookingResult, GestionaleClient } from './types';

/**
 * Simulatore del gestionale (modalità demo). Genera orari realistici per una
 * bottega di Siena e tiene conto delle prenotazioni già presenti.
 */

const HOLIDAYS = ['01-01', '01-06', '04-25', '05-01', '06-02', '08-15', '11-01', '12-01', '12-08', '12-25', '12-26'];

interface Window {
  from: [number, number];
  to: [number, number];
  step: number;
}

const RULES: Record<ServiceMode, { days: number[]; windows: Window[]; capacity: number; leadHours: number }> = {
  in_store: {
    days: [1, 2, 3, 4, 5, 6],
    windows: [
      { from: [9, 30], to: [13, 0], step: 30 },
      { from: [15, 30], to: [19, 30], step: 30 },
    ],
    capacity: 2,
    leadHours: 2,
  },
  home_pickup: {
    days: [1, 2, 3, 4, 5],
    windows: [
      { from: [10, 0], to: [12, 0], step: 120 },
      { from: [16, 0], to: [18, 0], step: 120 },
    ],
    capacity: 1,
    leadHours: 20,
  },
  courier: {
    days: [1, 2, 3, 4, 5],
    windows: [{ from: [9, 0], to: [18, 0], step: 540 }],
    capacity: 5,
    leadHours: 20,
  },
};

/** Saturday afternoon closed: windows after 13:00 are skipped on day 6. */
function windowsFor(mode: ServiceMode, weekday: number): Window[] {
  const w = RULES[mode].windows;
  return weekday === 6 ? w.filter((x) => x.from[0] < 13) : w;
}

function pseudoBusy(slotId: string): boolean {
  const h = createHash('sha256').update(slotId).digest();
  return h[0]! % 100 < 30;
}

export class DemoGestionale implements GestionaleClient {
  readonly name = 'demo' as const;
  readonly log: { kind: string; payload: unknown }[] = [];
  private seq = 1000;

  constructor(
    private readonly store: Store,
    private readonly clock: Clock,
  ) {}

  private async occupancy(locationId: string): Promise<Map<string, number>> {
    const rows = await this.store.table('bookings').findMany({
      location_id: locationId,
      status: { in: ['requested', 'confirmed'] },
    });
    const m = new Map<string, number>();
    for (const r of rows) m.set(r.slot_id, (m.get(r.slot_id) ?? 0) + 1);
    return m;
  }

  async getSlots(q: { locationId: string; serviceMode: ServiceMode; from: string; days: number }): Promise<SlotDTO[]> {
    const rule = RULES[q.serviceMode];
    const now = this.clock.now();
    const minStart = now.getTime() + rule.leadHours * HOUR;
    const busy = await this.occupancy(q.locationId);
    const out: SlotDTO[] = [];
    let date = q.from;
    for (let d = 0; d < q.days; d++, date = nextDate(date)) {
      const weekday = romeWeekday(date);
      if (!rule.days.includes(weekday) || HOLIDAYS.includes(date.slice(5))) continue;
      for (const w of windowsFor(q.serviceMode, weekday)) {
        let start = romeLocalToUtc(date, w.from[0], w.from[1]);
        const end = romeLocalToUtc(date, w.to[0], w.to[1]);
        while (start.getTime() + w.step * 60_000 <= end.getTime()) {
          const slotEnd = new Date(start.getTime() + w.step * 60_000);
          const id = `${q.locationId}|${q.serviceMode}|${start.toISOString()}`;
          const taken = busy.get(id) ?? 0;
          if (start.getTime() >= minStart && taken < rule.capacity && !pseudoBusy(id)) {
            out.push({ id, locationId: q.locationId, serviceMode: q.serviceMode, startsAt: start.toISOString(), endsAt: slotEnd.toISOString() });
          }
          start = slotEnd;
        }
      }
    }
    return out;
  }

  private async resolveSlot(slotId: string): Promise<SlotDTO> {
    const [locationId, mode, startsAt] = slotId.split('|');
    if (!locationId || !mode || !startsAt || !(mode in RULES)) throw Conflict('Orario non più disponibile');
    const day = romeDate(new Date(startsAt));
    const slots = await this.getSlots({ locationId, serviceMode: mode as ServiceMode, from: day, days: 1 });
    const slot = slots.find((s) => s.id === slotId);
    if (!slot) throw Conflict('Orario non più disponibile: scegline un altro');
    return slot;
  }

  async createBooking(req: BookingRequest): Promise<BookingResult> {
    const slot = await this.resolveSlot(req.slotId);
    this.log.push({ kind: 'booking.create', payload: req });
    return { ref: `GB-${++this.seq}`, status: 'confirmed', startsAt: slot.startsAt, endsAt: slot.endsAt };
  }

  async rescheduleBooking(ref: string, slotId: string): Promise<BookingResult> {
    const slot = await this.resolveSlot(slotId);
    this.log.push({ kind: 'booking.reschedule', payload: { ref, slotId } });
    return { ref, status: 'confirmed', startsAt: slot.startsAt, endsAt: slot.endsAt };
  }

  async cancelBooking(ref: string, reason: string) {
    this.log.push({ kind: 'booking.cancel', payload: { ref, reason } });
  }

  async sendQuoteDecision(d: Parameters<GestionaleClient['sendQuoteDecision']>[0]) {
    this.log.push({ kind: 'quote.decision', payload: d });
  }

  async sendPayment(p: Parameters<GestionaleClient['sendPayment']>[0]) {
    this.log.push({ kind: 'payment', payload: p });
  }

  async sendTicketMessage(m: Parameters<GestionaleClient['sendTicketMessage']>[0]) {
    this.log.push({ kind: 'ticket.message', payload: m });
  }

  async sendFallbackMessage(m: Parameters<GestionaleClient['sendFallbackMessage']>[0]) {
    this.log.push({ kind: 'fallback', payload: m });
  }
}
