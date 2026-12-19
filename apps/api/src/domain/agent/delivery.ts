import { HOUR, MINUTE } from '../../lib/time';
import { uuid } from '../../lib/crypto';
import { UniqueViolation } from '../../infra/store/types';
import type { AgentOutboxRow } from '../../infra/store/schema';
import { nowIso, type Ctx } from '../context';
import { enqueueOut, hasConsent, note } from './actions';
import { processInbound, type InboundPayload } from './brain';
import { TEMPLATE_LANGUAGE, TEMPLATES } from './content';

/**
 * Coda in entrata (idempotente) e consegna in uscita (retry, finestra 24 ore,
 * template, destinatari di test). Svuotate a ogni webhook e dal job ogni minuto.
 */

const MAX_IN_ATTEMPTS = 5;
const MAX_OUT_ATTEMPTS = 6;
const WINDOW_MS = 24 * HOUR;
const LEASE_MS = 5 * MINUTE;

const backoff = (attempts: number) => Math.min(60, 2 ** attempts) * MINUTE;

/** Inserisce un evento; se la chiave esiste già (Meta ripete l'invio) non fa nulla. */
export async function enqueueInbound(ctx: Ctx, key: string, payload: InboundPayload): Promise<{ duplicate: boolean; id: string | null }> {
  const now = nowIso(ctx);
  const id = uuid();
  try {
    await ctx.store.table('agent_inbound_events').insert({
      id,
      source: payload.channel,
      idempotency_key: key.slice(0, 200),
      payload_enc: ctx.cipher.encrypt(JSON.stringify(payload)),
      status: 'new',
      attempts: 0,
      next_attempt_at: now,
      last_error: null,
      created_at: now,
      updated_at: now,
    });
    return { duplicate: false, id };
  } catch (err) {
    if (err instanceof UniqueViolation) return { duplicate: true, id: null };
    throw err;
  }
}

/** Elabora gli eventi pronti. Un evento «processing» oltre il lease torna disponibile. */
export async function drainInbound(ctx: Ctx, opts: { limit?: number; ids?: string[] } = {}): Promise<{ done: number; failed: number }> {
  const t = ctx.store.table('agent_inbound_events');
  const now = nowIso(ctx);
  const rows = await t.findMany(
    { status: { in: ['new', 'processing'] }, next_attempt_at: { lte: now }, ...(opts.ids ? { id: { in: opts.ids } } : {}) },
    { orderBy: 'created_at', limit: opts.limit ?? 20 },
  );
  let done = 0;
  let failed = 0;
  for (const row of rows) {
    const attempts = row.attempts + 1;
    await t.update(row.id, { status: 'processing', attempts, next_attempt_at: new Date(ctx.clock.now().getTime() + LEASE_MS).toISOString(), updated_at: nowIso(ctx) });
    try {
      const payload = JSON.parse(ctx.cipher.decrypt(row.payload_enc)) as InboundPayload;
      await processInbound(ctx, payload);
      // Il payload non serve più: resta solo la chiave per l'idempotenza.
      await t.update(row.id, { status: 'done', payload_enc: '', last_error: null, updated_at: nowIso(ctx) });
      done++;
    } catch (err) {
      const dead = attempts >= MAX_IN_ATTEMPTS;
      await t.update(row.id, {
        status: dead ? 'failed' : 'new',
        last_error: String(err).slice(0, 200),
        next_attempt_at: new Date(ctx.clock.now().getTime() + backoff(attempts)).toISOString(),
        updated_at: nowIso(ctx),
      });
      ctx.log.warn('Agente: evento in entrata non elaborato', { eventId: row.id, attempts });
      if (dead) failed++;
    }
  }
  return { done, failed };
}

async function deliverOne(ctx: Ctx, row: AgentOutboxRow): Promise<'sent' | 'simulated' | 'blocked' | 'retry' | 'failed'> {
  const t = ctx.store.table('agent_outbox');
  const block = async (reason: string) => {
    await t.update(row.id, { status: 'blocked', block_reason: reason, updated_at: nowIso(ctx) });
    await note(ctx, row.conversation_id, `Messaggio non inviato: ${reason}`);
    return 'blocked' as const;
  };
  const conv = await ctx.store.table('agent_conversations').get(row.conversation_id);
  const contact = conv && (await ctx.store.table('agent_contacts').get(conv.contact_id));
  if (!conv || !contact || contact.erased_at) return block('contatto cancellato');

  if (row.kind === 'template') {
    const def = TEMPLATES[row.template_name ?? ''];
    if (!def) return block('template sconosciuto');
    if ((await hasConsent(ctx, contact.id, def.consent)) !== true) return block(`consenso ${def.consent} mancante`);
  } else {
    const last = conv.last_inbound_at ? new Date(conv.last_inbound_at).getTime() : 0;
    if (ctx.clock.now().getTime() - last > WINDOW_MS) return block('fuori finestra 24 ore: serve un template approvato');
  }

  // Chat sito: il messaggio si legge dall'API, nessun invio esterno.
  if (contact.channel === 'web') {
    await t.update(row.id, { status: 'sent', attempts: row.attempts + 1, updated_at: nowIso(ctx) });
    return 'sent';
  }

  const to = contact.phone_enc ? ctx.cipher.decrypt(contact.phone_enc) : '';
  // Fase 1: solo i numeri di test. Nessun messaggio a clienti reali.
  if (!ctx.config.WHATSAPP_TEST_RECIPIENTS.includes(to)) return block('destinatario non tra i numeri di test');
  if (row.kind === 'template' && !ctx.config.WHATSAPP_TEMPLATES_APPROVED) {
    await t.update(row.id, { status: 'simulated', block_reason: 'template non ancora approvato da Meta: invio simulato', updated_at: nowIso(ctx) });
    return 'simulated';
  }
  try {
    const body = ctx.cipher.decrypt(row.body_enc);
    const res =
      row.kind === 'template'
        ? await ctx.whatsapp.sendTemplate(to, { name: row.template_name!, language: TEMPLATE_LANGUAGE, params: row.template_params })
        : row.kind === 'interactive' && row.buttons.length
          ? await ctx.whatsapp.sendButtons(to, body, row.buttons)
          : await ctx.whatsapp.sendText(to, body);
    await t.update(row.id, { status: 'sent', attempts: row.attempts + 1, provider_message_id: res.providerMessageId, block_reason: null, updated_at: nowIso(ctx) });
    return 'sent';
  } catch (err) {
    const attempts = row.attempts + 1;
    const dead = attempts >= MAX_OUT_ATTEMPTS;
    await t.update(row.id, {
      status: dead ? 'failed' : 'pending',
      attempts,
      block_reason: String(err).slice(0, 200),
      next_attempt_at: new Date(ctx.clock.now().getTime() + backoff(attempts)).toISOString(),
      updated_at: nowIso(ctx),
    });
    ctx.log.warn('Agente: invio WhatsApp non riuscito', { outboxId: row.id, attempts });
    if (dead) await note(ctx, row.conversation_id, 'Messaggio non consegnato dopo vari tentativi.');
    return dead ? 'failed' : 'retry';
  }
}

export async function deliverOutbox(ctx: Ctx, opts: { conversationId?: string; limit?: number } = {}) {
  const rows = await ctx.store.table('agent_outbox').findMany(
    { status: 'pending', next_attempt_at: { lte: nowIso(ctx) }, ...(opts.conversationId ? { conversation_id: opts.conversationId } : {}) },
    { orderBy: 'created_at', limit: opts.limit ?? 50 },
  );
  const out = { sent: 0, simulated: 0, blocked: 0, retry: 0, failed: 0 };
  for (const r of rows) out[await deliverOne(ctx, r)]++;
  return out;
}

/** Aggiornamenti di consegna da Meta (sent/delivered/read/failed): idempotenti. */
export async function applyStatus(ctx: Ctx, s: { providerMessageId: string; status: string }): Promise<void> {
  const row = await ctx.store.table('agent_outbox').findOne({ provider_message_id: s.providerMessageId });
  if (!row || row.delivery === s.status) return;
  const order = ['sent', 'delivered', 'read'];
  if (s.status !== 'failed' && row.delivery && order.indexOf(row.delivery) > order.indexOf(s.status)) return;
  await ctx.store.table('agent_outbox').update(row.id, { delivery: s.status.slice(0, 20), updated_at: nowIso(ctx) });
}

/** Promemoria appuntamento (template utility) da 20 a 28 ore prima. */
async function bookingReminders(ctx: Ctx): Promise<number> {
  const now = ctx.clock.now().getTime();
  const rows = await ctx.store.table('agent_bookings').findMany({
    status: 'confirmed',
    reminder_sent_at: null,
    starts_at: { gte: new Date(now + 20 * HOUR).toISOString() },
  });
  const due = rows.filter((b) => new Date(b.starts_at).getTime() <= now + 28 * HOUR);
  for (const b of due) {
    const conv = await ctx.store.table('agent_conversations').get(b.conversation_id);
    const contact = conv && (await ctx.store.table('agent_contacts').get(conv.contact_id));
    if (!conv || !contact || contact.erased_at) continue;
    const when = new Date(b.starts_at);
    await enqueueOut(ctx, conv, {
      kind: 'template',
      author: 'system',
      template: {
        name: 'promemoria_appuntamento',
        params: [
          contact.display_name ?? 'cliente',
          when.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Rome' }),
          when.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' }),
        ],
      },
    });
    await ctx.store.table('agent_bookings').update(b.id, { reminder_sent_at: nowIso(ctx), updated_at: nowIso(ctx) });
  }
  return due.length;
}

/** Media scaduti: file cancellato, riga marcata (resta per l'audit). */
async function expireMedia(ctx: Ctx): Promise<number> {
  const rows = await ctx.store.table('agent_media').findMany({ deleted_at: null, expires_at: { lt: nowIso(ctx) } }, { limit: 200 });
  for (const m of rows) {
    await ctx.files.delete(m.file_key);
    await ctx.store.table('agent_media').update(m.id, { deleted_at: nowIso(ctx) });
  }
  return rows.length;
}

export async function runAgentJobs(ctx: Ctx) {
  if (!ctx.config.AGENT_ENABLED) return null;
  return {
    inbound: await drainInbound(ctx, { limit: 50 }),
    reminders: await bookingReminders(ctx),
    outbox: await deliverOutbox(ctx),
    mediaExpired: await expireMedia(ctx),
  };
}
