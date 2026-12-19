import type { WaButton, WaSendResult, WhatsAppClient } from './types';

const MAX_MEDIA_BYTES = 16 * 1024 * 1024;

/**
 * WhatsApp Cloud API (graph.facebook.com). Il token arriva dalla variabile
 * segreta WHATSAPP_ACCESS_TOKEN; non compare mai nei log né negli errori.
 */
export class MetaWhatsApp implements WhatsAppClient {
  readonly name = 'meta' as const;
  private readonly base: string;

  constructor(
    private readonly token: string,
    private readonly phoneNumberId: string,
    version: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    this.base = `https://graph.facebook.com/${version}`;
  }

  private async post(body: Record<string, unknown>): Promise<WaSendResult> {
    const res = await this.fetchImpl(`${this.base}/${this.phoneNumberId}/messages`, {
      method: 'POST',
      headers: { authorization: `Bearer ${this.token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', ...body }),
      signal: AbortSignal.timeout(15_000),
    });
    const json = (await res.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { code?: number; message?: string } };
    if (!res.ok || !json.messages?.[0]?.id) {
      // Solo codice e testo dell'errore Meta: niente destinatario né contenuto.
      throw new Error(`Meta ${res.status} ${json.error?.code ?? ''} ${(json.error?.message ?? '').slice(0, 160)}`.trim());
    }
    return { providerMessageId: json.messages[0].id };
  }

  sendText(to: string, text: string) {
    return this.post({ to, type: 'text', text: { preview_url: false, body: text.slice(0, 4096) } });
  }

  sendButtons(to: string, text: string, buttons: WaButton[]) {
    return this.post({
      to,
      type: 'interactive',
      interactive: {
        type: 'button',
        body: { text: text.slice(0, 1024) },
        action: { buttons: buttons.slice(0, 3).map((b) => ({ type: 'reply', reply: { id: b.id.slice(0, 256), title: b.title.slice(0, 20) } })) },
      },
    });
  }

  sendTemplate(to: string, t: { name: string; language: string; params: string[] }) {
    return this.post({
      to,
      type: 'template',
      template: {
        name: t.name,
        language: { code: t.language },
        components: t.params.length ? [{ type: 'body', parameters: t.params.map((p) => ({ type: 'text', text: p })) }] : [],
      },
    });
  }

  async downloadMedia(mediaId: string) {
    if (!/^\d+$/.test(mediaId)) throw new Error('Id media non valido');
    const auth = { authorization: `Bearer ${this.token}` };
    const meta = await this.fetchImpl(`${this.base}/${mediaId}`, { headers: auth, signal: AbortSignal.timeout(15_000) });
    const info = (await meta.json()) as { url?: string; mime_type?: string; file_size?: number };
    if (!meta.ok || !info.url) throw new Error(`Media ${meta.status}`);
    if ((info.file_size ?? 0) > MAX_MEDIA_BYTES) throw new Error('Media troppo grande');
    const url = new URL(info.url);
    if (!url.hostname.endsWith('.fbcdn.net') && !url.hostname.endsWith('.whatsapp.net') && url.hostname !== 'lookaside.fbsbx.com') {
      throw new Error('Host del media non atteso');
    }
    const file = await this.fetchImpl(url, { headers: auth, signal: AbortSignal.timeout(30_000) });
    if (!file.ok) throw new Error(`Media ${file.status}`);
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.byteLength > MAX_MEDIA_BYTES) throw new Error('Media troppo grande');
    return { bytes, mime: info.mime_type ?? 'application/octet-stream' };
  }
}



