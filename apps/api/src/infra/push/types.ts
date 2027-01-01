export interface PushMessage {
  to: string;
  title: string;
  body: string;
  /** Solo identificativi e deep link: mai dati personali. */
  data: Record<string, string>;
  channelId: string;
  sound: 'default' | null;
  priority: 'high' | 'normal';
}

export interface PushTicket {
  token: string;
  status: 'ok' | 'error';
  id?: string;
  error?: string;
}

export interface PushReceipt {
  status: 'ok' | 'error';
  error?: string;
}

/**
 * Invio push. In produzione: Expo Push Service, che inoltra ad APNs (iOS) e
 * FCM (Android) con le credenziali configurate in EAS.
 */
export interface PushSender {
  readonly name: string;
  isValidToken(token: string): boolean;
  send(messages: PushMessage[]): Promise<PushTicket[]>;
  getReceipts(ticketIds: string[]): Promise<Record<string, PushReceipt>>;
}
