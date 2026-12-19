/**
 * Formattazione per la presentazione. Riceve sempre valori dal backend:
 * nessun prezzo è definito qui.
 */

const euro = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' });

export function formatEuro(cents: number): string {
  return euro.format(cents / 100);
}

export function formatEuroRange(minCents: number | null, maxCents: number | null): string | null {
  if (minCents == null || maxCents == null) return null;
  if (minCents === maxCents) return formatEuro(minCents);
  return `${formatEuro(minCents)} – ${formatEuro(maxCents)}`;
}

const TZ = 'Europe/Rome';

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric', timeZone: TZ });
}

export function formatShortDate(iso: string): string {
  return new Date(iso).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', timeZone: TZ });
}

export function formatWeekday(iso: string): string {
  return new Date(iso).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', timeZone: TZ });
}

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit', timeZone: TZ });
}

export function formatDateTime(iso: string): string {
  return `${formatShortDate(iso)}, ${formatTime(iso)}`;
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h < 24) return m ? `${h} h ${m} min` : `${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? '1 giorno' : `${d} giorni`;
}

export function formatRelative(iso: string, now: Date = new Date()): string {
  const diffMs = new Date(iso).getTime() - now.getTime();
  const mins = Math.round(diffMs / 60000);
  const abs = Math.abs(mins);
  const rtf = new Intl.RelativeTimeFormat('it-IT', { numeric: 'auto' });
  if (abs < 60) return rtf.format(mins, 'minute');
  const hours = Math.round(mins / 60);
  if (Math.abs(hours) < 24) return rtf.format(hours, 'hour');
  const days = Math.round(hours / 24);
  return rtf.format(days, 'day');
}
