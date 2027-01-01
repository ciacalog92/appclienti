import { randomUUID } from 'node:crypto';
import type { PushMessage, PushReceipt, PushSender, PushTicket } from './types';

/**
 * Invio simulato: registra i messaggi (consultabili nei test e nei log demo).
 * `failTokens` simula dispositivi non raggiungibili; `undeliveredTickets`
 * simula ricevute in errore per testare il fallback SMS.
 */
export class MemoryPushSender implements PushSender {
  readonly name = 'memory';
  readonly sent: PushMessage[] = [];
  readonly failTokens = new Set<string>();
  readonly undeliveredTokens = new Set<string>();
  private readonly ticketToken = new Map<string, string>();

  constructor(private readonly log?: (msg: string) => void) {}

  isValidToken(token: string) {
    return /^(Expo|Exponent)PushToken\[[^\]]+\]$/.test(token) || token.startsWith('demo-');
  }

  async send(messages: PushMessage[]): Promise<PushTicket[]> {
    return messages.map((m) => {
      this.sent.push(m);
      this.log?.(`[push] → ${m.to.slice(0, 22)}… «${m.title}» ${m.data.deepLink ?? ''}`);
      if (this.failTokens.has(m.to)) return { token: m.to, status: 'error', error: 'DeviceNotRegistered' };
      const id = randomUUID();
      this.ticketToken.set(id, m.to);
      return { token: m.to, status: 'ok', id };
    });
  }

  async getReceipts(ticketIds: string[]) {
    const out: Record<string, PushReceipt> = {};
    for (const id of ticketIds) {
      const token = this.ticketToken.get(id);
      out[id] = token && this.undeliveredTokens.has(token) ? { status: 'error', error: 'MessageRateExceeded' } : { status: 'ok' };
    }
    return out;
  }
}
