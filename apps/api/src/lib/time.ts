export interface Clock {
  now(): Date;
}

export const systemClock: Clock = { now: () => new Date() };

/** Orologio controllabile per i test. */
export class ManualClock implements Clock {
  private t: number;
  constructor(start: Date | string) {
    this.t = new Date(start).getTime();
  }
  now(): Date {
    return new Date(this.t);
  }
  set(d: Date | string): void {
    this.t = new Date(d).getTime();
  }
  advance(ms: number): void {
    this.t += ms;
  }
}

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

export const ms = (iso: string | null | undefined): number => (iso ? new Date(iso).getTime() : NaN);
export const iso = (d: Date | number): string => new Date(d).toISOString();

export function addDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * DAY);
}

export function addMonths(d: Date, months: number): Date {
  const r = new Date(d.getTime());
  r.setUTCMonth(r.getUTCMonth() + months);
  return r;
}

/* ---------------- fuso orario Europe/Rome senza librerie ---------------- */

const TZ = 'Europe/Rome';

/** Minuti di scostamento da UTC per Europe/Rome in un dato istante (60 o 120). */
export function romeOffsetMinutes(at: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: TZ, timeZoneName: 'shortOffset' }).formatToParts(at);
  const name = parts.find((p) => p.type === 'timeZoneName')?.value ?? 'GMT+1';
  const m = /GMT([+-])(\d{1,2})(?::(\d{2}))?/.exec(name);
  if (!m) return 60;
  const sign = m[1] === '-' ? -1 : 1;
  return sign * (Number(m[2]) * 60 + Number(m[3] ?? 0));
}

/** Istante UTC per una data (YYYY-MM-DD) e un orario locale di Siena. */
export function romeLocalToUtc(date: string, hour: number, minute: number): Date {
  const [y, mo, d] = date.split('-').map(Number) as [number, number, number];
  const guess = new Date(Date.UTC(y, mo - 1, d, hour, minute));
  const offset = romeOffsetMinutes(guess);
  return new Date(guess.getTime() - offset * MINUTE);
}

/** Data locale (YYYY-MM-DD) a Siena per un istante. */
export function romeDate(at: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
}

/** Giorno della settimana a Siena (0 = domenica). */
export function romeWeekday(date: string): number {
  const [y, mo, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, mo - 1, d, 12)).getUTCDay();
}

export function nextDate(date: string, days = 1): string {
  const [y, mo, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, mo - 1, d + days, 12)).toISOString().slice(0, 10);
}
