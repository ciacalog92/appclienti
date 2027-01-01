import { Expo, type ExpoPushMessage } from 'expo-server-sdk';
import type { PushMessage, PushReceipt, PushSender, PushTicket } from './types';

/** Expo Push Service → APNs / FCM. */
export class ExpoPushSender implements PushSender {
  readonly name = 'expo';
  private readonly expo: Expo;

  constructor(accessToken?: string) {
    this.expo = new Expo(accessToken ? { accessToken } : {});
  }

  isValidToken(token: string) {
    return Expo.isExpoPushToken(token);
  }

  async send(messages: PushMessage[]): Promise<PushTicket[]> {
    const expoMessages: ExpoPushMessage[] = messages.map((m) => ({
      to: m.to,
      title: m.title,
      body: m.body,
      data: m.data,
      channelId: m.channelId,
      sound: m.sound ?? undefined,
      priority: m.priority,
    }));
    const tickets: PushTicket[] = [];
    let i = 0;
    for (const chunk of this.expo.chunkPushNotifications(expoMessages)) {
      const res = await this.expo.sendPushNotificationsAsync(chunk);
      for (const t of res) {
        const token = messages[i++]!.to;
        tickets.push(
          t.status === 'ok'
            ? { token, status: 'ok', id: t.id }
            : { token, status: 'error', error: t.details?.error ?? t.message },
        );
      }
    }
    return tickets;
  }

  async getReceipts(ticketIds: string[]) {
    const out: Record<string, PushReceipt> = {};
    for (const chunk of this.expo.chunkPushNotificationReceiptIds(ticketIds)) {
      const receipts = await this.expo.getPushNotificationReceiptsAsync(chunk);
      for (const [id, r] of Object.entries(receipts)) {
        out[id] = r.status === 'ok' ? { status: 'ok' } : { status: 'error', error: r.details?.error ?? r.message };
      }
    }
    return out;
  }
}
