import { NotEnabled } from '../../lib/errors';
import type { OtpMessage, OtpSender } from './sender';

export interface EmailSettings {
  driver: 'brevo' | 'resend';
  apiKey: string;
  from: string;
  fromName: string;
}

/**
 * Codici via email con un servizio transazionale (chiamata HTTP, nessuna
 * libreria). Il messaggio contiene solo il codice. Gli SMS non sono ancora
 * attivi: la richiesta viene rifiutata con un messaggio chiaro.
 */
export class EmailOtpSender implements OtpSender {
  constructor(
    private readonly s: EmailSettings,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async send(m: OtpMessage) {
    if (m.channel !== 'email') throw NotEnabled('La verifica via SMS non è ancora disponibile');
    const subject = m.purpose === 'reauth' ? 'Codice di conferma Bottega Tech' : 'Il tuo codice di accesso Bottega Tech';
    const text = `Il tuo codice è ${m.code}.\nScade tra 10 minuti. Non condividerlo con nessuno: Bottega Tech non te lo chiederà mai.\n\nSe non l'hai richiesto tu, ignora questa email.`;
    const html =
      `<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;font-size:16px;color:#1c1c1e;max-width:480px">` +
      `<p>Il tuo codice è</p><p style="font-size:32px;font-weight:700;letter-spacing:6px;margin:8px 0 16px">${m.code}</p>` +
      `<p>Scade tra 10 minuti. Non condividerlo con nessuno: Bottega Tech non te lo chiederà mai.</p>` +
      `<p style="color:#6e6e73;font-size:14px">Se non l'hai richiesto tu, ignora questa email.</p></div>`;
    const req =
      this.s.driver === 'brevo'
        ? {
            url: 'https://api.brevo.com/v3/smtp/email',
            headers: { 'api-key': this.s.apiKey } as Record<string, string>,
            body: { sender: { name: this.s.fromName, email: this.s.from }, to: [{ email: m.destination }], subject, textContent: text, htmlContent: html },
          }
        : {
            url: 'https://api.resend.com/emails',
            headers: { authorization: `Bearer ${this.s.apiKey}` } as Record<string, string>,
            body: { from: `${this.s.fromName} <${this.s.from}>`, to: [m.destination], subject, text, html },
          };
    const res = await this.fetchImpl(req.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json', ...req.headers },
      body: JSON.stringify(req.body),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Invio email non riuscito: HTTP ${res.status}`);
  }
}
