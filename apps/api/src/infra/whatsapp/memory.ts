import { randomUUID } from 'node:crypto';
import type { WaButton, WaSendResult, WhatsAppClient } from './types';

export interface SentWa {
  to: string;
  kind: 'text' | 'buttons' | 'template';
  text?: string;
  buttons?: WaButton[];
  template?: { name: string; language: string; params: string[] };
}

/** Nessun invio reale: registra i messaggi (test e demo). */
export class MemoryWhatsApp implements WhatsAppClient {
  readonly name = 'memory' as const;
  readonly sent: SentWa[] = [];
  /** Media finti per i test. */
  readonly media = new Map<string, { bytes: Uint8Array; mime: string }>();

  private ok(): WaSendResult {
    return { providerMessageId: `wamid.MEM-${randomUUID()}` };
  }
  async sendText(to: string, text: string) {
    this.sent.push({ to, kind: 'text', text });
    return this.ok();
  }
  async sendButtons(to: string, text: string, buttons: WaButton[]) {
    this.sent.push({ to, kind: 'buttons', text, buttons });
    return this.ok();
  }
  async sendTemplate(to: string, template: { name: string; language: string; params: string[] }) {
    this.sent.push({ to, kind: 'template', template });
    return this.ok();
  }
  async downloadMedia(mediaId: string) {
    const m = this.media.get(mediaId);
    if (!m) throw new Error('Media non trovato');
    return m;
  }
}
