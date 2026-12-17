import {
  TICKET_STATUS_LABELS,
  routes,
  type TicketCreateInput,
  type TicketDetailDTO,
  type TicketDTO,
} from '@bottega/shared';
import { uuid } from '../lib/crypto';
import { Conflict, NotFound } from '../lib/errors';
import { maskCardNumbers } from '../lib/mask';
import type { TicketMessageRow, TicketRow } from '../infra/store/schema';
import { audit } from './audit';
import { nowIso, type Actor, type Ctx } from './context';
import { notify } from './notifications';
import { requireDevice, requireRepair } from './policy';

/**
 * Assistenza in chat con il negozio. Regola anti-truffa: Bottega Tech non chiede
 * mai password, codici OTP o dati della carta; i numeri di carta scritti per
 * errore vengono mascherati prima del salvataggio.
 */

export const ANTI_PHISHING_NOTICE =
  'Bottega Tech non ti chiederà mai password, codici ricevuti via SMS o dati della carta, né in chat né al telefono.';

const CARD_WARNING =
  'Abbiamo nascosto un numero di carta dal tuo messaggio. Non serve mai condividerlo: i pagamenti si fanno solo dalla schermata di pagamento.';

async function toTicketDTO(ctx: Ctx, t: TicketRow): Promise<TicketDTO> {
  const [last] = await ctx.store.table('ticket_messages').findMany({ ticket_id: t.id }, { orderBy: 'created_at', desc: true, limit: 1 });
  return {
    id: t.id,
    subject: t.subject,
    category: t.category,
    status: t.status,
    statusLabel: TICKET_STATUS_LABELS[t.status],
    createdAt: t.created_at,
    updatedAt: t.updated_at,
    lastMessagePreview: last ? last.body.slice(0, 120) : '',
    unreadForCustomer: t.unread_for_customer,
    rating: t.rating,
  };
}

const toMessageDTO = (m: TicketMessageRow) => ({ id: m.id, authorKind: m.author_kind, authorName: m.author_name, body: m.body, createdAt: m.created_at });

async function requireTicket(ctx: Ctx, actor: Actor, id: string): Promise<TicketRow> {
  const t = await ctx.store.table('support_tickets').get(id);
  if (!t || t.user_id !== actor.userId) throw NotFound('Conversazione non trovata');
  return t;
}

async function addMessage(ctx: Ctx, ticketId: string, kind: TicketMessageRow['author_kind'], author: string, body: string) {
  return ctx.store.table('ticket_messages').insert({ id: uuid(), ticket_id: ticketId, author_kind: kind, author_name: author, body, created_at: nowIso(ctx) });
}

async function customerMessage(ctx: Ctx, actor: Actor, ticket: TicketRow, raw: string): Promise<void> {
  const { text, masked } = maskCardNumbers(raw);
  const user = await ctx.store.table('users').get(actor.userId);
  await addMessage(ctx, ticket.id, 'customer', user?.full_name ?? 'Cliente', text);
  if (masked) await addMessage(ctx, ticket.id, 'system', 'Bottega Tech', CARD_WARNING);
  await ctx.store.table('outbox').insert({
    id: uuid(),
    topic: 'ticket_message',
    payload: { ticketId: ticket.id, subject: ticket.subject, customerId: actor.userId, customerName: user?.full_name ?? '', body: text },
    status: 'pending',
    attempts: 0,
    last_error: null,
    created_at: nowIso(ctx),
    processed_at: null,
  });
}

export async function listTickets(ctx: Ctx, actor: Actor): Promise<TicketDTO[]> {
  const rows = await ctx.store.table('support_tickets').findMany({ user_id: actor.userId }, { orderBy: 'updated_at', desc: true });
  return Promise.all(rows.map((t) => toTicketDTO(ctx, t)));
}

export async function getTicket(ctx: Ctx, actor: Actor, id: string): Promise<TicketDetailDTO> {
  let t = await requireTicket(ctx, actor, id);
  if (t.unread_for_customer) t = await ctx.store.table('support_tickets').update(t.id, { unread_for_customer: false });
  const messages = await ctx.store.table('ticket_messages').findMany({ ticket_id: t.id }, { orderBy: 'created_at' });
  return { ...(await toTicketDTO(ctx, t)), messages: messages.map(toMessageDTO) };
}

export async function createTicket(ctx: Ctx, actor: Actor, input: TicketCreateInput): Promise<TicketDetailDTO> {
  if (input.deviceId) await requireDevice(ctx, actor.userId, input.deviceId);
  if (input.repairId) await requireRepair(ctx, actor.userId, input.repairId);
  const now = nowIso(ctx);
  const t = await ctx.store.table('support_tickets').insert({
    id: uuid(),
    user_id: actor.userId,
    subject: input.subject,
    category: input.category,
    status: 'waiting_shop',
    device_id: input.deviceId ?? null,
    repair_id: input.repairId ?? null,
    rating: null,
    rating_comment: null,
    unread_for_customer: false,
    created_at: now,
    updated_at: now,
    closed_at: null,
  });
  await addMessage(ctx, t.id, 'system', 'Bottega Tech', `Ciao! Un tecnico ti risponde negli orari di apertura. ${ANTI_PHISHING_NOTICE}`);
  await customerMessage(ctx, actor, t, input.message);
  await audit(ctx, { actorKind: 'user', actorId: actor.userId, action: 'ticket.created', entity: 'ticket', entityId: t.id });
  return getTicket(ctx, actor, t.id);
}

export async function postCustomerMessage(ctx: Ctx, actor: Actor, id: string, body: string): Promise<TicketDetailDTO> {
  const t = await requireTicket(ctx, actor, id);
  if (t.status === 'closed') throw Conflict('La conversazione è chiusa: aprine una nuova');
  await customerMessage(ctx, actor, t, body);
  await ctx.store.table('support_tickets').update(t.id, { status: 'waiting_shop', updated_at: nowIso(ctx) });
  return getTicket(ctx, actor, t.id);
}

export async function rateTicket(ctx: Ctx, actor: Actor, id: string, rating: number, comment?: string): Promise<TicketDTO> {
  const t = await requireTicket(ctx, actor, id);
  if (t.status !== 'closed') throw Conflict('Puoi valutare l’assistenza quando la conversazione è chiusa');
  return toTicketDTO(ctx, await ctx.store.table('support_tickets').update(t.id, { rating, rating_comment: comment ?? null }));
}

/** Risposta del tecnico (dal gestionale o dagli strumenti demo). */
export async function postStaffMessage(ctx: Ctx, ticketId: string, input: { body: string; authorName: string; closeTicket?: boolean }) {
  const t = await ctx.store.table('support_tickets').get(ticketId);
  if (!t) throw NotFound('Conversazione non trovata');
  await addMessage(ctx, t.id, 'staff', input.authorName, input.body);
  const now = nowIso(ctx);
  await ctx.store.table('support_tickets').update(t.id, {
    status: input.closeTicket ? 'closed' : 'waiting_customer',
    unread_for_customer: true,
    updated_at: now,
    ...(input.closeTicket ? { closed_at: now } : {}),
  });
  await notify(ctx, { userId: t.user_id, type: 'support.reply', path: routes.ticket(t.id) });
}
