import { Forbidden, NotFound, Validation } from '../../lib/errors';
import type { AgentConversationRow } from '../../infra/store/schema';
import { audit } from '../audit';
import { nowIso, type Actor, type Ctx } from '../context';
import { enqueueOut, hasConsent, note, recordConsent, saveConversation } from './actions';
import { CONSENT_TEXT_VERSION, TEMPLATES } from './content';
import { deliverOutbox } from './delivery';
import { sanitize } from './redact';

/**
 * Console del proprietario. Ruoli da variabili d'ambiente (nessuna scorciatoia
 * di accesso): l'utente entra con il suo account dell'app; se la sua email è in
 * AGENT_ADMIN_EMAILS è admin, se è in AGENT_STAFF_EMAILS è staff.
 * - staff: conversazioni, pausa, presa in carico, risposte, bozze.
 * - admin: in più costi, export CSV e cancellazione dati su richiesta.
 */

export type ConsoleRole = 'admin' | 'staff';

export async function consoleRole(ctx: Ctx, actor: Actor, need: ConsoleRole = 'staff'): Promise<ConsoleRole> {
  if (!ctx.config.AGENT_ENABLED) throw NotFound();
  const user = await ctx.store.table('users').get(actor.userId);
  const email = user?.email?.toLowerCase() ?? '';
  const isAdmin = !!email && ctx.config.AGENT_ADMIN_EMAILS.map((e) => e.toLowerCase()).includes(email);
  const isStaff = isAdmin || (!!email && ctx.config.AGENT_STAFF_EMAILS.map((e) => e.toLowerCase()).includes(email));
  if (!user || user.deleted_at || !isStaff) throw Forbidden('Console riservata al negozio');
  if (need === 'admin' && !isAdmin) throw Forbidden('Operazione riservata all’amministratore');
  return isAdmin ? 'admin' : 'staff';
}

async function conv(ctx: Ctx, id: string): Promise<AgentConversationRow> {
  const c = await ctx.store.table('agent_conversations').get(id);
  if (!c) throw NotFound('Conversazione non trovata');
  return c;
}

const within24h = (ctx: Ctx, c: AgentConversationRow) => !!c.last_inbound_at && ctx.clock.now().getTime() - new Date(c.last_inbound_at).getTime() <= 24 * 3600_000;

export async function listConversations(ctx: Ctx, actor: Actor, status?: string) {
  await consoleRole(ctx, actor);
  const where = status && ['bot', 'paused', 'human', 'closed'].includes(status) ? { status: status as AgentConversationRow['status'] } : {};
  const rows = await ctx.store.table('agent_conversations').findMany(where, { orderBy: 'updated_at', desc: true, limit: 100 });
  const out = [];
  for (const c of rows) {
    const contact = await ctx.store.table('agent_contacts').get(c.contact_id);
    const last = await ctx.store.table('agent_messages').findMany({ conversation_id: c.id, direction: { in: ['in', 'out'] } }, { orderBy: 'created_at', desc: true, limit: 1 });
    const drafts = await ctx.store.table('agent_outbox').count({ conversation_id: c.id, status: 'draft' });
    out.push({
      id: c.id,
      channel: c.channel,
      status: c.status,
      name: contact?.erased_at ? 'Contatto cancellato' : (contact?.display_name ?? 'Senza nome'),
      demo: c.demo,
      handoffReason: c.handoff_reason,
      assignedTo: c.assigned_to,
      window24h: within24h(ctx, c),
      lastMessage: last[0] ? { text: last[0].text.slice(0, 120), at: last[0].created_at, direction: last[0].direction } : null,
      drafts,
      updatedAt: c.updated_at,
    });
  }
  return out;
}

export async function conversationDetail(ctx: Ctx, actor: Actor, id: string) {
  await consoleRole(ctx, actor);
  const c = await conv(ctx, id);
  const contact = await ctx.store.table('agent_contacts').get(c.contact_id);
  const messages = await ctx.store.table('agent_messages').findMany({ conversation_id: id }, { orderBy: 'created_at', limit: 500 });
  const drafts = await ctx.store.table('agent_outbox').findMany({ conversation_id: id, status: 'draft' }, { orderBy: 'created_at' });
  const tools = await ctx.store.table('agent_tool_calls').findMany({ conversation_id: id }, { orderBy: 'created_at', limit: 200 });
  const consents = {
    service: contact ? await hasConsent(ctx, contact.id, 'service') : null,
    marketing: contact ? await hasConsent(ctx, contact.id, 'marketing') : null,
    media_diagnosis: contact ? await hasConsent(ctx, contact.id, 'media_diagnosis') : null,
  };
  await audit(ctx, { actorKind: 'user', actorId: actor.userId, action: 'agent.console.view', entity: 'agent_conversation', entityId: id });
  return {
    id: c.id,
    channel: c.channel,
    status: c.status,
    demo: c.demo,
    handoffReason: c.handoff_reason,
    assignedTo: c.assigned_to,
    window24h: within24h(ctx, c),
    name: contact?.erased_at ? 'Contatto cancellato' : (contact?.display_name ?? 'Senza nome'),
    contactId: c.contact_id,
    consents,
    state: { device: c.state.device ?? null, problem: c.state.problem ?? null, ticket: c.state.ticket ?? null },
    messages: messages.map((m) => ({
      id: m.id,
      direction: m.direction,
      author: m.author,
      kind: m.kind,
      text: m.text,
      flags: m.flags,
      model: m.model,
      costMicros: m.cost_micros,
      at: m.created_at,
    })),
    // Le bozze si mostrano ripulite: il testo vero resta cifrato fino all'approvazione.
    drafts: drafts.map((d) => ({ id: d.id, text: sanitize(ctx.cipher.decrypt(d.body_enc)).forStorage, buttons: d.buttons, at: d.created_at })),
    tools: tools.map((t) => ({ tool: t.tool, outcome: t.outcome, summary: t.summary, input: t.input, ms: t.duration_ms, at: t.created_at })),
  };
}

export async function setConversationStatus(ctx: Ctx, actor: Actor, id: string, action: 'pause' | 'resume' | 'take' | 'close') {
  await consoleRole(ctx, actor);
  const c = await conv(ctx, id);
  const patch: Partial<AgentConversationRow> =
    action === 'pause'
      ? { status: 'paused' }
      : action === 'resume'
        ? { status: 'bot', assigned_to: null, handoff_reason: null, code_attempts: 0 }
        : action === 'take'
          ? { status: 'human', assigned_to: actor.userId }
          : { status: 'closed' };
  await saveConversation(ctx, c, patch);
  await note(ctx, id, { pause: 'Agente in pausa', resume: 'Agente riattivato', take: 'Presa in carico dal negozio', close: 'Conversazione chiusa' }[action]);
  await audit(ctx, { actorKind: 'user', actorId: actor.userId, action: `agent.console.${action}`, entity: 'agent_conversation', entityId: id });
  return { status: c.status };
}

/** Risposta scritta dal negozio. Fuori finestra 24 ore il testo libero viene bloccato: serve un template. */
export async function staffReply(ctx: Ctx, actor: Actor, id: string, text: string) {
  await consoleRole(ctx, actor);
  const c = await conv(ctx, id);
  const t = text.trim();
  if (t.length < 1 || t.length > 1500) throw Validation('Messaggio vuoto o troppo lungo');
  if (c.status === 'bot') await saveConversation(ctx, c, { status: 'human', assigned_to: actor.userId });
  const outId = await enqueueOut(ctx, c, { kind: 'text', text: t, author: 'staff', approvedBy: actor.userId });
  await audit(ctx, { actorKind: 'user', actorId: actor.userId, action: 'agent.console.reply', entity: 'agent_conversation', entityId: id });
  await deliverOutbox(ctx, { conversationId: id });
  const row = await ctx.store.table('agent_outbox').get(outId);
  return { outboxId: outId, status: row?.status, reason: row?.block_reason ?? null };
}

export async function decideDraft(ctx: Ctx, actor: Actor, outboxId: string, decision: 'approve' | 'discard') {
  await consoleRole(ctx, actor);
  const row = await ctx.store.table('agent_outbox').get(outboxId);
  if (!row || row.status !== 'draft') throw NotFound('Bozza non trovata');
  await ctx.store.table('agent_outbox').update(row.id, {
    status: decision === 'approve' ? 'pending' : 'discarded',
    approved_by: actor.userId,
    next_attempt_at: nowIso(ctx),
    updated_at: nowIso(ctx),
  });
  await note(ctx, row.conversation_id, decision === 'approve' ? 'Bozza approvata' : 'Bozza scartata');
  await audit(ctx, { actorKind: 'user', actorId: actor.userId, action: `agent.console.draft.${decision}`, entity: 'agent_outbox', entityId: row.id });
  if (decision === 'approve') await deliverOutbox(ctx, { conversationId: row.conversation_id });
  const after = await ctx.store.table('agent_outbox').get(row.id);
  return { status: after?.status, reason: after?.block_reason ?? null };
}

/** Notifica con template (preventivo pronto, ritardo, riparazione pronta, promemoria ritiro…). */
export async function sendTemplate(ctx: Ctx, actor: Actor, id: string, name: string, params: string[]) {
  await consoleRole(ctx, actor);
  const def = TEMPLATES[name];
  if (!def) throw Validation('Template sconosciuto');
  if (params.length !== def.params.length || params.some((p) => p.length < 1 || p.length > 60)) {
    throw Validation(`Parametri richiesti: ${def.params.join(', ')}`);
  }
  const clean = params.map((p) => sanitize(p).forStorage);
  const c = await conv(ctx, id);
  const outId = await enqueueOut(ctx, c, { kind: 'template', template: { name, params: clean }, author: 'staff', approvedBy: actor.userId });
  await audit(ctx, { actorKind: 'user', actorId: actor.userId, action: 'agent.console.template', entity: 'agent_conversation', entityId: id, meta: { template: name } });
  await deliverOutbox(ctx, { conversationId: id });
  const row = await ctx.store.table('agent_outbox').get(outId);
  return { outboxId: outId, status: row?.status, reason: row?.block_reason ?? null };
}

/** Consenso marketing registrato dal negozio (es. modulo firmato in negozio). */
export async function setMarketingConsent(ctx: Ctx, actor: Actor, contactId: string, granted: boolean) {
  await consoleRole(ctx, actor);
  await recordConsent(ctx, contactId, 'marketing', granted, 'console', CONSENT_TEXT_VERSION);
  await audit(ctx, { actorKind: 'user', actorId: actor.userId, action: 'agent.console.marketing_consent', entity: 'agent_contact', entityId: contactId, meta: { granted } });
}

export async function costs(ctx: Ctx, actor: Actor, days = 14) {
  await consoleRole(ctx, actor, 'admin');
  const since = new Date(ctx.clock.now().getTime() - days * 86_400_000).toISOString();
  const rows = await ctx.store.table('agent_messages').findMany({ direction: { in: ['out', 'internal'] }, created_at: { gte: since } });
  const byDay = new Map<string, { day: string; model: string; replies: number; inputTokens: number; outputTokens: number; costMicros: number; latencyMs: number }>();
  for (const r of rows) {
    if (!r.model) continue;
    const day = new Date(r.created_at).toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' });
    const k = `${day}|${r.model}`;
    const e = byDay.get(k) ?? { day, model: r.model, replies: 0, inputTokens: 0, outputTokens: 0, costMicros: 0, latencyMs: 0 };
    e.replies++;
    e.inputTokens += r.input_tokens ?? 0;
    e.outputTokens += r.output_tokens ?? 0;
    e.costMicros += r.cost_micros ?? 0;
    e.latencyMs += r.latency_ms ?? 0;
    byDay.set(k, e);
  }
  const handoffs = await ctx.store.table('agent_conversations').count({ status: 'human', updated_at: { gte: since } });
  const drafts = await ctx.store.table('agent_outbox').count({ status: 'draft' });
  const blocked = await ctx.store.table('agent_outbox').count({ status: 'blocked', updated_at: { gte: since } });
  return {
    budgetUsdPerDay: ctx.config.AGENT_DAILY_BUDGET_USD,
    rows: [...byDay.values()].sort((a, b) => b.day.localeCompare(a.day)).map((e) => ({ ...e, avgLatencyMs: Math.round(e.latencyMs / Math.max(1, e.replies)) })),
    quality: { handoffs, pendingDrafts: drafts, blockedMessages: blocked },
  };
}

const csv = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""').replace(/\n/g, ' ')}"`;

/** Export CSV delle conversazioni (testi già ripuliti, nessun telefono). */
export async function exportCsv(ctx: Ctx, actor: Actor): Promise<string> {
  await consoleRole(ctx, actor, 'admin');
  const lines = ['conversazione,canale,stato,demo,direzione,autore,tipo,testo,modello,costo_micro_usd,data'];
  const convs = await ctx.store.table('agent_conversations').findMany({}, { orderBy: 'created_at', limit: 5000 });
  for (const c of convs) {
    const msgs = await ctx.store.table('agent_messages').findMany({ conversation_id: c.id }, { orderBy: 'created_at' });
    for (const m of msgs) lines.push([c.id, c.channel, c.status, c.demo, m.direction, m.author, m.kind, m.text, m.model, m.cost_micros, m.created_at].map(csv).join(','));
  }
  await audit(ctx, { actorKind: 'user', actorId: actor.userId, action: 'agent.console.export' });
  return lines.join('\n') + '\n';
}

/**
 * Cancellazione su richiesta (GDPR): anonimizza contatto, testi e media; le
 * prenotazioni restano come storico ma senza dati che riportino alla persona.
 */
export async function eraseContact(ctx: Ctx, actor: Actor, contactId: string) {
  await consoleRole(ctx, actor, 'admin');
  const contact = await ctx.store.table('agent_contacts').get(contactId);
  if (!contact) throw NotFound('Contatto non trovato');
  const now = nowIso(ctx);
  await ctx.store.table('agent_contacts').update(contact.id, {
    external_hash: `erased:${contact.id}`,
    phone_enc: null,
    display_name: null,
    erased_at: now,
    updated_at: now,
  });
  const convs = await ctx.store.table('agent_conversations').findMany({ contact_id: contact.id });
  for (const c of convs) {
    for (const m of await ctx.store.table('agent_messages').findMany({ conversation_id: c.id })) {
      await ctx.store.table('agent_messages').update(m.id, { text: '[cancellato su richiesta]', flags: [] });
    }
    for (const o of await ctx.store.table('agent_outbox').findMany({ conversation_id: c.id })) {
      await ctx.store.table('agent_outbox').update(o.id, {
        body_enc: ctx.cipher.encrypt('[cancellato]'),
        template_params: [],
        status: o.status === 'pending' || o.status === 'draft' ? 'discarded' : o.status,
        updated_at: now,
      });
    }
    for (const media of await ctx.store.table('agent_media').findMany({ conversation_id: c.id, deleted_at: null })) {
      await ctx.files.delete(media.file_key);
      await ctx.store.table('agent_media').update(media.id, { deleted_at: now });
    }
    for (const t of await ctx.store.table('agent_tool_calls').findMany({ conversation_id: c.id })) {
      await ctx.store.table('agent_tool_calls').update(t.id, { input: {} });
    }
    await ctx.store.table('agent_conversations').update(c.id, { status: 'closed', state: {}, updated_at: now, version: c.version + 1 });
  }
  await audit(ctx, { actorKind: 'user', actorId: actor.userId, action: 'agent.console.erase', entity: 'agent_contact', entityId: contact.id });
  return { erased: true, conversations: convs.length };
}
