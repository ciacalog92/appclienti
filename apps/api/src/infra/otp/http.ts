import { sign, SIGNATURE_HEADER, TIMESTAMP_HEADER } from '../../lib/signature';
import type { OtpMessage, OtpSender } from './sender';

/**
 * Consegna degli OTP tramite un servizio esterno firmato HMAC (il gestionale o
 * un micro-servizio email/SMS). Il testo è minimo e non contiene altri dati.
 */
export class HttpOtpSender implements OtpSender {
  constructor(
    private readonly url: string,
    private readonly secret: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async send(m: OtpMessage) {
    const text =
      m.purpose === 'verify_phone'
        ? `Bottega Tech: il codice per verificare il numero è ${m.code}. Non condividerlo con nessuno.`
        : `Bottega Tech: il tuo codice di accesso è ${m.code}. Scade tra 10 minuti. Non condividerlo con nessuno.`;
    const body = JSON.stringify({ channel: m.channel, destination: m.destination, text });
    const ts = String(Math.floor(Date.now() / 1000));
    const u = new URL(this.url);
    const res = await this.fetchImpl(u, {
      method: 'POST',
      headers: { 'content-type': 'application/json', [TIMESTAMP_HEADER]: ts, [SIGNATURE_HEADER]: sign(this.secret, ts, 'POST', u.pathname, body) },
      body,
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Invio OTP non riuscito: HTTP ${res.status}`);
  }
}
