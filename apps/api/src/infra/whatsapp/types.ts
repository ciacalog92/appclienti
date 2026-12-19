/**
 * Porta verso WhatsApp Business Platform (Meta Cloud API). Solo il server la
 * usa: token e app secret stanno nelle variabili segrete, mai nel frontend.
 * `to` è il numero in formato internazionale senza + (es. 393331234567).
 */
export interface WaButton {
  id: string;
  title: string;
}

export interface WaSendResult {
  providerMessageId: string;
}

export interface WhatsAppClient {
  readonly name: 'memory' | 'meta';
  sendText(to: string, text: string): Promise<WaSendResult>;
  sendButtons(to: string, text: string, buttons: WaButton[]): Promise<WaSendResult>;
  sendTemplate(to: string, template: { name: string; language: string; params: string[] }): Promise<WaSendResult>;
  /** Scarica un media ricevuto (foto, audio, video) dal suo id Meta. */
  downloadMedia(mediaId: string): Promise<{ bytes: Uint8Array; mime: string }>;
}
