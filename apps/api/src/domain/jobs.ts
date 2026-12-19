import { syncLinkedRepairs } from './gestionale-link';
import { routes } from '@bottega/shared';
import { DAY, HOUR } from '../lib/time';
import type { GestionaleClient } from '../infra/gestionale/types';
import type { OutboxRow } from '../infra/store/schema';
import { runBookingReminders } from './bookings';
import { nowIso, type Ctx } from './context';
import { notify, processPushReceipts } from './notifications';
import { runSubscriptionJobs } from './plans';
import { runAgentJobs } from './agent/delivery';

const MAX_ATTEMPTS = 8;

type Payload<K extends keyof GestionaleClient> = GestionaleClient[K] extends (arg: infer A) => unknown ? A : never;

async function dispatch(ctx: Ctx, row: OutboxRow): Promise<void> {
  switch (row.topic) {
    case 'fallback_message': {
      const p = row.payload as { userId: string; notificationId?: string; text: string };
      const user = await ctx.store.table('users').get(p.userId);
      if (!user || user.deleted_at) return;
      await ctx.gestionale.sendFallbackMessage({
        userId: user.id,
        phone: user.phone_verified_at ? user.phone : null,
        channel: 'sms',
        text: p.text,
      });
      if (p.notificationId) await ctx.store.table('notifications').update(p.notificationId, { fallback_status: 'sent' });
      return;
    }
    case 'quote_decision':
      return ctx.gestionale.sendQuoteDecision(row.payload as Payload<'sendQuoteDecision'>);
    case 'payment_sync':
      return ctx.gestionale.sendPayment(row.payload as Payload<'sendPayment'>);
    case 'ticket_message':
      return ctx.gestionale.sendTicketMessage(row.payload as Payload<'sendTicketMessage'>);
    case 'booking_sync':
      return;
  }
}

/** Consegna affidabile verso il gestionale con tentativi ripetuti. */
export async function processOutbox(ctx: Ctx): Promise<{ sent: number; failed: number }> {
  const t = ctx.store.table('outbox');
  const rows = await t.findMany({ status: 'pending' }, { orderBy: 'created_at', limit: 100 });
  let sent = 0;
  let failed = 0;
  for (const row of rows) {
    try {
      await dispatch(ctx, row);
      await t.update(row.id, { status: 'sent', attempts: row.attempts + 1, processed_at: nowIso(ctx), last_error: null });
      sent++;
    } catch (err) {
      const attempts = row.attempts + 1;
      await t.update(row.id, { attempts, last_error: String(err).slice(0, 300), status: attempts >= MAX_ATTEMPTS ? 'failed' : 'pending' });
      if (attempts >= MAX_ATTEMPTS) {
        failed++;
        ctx.log.error('Outbox: messaggio verso il gestionale non consegnato', { topic: row.topic, id: row.id });
      }
    }
  }
  return { sent, failed };
}

async function pickupReminders(ctx: Ctx): Promise<number> {
  const now = ctx.clock.now();
  const ready = await ctx.store.table('repairs').findMany({ status: 'ready', pickup_reminder_sent_at: null });
  let n = 0;
  for (const r of ready) {
    if (!r.ready_at || now.getTime() - new Date(r.ready_at).getTime() < DAY) continue;
    const d = await ctx.store.table('devices').get(r.device_id);
    await ctx.store.table('repairs').update(r.id, { pickup_reminder_sent_at: now.toISOString() });
    await notify(ctx, { userId: r.customer_user_id, type: 'repair.pickup_reminder', params: { model: d?.model ?? 'dispositivo' }, path: routes.repair(r.id) });
    n++;
  }
  return n;
}

async function expireQuotes(ctx: Ctx): Promise<number> {
  const now = ctx.clock.now().toISOString();
  const rows = await ctx.store.table('quotes').findMany({ status: 'pending', valid_until: { lt: now } });
  for (const q of rows) await ctx.store.table('quotes').update(q.id, { status: 'expired' });
  return rows.length;
}

/** Retention: OTP 24 h, chiavi di idempotenza 30 giorni, audit 12 mesi. */
async function purge(ctx: Ctx): Promise<number> {
  const now = ctx.clock.now().getTime();
  let n = 0;
  n += await ctx.store.table('otp_challenges').deleteWhere({ created_at: { lt: new Date(now - 24 * HOUR).toISOString() } });
  n += await ctx.store.table('idempotency_keys').deleteWhere({ created_at: { lt: new Date(now - 30 * DAY).toISOString() }, scope: { ne: 'demo-seed' } });
  n += await ctx.store.table('audit_log').deleteWhere({ at: { lt: new Date(now - 365 * DAY).toISOString() } });
  return n;
}

export async function runAllJobs(ctx: Ctx) {
  return {
    bookingReminders: await runBookingReminders(ctx),
    pickupReminders: await pickupReminders(ctx),
    receipts: await processPushReceipts(ctx),
    subscriptions: await runSubscriptionJobs(ctx),
    expiredQuotes: await expireQuotes(ctx),
    outbox: await processOutbox(ctx),
    gestionaleSync: await syncLinkedRepairs(ctx, {}).catch((err) => {
      ctx.log.warn('Sincronizzazione con il gestionale non riuscita', { error: String(err) });
      return -1;
    }),
    purged: await purge(ctx),
    agent: await runAgentJobs(ctx).catch((err) => {
      ctx.log.warn('Job agente non riuscito', { error: String(err).slice(0, 200) });
      return null;
    }),
  };
}
