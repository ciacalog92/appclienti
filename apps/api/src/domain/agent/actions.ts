import { romeDate } from '../../lib/time';
import { uuid } from '../../lib/crypto';
import type { AgentConsentKind, AgentConversationRow, AgentState } from '../../infra/store/schema';
import { audit } from '../audit';
import { nowIso, type Ctx } from '../context';
import { HANDOFF_REPLY, TEMPLATES } from './content';
import { sanitize } from './redact';

/** Operazioni di base dell'agente, condivise da cervello, strumenti e console. */

export const today = (ctx: Ctx) => romeDate(ctx.clock.now());

export async function hasConsent(ctx: Ctx, contactId: string, kind: AgentConsentKind): Promise<boolean | null> {
  const rows = await ctx.store.table('agent_consents').findMany({ contact_id: contactId, kind }, { orderBy: 'created_at', desc: true, limit: 1 });
  return rows[0] ? rows[0].granted : null;
}

export async function recordConsent(
  ctx: Ctx,
  contactId: string,
  kind: AgentConsentKind,
  granted: boolean,
  source: 'whatsapp' | 'web' | 'console',
  textVersion: string,
): Promise<void> {
  await ctx.store.table('agent_consents').insert({
    id: uuid(),
    contact_id: contactId,
    kind,
    granted,
    text_version: textVersion,
    source,
    created_at: nowIso(ctx),
  });
  await audit(ctx, { actorKind: 'system', action: `agent.consent.${kind}.${granted ? 'granted' : 'denied'}`, entity: 'agent_contact', entityId: contactId });
}

export async function addMessage(
  ctx: Ctx,
  conversationId: string,
  m: {
    direction: 'in' | 'out' | 'internal';
    author: 'customer' | 'agent' | 'staff' | 'system';
    kind: 'text' | 'interactive' | 'template' | 'media' | 'note';
    text: string;
    flags?: string[];
    usage?: { model: string; inputTokens: number; outputTokens: number; costMicros: number; latencyMs: number } | null;
  },
): Promise<string> {
  const id = uuid();
  await ctx.store.table('agent_messages').insert({
    id,
    conversation_id: conversationId,
    direction: m.direction,
    author: m.author,
    kind: m.kind,
    text: m.text,
    flags: m.flags ?? [],
    model: m.usage?.model ?? null,
    input_tokens: m.usage?.inputTokens ?? null,
    output_tokens: m.usage?.outputTokens ?? null,
    cost_micros: m.usage?.costMicros ?? null,
    latency_ms: m.usage?.latencyMs ?? null,
    created_at: nowIso(ctx),
  });
  return id;
}

export const note = (ctx: Ctx, conversationId: string, text: string) =>
  addMessage(ctx, conversationId, { direction: 'internal', author: 'system', kind: 'note', text });

export interface OutgoingMessage {
  kind: 'text' | 'interactive' | 'template';
  text?: string;
  buttons?: { id: string; title: string }[];
  template?: { name: string; params: string[] };
  author?: 'agent' | 'staff' | 'system';
  /** true = bozza da approvare in console, non parte da sola. */
  draft?: boolean;
  approvedBy?: string | null;
  usage?: Parameters<typeof addMessage>[2]['usage'];
}

/**
 * Mette un messaggio in uscita: il testo vero (cifrato) nella outbox, la copia
 * ripulita nella conversazione. L'invio vero lo fa `deliverOutbox`.
 */
export async function enqueueOut(ctx: Ctx, conv: AgentConversationRow, m: OutgoingMessage): Promise<string> {
  const now = nowIso(ctx);
  const body =
    m.kind === 'template'
      ? TEMPLATES[m.template!.name]!.preview(m.template!.params)
      : (m.text ?? '').slice(0, 1500);
  const buttons = (m.buttons ?? []).slice(0, 3).map((b) => ({ id: b.id.slice(0, 256), title: b.title.slice(0, 20) }));
  const id = uuid();
  await ctx.store.table('agent_outbox').insert({
    id,
    conversation_id: conv.id,
    kind: m.kind === 'text' && buttons.length ? 'interactive' : m.kind,
    body_enc: ctx.cipher.encrypt(body),
    buttons,
    template_name: m.template?.name ?? null,
    template_params: m.template?.params ?? [],
    status: m.draft ? 'draft' : 'pending',
    block_reason: null,
    attempts: 0,
    next_attempt_at: now,
    provider_message_id: null,
    delivery: null,
    approved_by: m.approvedBy ?? null,
    created_at: now,
    updated_at: now,
  });
  await addMessage(ctx, conv.id, {
    direction: m.draft ? 'internal' : 'out',
    author: m.author ?? 'agent',
    kind: m.kind === 'template' ? 'template' : buttons.length ? 'interactive' : 'text',
    text: (m.draft ? '[BOZZA] ' : m.kind === 'template' ? `[template ${m.template!.name}] ` : '') + sanitize(body).forStorage,
    usage: m.usage ?? null,
  });
  return id;
}

export async function saveConversation(ctx: Ctx, conv: AgentConversationRow, patch: Partial<AgentConversationRow>): Promise<AgentConversationRow> {
  const next = await ctx.store.table('agent_conversations').update(conv.id, { ...patch, version: conv.version + 1, updated_at: nowIso(ctx) }, { expectVersion: conv.version });
  Object.assign(conv, next);
  return conv;
}

export async function setState(ctx: Ctx, conv: AgentConversationRow, patch: Partial<AgentState>): Promise<void> {
  await saveConversation(ctx, conv, { state: { ...conv.state, ...patch } });
}

/** Passaggio a una persona: l'agente si ferma su questa chat finché lo staff non la riattiva. */
export async function handoff(ctx: Ctx, conv: AgentConversationRow, reason: string, opts: { tellCustomer?: boolean } = {}): Promise<void> {
  if (conv.status === 'human' || conv.status === 'closed') return;
  await saveConversation(ctx, conv, { status: 'human', handoff_reason: reason.slice(0, 200) });
  await note(ctx, conv.id, `Passata a una persona: ${reason}`);
  await audit(ctx, { actorKind: 'system', action: 'agent.handoff', entity: 'agent_conversation', entityId: conv.id, meta: { reason: reason.slice(0, 80) } });
  if (opts.tellCustomer !== false) await enqueueOut(ctx, conv, { kind: 'text', text: HANDOFF_REPLY, author: 'system' });
}

export async function logTool(
  ctx: Ctx,
  conversationId: string,
  t: { tool: string; input: Record<string, unknown>; outcome: 'ok' | 'denied' | 'error'; summary: string; durationMs: number },
): Promise<void> {
  await ctx.store.table('agent_tool_calls').insert({
    id: uuid(),
    conversation_id: conversationId,
    tool: t.tool,
    input: t.input,
    outcome: t.outcome,
    summary: t.summary.slice(0, 200),
    duration_ms: t.durationMs,
    created_at: nowIso(ctx),
  });
}
