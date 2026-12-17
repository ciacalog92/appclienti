import {
  parseDeepLink,
  toDeepLink,
  type ConsentKind,
  type NotificationCategory,
  type NotificationDTO,
  type NotificationType,
  type Paginated,
  type Platform,
} from '@bottega/shared';
import { uuid } from '../lib/crypto';
import { NotFound, Validation } from '../lib/errors';
import { findSensitive, maskCardNumbers } from '../lib/mask';
import { DAY, HOUR, MINUTE } from '../lib/time';
import type { NotificationRow, PushTokenRow } from '../infra/store/schema';
import { UniqueViolation } from '../infra/store/types';
import { nowIso, type Actor, type Ctx } from './context';

type Params = Record<string, string>;
interface Template {
  category: NotificationCategory;
  title: string;
  body: string;
}

/**
 * Testi delle notifiche. Regola: solo modello del dispositivo e date; mai
 * seriale, IMEI, codici, importi o nomi di terzi.
 */
const TEMPLATES: Record<NotificationType, (p: Params) => Template> = {
  'booking.confirmed': (p) => ({
    category: 'bookings',
    title: 'Prenotazione confermata',
    body: `Ti aspettiamo ${p.when} per il tuo ${p.model}.`,
  }),
  'booking.reminder': (p) => ({
    category: 'bookings',
    title: 'Promemoria appuntamento',
    body: `Ti aspettiamo ${p.when} per il tuo ${p.model}. Ricorda di fare il backup prima di venire.`,
  }),
  'booking.changed': (p) => ({
    category: 'bookings',
    title: 'Prenotazione aggiornata',
    body: `La prenotazione per il tuo ${p.model} è cambiata. Apri l’app per i dettagli.`,
  }),
  'repair.received': (p) => ({
    category: 'repairs',
    title: 'Dispositivo ricevuto',
    body: `Abbiamo ricevuto il tuo ${p.model}. Ti aggiorniamo a ogni passaggio.`,
  }),
  'repair.status': (p) => ({
    category: 'repairs',
    title: 'Aggiornamento riparazione',
    body: `${p.model}: ${p.statusText}`,
  }),
  'quote.ready': (p) => ({
    category: 'repairs',
    title: 'Preventivo da approvare',
    body: `Il preventivo per il tuo ${p.model} è pronto. Puoi approvarlo o rifiutarlo in app.`,
  }),
  'repair.part_arrived': (p) => ({
    category: 'repairs',
    title: 'Ricambio arrivato',
    body: `Il ricambio per il tuo ${p.model} è arrivato: iniziamo la riparazione.`,
  }),
  'repair.delayed': (p) => ({
    category: 'repairs',
    title: 'Aggiornamento sui tempi',
    body: `La riparazione del tuo ${p.model} richiede più tempo del previsto. Nuova data prevista: ${p.when}.`,
  }),
  'repair.ready': (p) => ({
    category: 'repairs',
    title: 'Il tuo dispositivo è pronto',
    body: `${p.model} è pronto per il ritiro. ${p.how ?? 'Mostra il codice QR in negozio.'}`,
  }),
  'repair.pickup_reminder': (p) => ({
    category: 'repairs',
    title: 'Ti aspettiamo per il ritiro',
    body: `Il tuo ${p.model} è pronto. Passa quando vuoi negli orari di apertura.`,
  }),
  'payment.succeeded': () => ({
    category: 'payments',
    title: 'Pagamento ricevuto',
    body: 'Grazie! Trovi la ricevuta nella sezione Documenti.',
  }),
  'payment.failed': () => ({
    category: 'payments',
    title: 'Pagamento non riuscito',
    body: 'Il pagamento non è andato a buon fine. Puoi riprovare dall’app.',
  }),
  'subscription.renewal': (p) => ({
    category: 'plans',
    title: 'Rinnovo del piano',
    body: `Il tuo piano ${p.plan} si rinnova il ${p.date}. Puoi gestirlo dall’app.`,
  }),
  'subscription.suspended': (p) => ({
    category: 'plans',
    title: 'Piano sospeso',
    body: `Non siamo riusciti a rinnovare il piano ${p.plan}. Aggiorna il pagamento per riattivarlo.`,
  }),
  'benefit.expiring': (p) => ({
    category: 'plans',
    title: 'Beneficio in scadenza',
    body: `${p.benefit}: incluso nel tuo piano fino al ${p.date}.`,
  }),
  'support.reply': () => ({
    category: 'support',
    title: 'Nuovo messaggio dall’assistenza',
    body: 'Ti abbiamo risposto in chat.',
  }),
  'org.member_joined': () => ({
    category: 'organization',
    title: 'Nuovo membro nel gruppo',
    body: 'Una persona ha accettato il tuo invito. Puoi gestire i permessi dall’app.',
  }),
  'approval.requested': (p) => ({
    category: 'organization',
    title: 'Preventivo da approvare',
    body: `Un membro del gruppo chiede la tua approvazione per il preventivo di un ${p.model}.`,
  }),
  'approval.decided': (p) => ({
    category: 'organization',
    title: p.approved === 'yes' ? 'Preventivo approvato' : 'Preventivo non approvato',
    body:
      p.approved === 'yes'
        ? `Il responsabile ha approvato il preventivo per il tuo ${p.model}: procediamo con la riparazione.`
        : `Il responsabile non ha approvato il preventivo per il tuo ${p.model}. Apri l’app per i dettagli.`,
  }),
  'marketing.offer': (p) => ({
    category: 'offers',
    title: p.title ?? 'Novità da Bottega Tech',
    body: p.body ?? '',
  }),
};

/** Tipi che richiedono la verifica di consegna e, se fallisce, un SMS/WhatsApp tramite gestionale. */
const FALLBACK_TYPES = new Set<NotificationType>(['repair.ready']);
const FALLBACK_TEXT: Partial<Record<NotificationType, string>> = {
  'repair.ready': 'Bottega Tech: il tuo dispositivo è pronto per il ritiro. Dettagli e codice nell’app.',
};
const FALLBACK_AFTER_MS = 15 * MINUTE;
const MARKETING_MAX_PER_30_DAYS = 2;

/** Rimuove dai testi push tutto ciò che somiglia a dati sensibili. */
export function redactSensitive(text: string): string {
  let out = maskCardNumbers(text).text.replace(/•••• •••• •••• \d{4}/g, '•••');
  out = out.replace(/\b\d{15}\b/g, '•••');
  out = out.replace(/\b(?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]{10,12}\b/g, '•••');
  out = out.replace(/\b\d{6}\b/g, '•••');
  return out;
}

async function latestConsent(ctx: Ctx, userId: string, kind: ConsentKind): Promise<boolean> {
  const rows = await ctx.store.table('consents').findMany({ user_id: userId, kind }, { orderBy: 'created_at', desc: true, limit: 1 });
  return rows[0]?.granted ?? false;
}

export interface NotifyInput {
  userId: string;
  type: NotificationType;
  params?: Params;
  /** Percorso interno (es. routes.repair(id)); diventa deep link `bottegatech://…`. */
  path: string | null;
  /** false = solo centro notifiche, senza push (es. passaggi brevi come il collaudo). */
  push?: boolean;
}

export async function notify(ctx: Ctx, input: NotifyInput): Promise<NotificationRow | null> {
  const user = await ctx.store.table('users').get(input.userId);
  if (!user || user.deleted_at) return null;
  const isMarketing = input.type === 'marketing.offer';
  if (isMarketing) {
    if (!(await latestConsent(ctx, user.id, 'marketing'))) return null;
    const since = new Date(ctx.clock.now().getTime() - 30 * DAY).toISOString();
    const recent = await ctx.store.table('notifications').count({ user_id: user.id, type: 'marketing.offer', created_at: { gte: since } });
    if (recent >= MARKETING_MAX_PER_30_DAYS) return null;
  }
  const tpl = TEMPLATES[input.type](input.params ?? {});
  const title = redactSensitive(tpl.title);
  const body = redactSensitive(tpl.body);
  const deepLink = input.path ? toDeepLink(input.path) : null;
  const wantsPush = input.push !== false && (isMarketing || (await latestConsent(ctx, user.id, 'service_notifications')));
  const fallback = FALLBACK_TYPES.has(input.type);

  const row = await ctx.store.table('notifications').insert({
    id: uuid(),
    user_id: user.id,
    type: input.type,
    category: tpl.category,
    title,
    body,
    deep_link: deepLink,
    data: {},
    read_at: null,
    push_status: wantsPush ? 'pending' : 'skipped',
    push_ticket_ids: [],
    push_error: null,
    fallback,
    fallback_status: 'none',
    created_at: nowIso(ctx),
  });
  if (!wantsPush) {
    if (fallback) await queueFallback(ctx, row);
    return ctx.store.table('notifications').get(row.id);
  }
  return deliverPush(ctx, row);
}

async function deliverPush(ctx: Ctx, n: NotificationRow): Promise<NotificationRow> {
  const t = ctx.store.table('notifications');
  const tokens = await ctx.store.table('push_tokens').findMany({ user_id: n.user_id, revoked_at: null });
  if (tokens.length === 0) {
    const updated = await t.update(n.id, { push_status: 'skipped', push_error: 'no_tokens' });
    if (n.fallback) await queueFallback(ctx, updated);
    return (await t.get(n.id))!;
  }
  // Nel payload solo identificativi e deep link.
  const data: Record<string, string> = { notificationId: n.id, type: n.type };
  if (n.deep_link) data.deepLink = n.deep_link;
  let tickets;
  try {
    tickets = await ctx.push.send(
      tokens.map((tk) => ({
        to: tk.token,
        title: n.title,
        body: n.body,
        data,
        channelId: n.category,
        sound: 'default',
        priority: n.category === 'offers' ? 'normal' : 'high',
      })),
    );
  } catch (err) {
    ctx.log.error('Invio push non riuscito', { error: String(err) });
    const updated = await t.update(n.id, { push_status: 'failed', push_error: 'send_error' });
    if (n.fallback) await queueFallback(ctx, updated);
    return (await t.get(n.id))!;
  }
  const ok: string[] = [];
  const at = nowIso(ctx);
  for (const ticket of tickets) {
    const tokenRow = tokens.find((tk) => tk.token === ticket.token);
    if (ticket.status === 'ok' && ticket.id) ok.push(`${ticket.id}:${tokenRow?.id ?? ''}`);
    else if (ticket.error === 'DeviceNotRegistered' && tokenRow) {
      await ctx.store.table('push_tokens').update(tokenRow.id, { revoked_at: at });
    }
  }
  if (ok.length === 0) {
    const updated = await t.update(n.id, { push_status: 'failed', push_error: tickets[0]?.error ?? 'unknown' });
    if (n.fallback) await queueFallback(ctx, updated);
    return (await t.get(n.id))!;
  }
  return t.update(n.id, { push_status: 'sent', push_ticket_ids: ok });
}

async function queueFallback(ctx: Ctx, n: NotificationRow): Promise<void> {
  if (!n.fallback || n.fallback_status !== 'none') return;
  const text = FALLBACK_TEXT[n.type];
  if (!text) return;
  await ctx.store.table('outbox').insert({
    id: uuid(),
    topic: 'fallback_message',
    payload: { userId: n.user_id, notificationId: n.id, text },
    status: 'pending',
    attempts: 0,
    last_error: null,
    created_at: nowIso(ctx),
    processed_at: null,
  });
  await ctx.store.table('notifications').update(n.id, { fallback_status: 'queued' });
}

/**
 * Controlla le ricevute Expo (consegna ad APNs/FCM). Se una notifica con
 * fallback non risulta consegnata dopo 15 minuti, accoda SMS/WhatsApp.
 */
export async function processPushReceipts(ctx: Ctx): Promise<{ checked: number; fallbacks: number }> {
  const now = ctx.clock.now().getTime();
  const t = ctx.store.table('notifications');
  // Un solo operatore per colonna: il limite superiore si applica qui sotto.
  const due = (await t.findMany({ push_status: 'sent', created_at: { gte: new Date(now - DAY).toISOString() } })).filter(
    (n) => new Date(n.created_at).getTime() <= now - FALLBACK_AFTER_MS,
  );
  let fallbacks = 0;
  for (const n of due) {
    const pairs = n.push_ticket_ids.map((p) => p.split(':') as [string, string]);
    const receipts = await ctx.push.getReceipts(pairs.map(([id]) => id));
    const known = pairs.filter(([id]) => receipts[id]);
    if (known.length < pairs.length && now - new Date(n.created_at).getTime() < HOUR) continue;
    const delivered = known.some(([id]) => receipts[id]!.status === 'ok');
    for (const [id, tokenId] of known) {
      if (receipts[id]!.error === 'DeviceNotRegistered' && tokenId) {
        await ctx.store.table('push_tokens').update(tokenId, { revoked_at: nowIso(ctx) });
      }
    }
    if (delivered) {
      await t.update(n.id, { push_status: 'delivered' });
    } else {
      const updated = await t.update(n.id, { push_status: 'failed', push_error: known[0] ? receipts[known[0][0]]!.error ?? 'undelivered' : 'no_receipt' });
      if (updated.fallback) {
        await queueFallback(ctx, updated);
        fallbacks++;
      }
    }
  }
  return { checked: due.length, fallbacks };
}

/* ------------------------------------------------------------------ */
/* Centro notifiche                                                    */
/* ------------------------------------------------------------------ */

export function toNotificationDTO(n: NotificationRow): NotificationDTO {
  return {
    id: n.id,
    type: n.type,
    category: n.category,
    title: n.title,
    body: n.body,
    deepLink: n.deep_link,
    readAt: n.read_at,
    createdAt: n.created_at,
  };
}

export async function listNotifications(ctx: Ctx, actor: Actor, cursor?: string, limit = 30): Promise<Paginated<NotificationDTO>> {
  const rows = await ctx.store
    .table('notifications')
    .findMany(cursor ? { user_id: actor.userId, created_at: { lt: cursor } } : { user_id: actor.userId }, {
      orderBy: 'created_at',
      desc: true,
      limit: limit + 1,
    });
  const items = rows.slice(0, limit).map(toNotificationDTO);
  return { items, nextCursor: rows.length > limit ? items[items.length - 1]!.createdAt : null };
}

export async function unreadCount(ctx: Ctx, userId: string): Promise<number> {
  return ctx.store.table('notifications').count({ user_id: userId, read_at: null });
}

export async function markRead(ctx: Ctx, actor: Actor, id: string): Promise<NotificationDTO> {
  const t = ctx.store.table('notifications');
  const n = await t.get(id);
  if (!n || n.user_id !== actor.userId) throw NotFound('Notifica non trovata');
  return toNotificationDTO(n.read_at ? n : await t.update(id, { read_at: nowIso(ctx) }));
}

export async function markAllRead(ctx: Ctx, actor: Actor): Promise<number> {
  const t = ctx.store.table('notifications');
  const unread = await t.findMany({ user_id: actor.userId, read_at: null });
  const at = nowIso(ctx);
  for (const n of unread) await t.update(n.id, { read_at: at });
  return unread.length;
}

/* ------------------------------------------------------------------ */
/* Token push                                                          */
/* ------------------------------------------------------------------ */

export async function registerPushToken(ctx: Ctx, actor: Actor, token: string, platform: Platform): Promise<void> {
  if (!ctx.push.isValidToken(token)) throw Validation('Token push non valido');
  const t = ctx.store.table('push_tokens');
  const at = nowIso(ctx);
  const existing = await t.findOne({ token });
  if (existing) {
    // Lo stesso telefono può cambiare account: il token segue l'ultimo utente.
    await t.update(existing.id, { user_id: actor.userId, session_id: actor.sessionId, platform, last_seen_at: at, revoked_at: null });
    return;
  }
  try {
    await t.insert({ id: uuid(), user_id: actor.userId, session_id: actor.sessionId, token, platform, created_at: at, last_seen_at: at, revoked_at: null });
  } catch (err) {
    if (!(err instanceof UniqueViolation)) throw err;
  }
}

export async function revokePushToken(ctx: Ctx, actor: Actor, token: string): Promise<void> {
  const t = ctx.store.table('push_tokens');
  const row: PushTokenRow | null = await t.findOne({ token, user_id: actor.userId });
  if (row && !row.revoked_at) await t.update(row.id, { revoked_at: nowIso(ctx) });
}

/** Utile in test e strumenti demo. */
export function isSafePushText(text: string): boolean {
  return findSensitive(text) === null;
}

export { parseDeepLink };
