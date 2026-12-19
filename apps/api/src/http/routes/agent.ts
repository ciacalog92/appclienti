import { Hono, type MiddlewareHandler } from 'hono';
import { z } from 'zod';
import type { Ctx } from '../../domain/context';
import { contactHash, type InboundPayload } from '../../domain/agent/brain';
import * as consoleOps from '../../domain/agent/console';
import { applyStatus, deliverOutbox, drainInbound, enqueueInbound } from '../../domain/agent/delivery';
import { randomToken, safeEqual, sha256 } from '../../lib/crypto';
import { BadRequest, NotFound, Unauthorized } from '../../lib/errors';
import { verifyMetaSignature } from '../../infra/whatsapp/signature';
import { actorOf, body, rateLimit, requireAuth, type AppEnv } from '../helpers';

/* ---------------- formato webhook Meta (solo i campi usati) ---------------- */

const MetaMessage = z.object({
  from: z.string().regex(/^\d{6,15}$/),
  id: z.string().min(5).max(200),
  timestamp: z.string().regex(/^\d+$/),
  type: z.string(),
  text: z.object({ body: z.string() }).optional(),
  interactive: z
    .object({
      type: z.string(),
      button_reply: z.object({ id: z.string(), title: z.string() }).optional(),
      list_reply: z.object({ id: z.string(), title: z.string() }).optional(),
    })
    .optional(),
  button: z.object({ payload: z.string().optional(), text: z.string() }).optional(),
  image: z.object({ id: z.string(), mime_type: z.string(), caption: z.string().optional() }).optional(),
  audio: z.object({ id: z.string(), mime_type: z.string() }).optional(),
  video: z.object({ id: z.string(), mime_type: z.string(), caption: z.string().optional() }).optional(),
  document: z.object({ id: z.string(), mime_type: z.string(), caption: z.string().optional() }).optional(),
});

const MetaWebhook = z.object({
  object: z.string(),
  entry: z.array(
    z.object({
      changes: z.array(
        z.object({
          field: z.string(),
          value: z.object({
            metadata: z.object({ phone_number_id: z.string() }).optional(),
            contacts: z.array(z.object({ wa_id: z.string(), profile: z.object({ name: z.string() }).optional() })).optional(),
            messages: z.array(z.unknown()).optional(),
            statuses: z.array(z.object({ id: z.string(), status: z.string() })).optional(),
          }),
        }),
      ),
    }),
  ),
});

export function toInbound(m: z.infer<typeof MetaMessage>, name: string | null): InboundPayload {
  const at = new Date(Number(m.timestamp) * 1000).toISOString();
  const base = { channel: 'whatsapp' as const, externalId: m.from, displayName: name, at };
  const reply = m.interactive?.button_reply ?? m.interactive?.list_reply;
  if (m.type === 'text' && m.text) return { ...base, type: 'text', text: m.text.body };
  if (m.type === 'interactive' && reply) return { ...base, type: 'button', text: reply.title, buttonId: reply.id };
  if (m.type === 'button' && m.button) return { ...base, type: 'button', text: m.button.text, buttonId: m.button.payload ?? null };
  for (const kind of ['image', 'audio', 'video', 'document'] as const) {
    const media = m[kind];
    if (m.type === kind && media) {
      return { ...base, type: 'media', text: 'caption' in media ? (media.caption ?? null) : null, media: { id: media.id, mime: media.mime_type, kind } };
    }
  }
  return { ...base, type: 'unsupported' };
}

const WebMessage = z.object({
  text: z.string().max(2000).optional(),
  buttonId: z.string().max(300).optional(),
  name: z.string().max(40).optional(),
});

export function agentRoutes(ctx: Ctx) {
  const r = new Hono<AppEnv>();
  const enabled: MiddlewareHandler<AppEnv> = async (_c, next) => {
    if (!ctx.config.AGENT_ENABLED) throw NotFound();
    await next();
  };
  const now = () => ctx.clock.now().getTime();
  r.use('/agent/*', enabled);

  /* ---------------- WhatsApp: verifica e webhook ---------------- */
  r.get('/agent/whatsapp/webhook', (c) => {
    const token = ctx.config.WHATSAPP_VERIFY_TOKEN;
    const given = c.req.query('hub.verify_token') ?? '';
    if (c.req.query('hub.mode') !== 'subscribe' || !token || !safeEqual(given, token)) throw Unauthorized('Token di verifica non valido');
    return c.text(c.req.query('hub.challenge') ?? '');
  });

  r.post('/agent/whatsapp/webhook', async (c) => {
    const secret = ctx.config.WHATSAPP_APP_SECRET;
    const raw = new Uint8Array(await c.req.arrayBuffer());
    if (!secret || !verifyMetaSignature(secret, raw, c.req.header('x-hub-signature-256'))) throw Unauthorized('Firma non valida');
    let parsed: z.infer<typeof MetaWebhook>;
    try {
      parsed = MetaWebhook.parse(JSON.parse(new TextDecoder().decode(raw)));
    } catch {
      throw BadRequest('Payload non valido');
    }
    const ids: string[] = [];
    let duplicates = 0;
    for (const entry of parsed.entry) {
      for (const change of entry.changes) {
        const v = change.value;
        // Solo il numero configurato: eventi di altri numeri dello stesso account vengono ignorati.
        if (ctx.config.WHATSAPP_PHONE_NUMBER_ID && v.metadata?.phone_number_id !== ctx.config.WHATSAPP_PHONE_NUMBER_ID) continue;
        for (const s of v.statuses ?? []) await applyStatus(ctx, { providerMessageId: s.id, status: s.status });
        for (const rawMsg of v.messages ?? []) {
          const m = MetaMessage.safeParse(rawMsg);
          if (!m.success) continue;
          const name = v.contacts?.find((x) => x.wa_id === m.data.from)?.profile?.name ?? null;
          const res = await enqueueInbound(ctx, `wa:${m.data.id}`, toInbound(m.data, name));
          if (res.duplicate) duplicates++;
          else if (res.id) ids.push(res.id);
        }
      }
    }
    // Elabora subito gli eventi nuovi; se qualcosa fallisce resta in coda per il job.
    if (ids.length) {
      await drainInbound(ctx, { ids }).catch((err) => ctx.log.warn('Agente: elaborazione rinviata', { error: String(err).slice(0, 200) }));
      await deliverOutbox(ctx).catch((err) => ctx.log.warn('Agente: invio rinviato', { error: String(err).slice(0, 200) }));
    }
    return c.json({ received: ids.length, duplicates });
  });

  /* ---------------- chat del sito (stesso cervello) ---------------- */
  const webLimit = rateLimit({ name: 'agent-web', max: 30, windowMs: 60_000, trustProxy: ctx.config.TRUST_PROXY, now });
  const sessionLimit = rateLimit({ name: 'agent-web-session', max: 10, windowMs: 3_600_000, trustProxy: ctx.config.TRUST_PROXY, now });

  const webSession = (token: string | undefined) => {
    if (!token || token.length < 32 || token.length > 128) throw Unauthorized('Sessione chat mancante');
    return sha256(`agent-web:${token}`);
  };

  /** Il token è mostrato una volta sola al browser; sul server resta solo il suo hash. */
  r.post('/agent/web/session', sessionLimit, (c) => c.json({ token: randomToken(32) }, 201));

  r.post('/agent/web/messages', webLimit, async (c) => {
    const sid = webSession(c.req.header('x-agent-session'));
    const input = await body(c, WebMessage);
    if (!input.text?.trim() && !input.buttonId) throw BadRequest('Messaggio vuoto');
    const at = ctx.clock.now().toISOString();
    const payload: InboundPayload = {
      channel: 'web',
      externalId: sid,
      displayName: input.name ?? null,
      type: input.buttonId ? 'button' : 'text',
      text: input.text ?? null,
      buttonId: input.buttonId ?? null,
      at,
    };
    const key = c.req.header('idempotency-key');
    const res = await enqueueInbound(ctx, `web:${sid}:${key ?? randomToken(12)}`, payload);
    if (res.id) {
      await drainInbound(ctx, { ids: [res.id] });
      await deliverOutbox(ctx);
    }
    return c.json({ accepted: !res.duplicate, messages: await webMessages(ctx, sid, at) });
  });

  r.get('/agent/web/messages', webLimit, async (c) => {
    const sid = webSession(c.req.header('x-agent-session'));
    const after = c.req.query('after');
    return c.json({ messages: await webMessages(ctx, sid, after && !Number.isNaN(Date.parse(after)) ? after : undefined) });
  });

  /* ---------------- console del negozio ---------------- */
  r.use('/agent/console/*', requireAuth(ctx));
  r.get('/agent/console/me', async (c) => c.json({ role: await consoleOps.consoleRole(ctx, actorOf(c)) }));
  r.get('/agent/console/conversations', async (c) => c.json({ items: await consoleOps.listConversations(ctx, actorOf(c), c.req.query('status')) }));
  r.get('/agent/console/conversations/:id', async (c) => c.json(await consoleOps.conversationDetail(ctx, actorOf(c), c.req.param('id'))));
  for (const action of ['pause', 'resume', 'take', 'close'] as const) {
    r.post(`/agent/console/conversations/:id/${action}`, async (c) => c.json(await consoleOps.setConversationStatus(ctx, actorOf(c), c.req.param('id'), action)));
  }
  r.post('/agent/console/conversations/:id/reply', async (c) => {
    const input = await body(c, z.object({ text: z.string() }));
    return c.json(await consoleOps.staffReply(ctx, actorOf(c), c.req.param('id'), input.text));
  });
  r.post('/agent/console/conversations/:id/template', async (c) => {
    const input = await body(c, z.object({ name: z.string().max(60), params: z.array(z.string()).max(6) }));
    return c.json(await consoleOps.sendTemplate(ctx, actorOf(c), c.req.param('id'), input.name, input.params));
  });
  r.post('/agent/console/drafts/:id/:decision{approve|discard}', async (c) =>
    c.json(await consoleOps.decideDraft(ctx, actorOf(c), c.req.param('id'), c.req.param('decision') as 'approve' | 'discard')),
  );
  r.post('/agent/console/contacts/:id/marketing', async (c) => {
    const input = await body(c, z.object({ granted: z.boolean() }));
    await consoleOps.setMarketingConsent(ctx, actorOf(c), c.req.param('id'), input.granted);
    return c.body(null, 204);
  });
  r.post('/agent/console/contacts/:id/erase', async (c) => c.json(await consoleOps.eraseContact(ctx, actorOf(c), c.req.param('id'))));
  r.get('/agent/console/costs', async (c) => c.json(await consoleOps.costs(ctx, actorOf(c))));
  r.get('/agent/console/export.csv', async (c) => {
    const text = await consoleOps.exportCsv(ctx, actorOf(c));
    c.header('content-type', 'text/csv; charset=utf-8');
    c.header('content-disposition', 'attachment; filename="agente-conversazioni.csv"');
    c.header('cache-control', 'private, no-store');
    return c.body(text);
  });
  return r;
}

/** Messaggi in uscita della chat sito (testo vero, solo per chi ha il token). */
async function webMessages(ctx: Ctx, sid: string, after?: string) {
  const contact = await ctx.store.table('agent_contacts').findOne({ channel: 'web', external_hash: contactHash(ctx, 'web', sid) });
  if (!contact || contact.erased_at) return [];
  const convs = await ctx.store.table('agent_conversations').findMany({ contact_id: contact.id });
  const out: { id: string; text: string; buttons: { id: string; title: string }[]; at: string }[] = [];
  for (const conv of convs) {
    const rows = await ctx.store.table('agent_outbox').findMany(
      { conversation_id: conv.id, status: { in: ['sent', 'simulated'] }, ...(after ? { created_at: { gte: after } } : {}) },
      { orderBy: 'created_at' },
    );
    for (const r of rows) out.push({ id: r.id, text: ctx.cipher.decrypt(r.body_enc), buttons: r.buttons, at: r.created_at });
  }
  return out.sort((a, b) => a.at.localeCompare(b.at));
}
