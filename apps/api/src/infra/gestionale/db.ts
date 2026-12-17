import { NotEnabled } from '../../lib/errors';
import type { GestionaleClient, SchedaGestionale } from './types';

const NO_BOOKINGS = 'Le prenotazioni online non sono ancora attive: chiama o passa in negozio.';

/**
 * Collegamento diretto al database del gestionale (sito statico + Supabase).
 * L'API non usa la chiave service_role del gestionale: chiama la funzione
 * `app_riparazioni`, che verifica una chiave dedicata e restituisce solo i
 * campi che il cliente può vedere (niente seriale, codice di sblocco, firma,
 * note interne o email dello staff).
 *
 * Il gestionale non ha ancora prenotazioni, chat o incassi in app: quelle
 * funzioni risultano spente e i messaggi in uscita vengono solo registrati.
 */
export class DbGestionale implements GestionaleClient {
  readonly name = 'db' as const;

  constructor(
    private readonly url: string,
    private readonly anonKey: string,
    private readonly appKey: string,
    private readonly log: (msg: string, meta?: Record<string, unknown>) => void = () => {},
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async findSchede(q: { codes?: string[]; ids?: string[] }): Promise<SchedaGestionale[]> {
    const codes = q.codes?.length ? q.codes : null;
    const ids = q.ids?.length ? q.ids : null;
    if (!codes && !ids) return [];
    const res = await this.fetchImpl(new URL('/rest/v1/rpc/app_riparazioni', this.url), {
      method: 'POST',
      headers: { apikey: this.anonKey, authorization: `Bearer ${this.anonKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ chiave: this.appKey, codici: codes, ids }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Gestionale: lettura schede non riuscita (HTTP ${res.status})`);
    return (await res.json()) as SchedaGestionale[];
  }

  getSlots(): never {
    throw NotEnabled(NO_BOOKINGS);
  }
  createBooking(): never {
    throw NotEnabled(NO_BOOKINGS);
  }
  rescheduleBooking(): never {
    throw NotEnabled(NO_BOOKINGS);
  }
  async cancelBooking() {}
  async sendQuoteDecision(d: unknown) {
    this.log('[gestionale] decisione preventivo non inoltrata (funzione non attiva)', { d });
  }
  async sendPayment() {}
  async sendTicketMessage() {}
  async sendFallbackMessage() {}
}
