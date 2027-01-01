import type { SlotDTO } from '@bottega/shared';
import { Conflict } from '../../lib/errors';
import { sign, SIGNATURE_HEADER, TIMESTAMP_HEADER } from '../../lib/signature';
import type { BookingRequest, BookingResult, GestionaleClient } from './types';

/**
 * Client HTTP verso l'API del gestionale (contratto in docs/API.md, sezione
 * "Chiamate verso il gestionale"). Ogni richiesta è firmata HMAC.
 */
export class HttpGestionale implements GestionaleClient {
  readonly name = 'http' as const;

  constructor(
    private readonly baseUrl: string,
    private readonly apiKey: string,
    private readonly hmacSecret: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  private async call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    const payload = body === undefined ? '' : JSON.stringify(body);
    const ts = String(Math.floor(Date.now() / 1000));
    const url = new URL(path, this.baseUrl);
    const res = await this.fetchImpl(url, {
      method,
      headers: {
        authorization: `Bearer ${this.apiKey}`,
        'content-type': 'application/json',
        [TIMESTAMP_HEADER]: ts,
        [SIGNATURE_HEADER]: sign(this.hmacSecret, ts, method, url.pathname + url.search, payload),
      },
      body: method === 'GET' ? undefined : payload,
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 409) throw Conflict('Orario non più disponibile: scegline un altro');
    if (!res.ok) throw new Error(`Gestionale ${method} ${path}: HTTP ${res.status}`);
    return (res.status === 204 ? undefined : await res.json()) as T;
  }

  getSlots(q: Parameters<GestionaleClient['getSlots']>[0]) {
    const qs = new URLSearchParams({ ...q, days: String(q.days) });
    return this.call<SlotDTO[]>('GET', `/api/app/v1/slots?${qs}`);
  }
  createBooking(req: BookingRequest) {
    return this.call<BookingResult>('POST', '/api/app/v1/bookings', req);
  }
  rescheduleBooking(ref: string, slotId: string) {
    return this.call<BookingResult>('POST', `/api/app/v1/bookings/${encodeURIComponent(ref)}/reschedule`, { slotId });
  }
  async cancelBooking(ref: string, reason: string) {
    await this.call('POST', `/api/app/v1/bookings/${encodeURIComponent(ref)}/cancel`, { reason });
  }
  async sendQuoteDecision(d: Parameters<GestionaleClient['sendQuoteDecision']>[0]) {
    await this.call('POST', '/api/app/v1/quotes/decisions', d);
  }
  async sendPayment(p: Parameters<GestionaleClient['sendPayment']>[0]) {
    await this.call('POST', '/api/app/v1/payments', p);
  }
  async sendTicketMessage(m: Parameters<GestionaleClient['sendTicketMessage']>[0]) {
    await this.call('POST', '/api/app/v1/tickets/messages', m);
  }
  async sendFallbackMessage(m: Parameters<GestionaleClient['sendFallbackMessage']>[0]) {
    await this.call('POST', '/api/app/v1/messages/fallback', m);
  }
}
