import type { Rows, TableName } from './schema';

/**
 * Relazioni e indici, accanto a `SCHEMA`. Da qui il generatore ricava le
 * chiavi esterne della migrazione Postgres e le relazioni di PocketBase;
 * il simulatore PostgREST dei test le fa rispettare.
 *
 * `onDelete`:
 * - cascade: righe figlie che non hanno senso da sole (righe preventivo, messaggi);
 * - set null: riferimenti facoltativi (es. ricevuta cancellata con l'account);
 * - restrict: dati che non si cancellano mai davvero (utenti e dispositivi si anonimizzano).
 */
export type OnDelete = 'cascade' | 'set null' | 'restrict';

export interface ForeignKey {
  table: TableName;
  column: string;
  references: TableName;
  onDelete: OnDelete;
}

type Fk<T extends TableName> = [column: keyof Rows[T] & string, references: TableName, onDelete: OnDelete];

const fk = <T extends TableName>(table: T, ...defs: Fk<T>[]): ForeignKey[] =>
  defs.map(([column, references, onDelete]) => ({ table, column, references, onDelete }));

export const FOREIGN_KEYS: ForeignKey[] = [
  ...fk('auth_identities', ['user_id', 'users', 'cascade']),
  ...fk('sessions', ['user_id', 'users', 'cascade']),
  ...fk('otp_challenges', ['user_id', 'users', 'set null']),
  ...fk('organizations', ['owner_user_id', 'users', 'restrict']),
  ...fk('memberships', ['org_id', 'organizations', 'cascade'], ['user_id', 'users', 'cascade']),
  ...fk('devices', ['owner_user_id', 'users', 'restrict'], ['org_id', 'organizations', 'set null'], ['assigned_user_id', 'users', 'set null']),
  ...fk('battery_readings', ['device_id', 'devices', 'cascade']),
  ...fk('bookings', ['customer_user_id', 'users', 'restrict'], ['device_id', 'devices', 'restrict'], ['location_id', 'locations', 'restrict']),
  ...fk(
    'repairs',
    ['customer_user_id', 'users', 'restrict'],
    ['org_id', 'organizations', 'set null'],
    ['device_id', 'devices', 'restrict'],
    ['booking_id', 'bookings', 'set null'],
  ),
  ...fk('repair_events', ['repair_id', 'repairs', 'cascade']),
  ...fk('quotes', ['repair_id', 'repairs', 'cascade'], ['decided_by_user_id', 'users', 'set null']),
  ...fk('quote_lines', ['quote_id', 'quotes', 'cascade']),
  ...fk('payments', ['user_id', 'users', 'restrict'], ['receipt_document_id', 'documents', 'set null']),
  ...fk('subscriptions', ['plan_id', 'plans', 'restrict'], ['owner_user_id', 'users', 'restrict'], ['org_id', 'organizations', 'set null']),
  ...fk('subscription_devices', ['subscription_id', 'subscriptions', 'cascade'], ['device_id', 'devices', 'restrict']),
  ...fk('benefit_usages', ['subscription_id', 'subscriptions', 'cascade'], ['repair_id', 'repairs', 'set null']),
  ...fk('support_tickets', ['user_id', 'users', 'cascade'], ['device_id', 'devices', 'set null'], ['repair_id', 'repairs', 'set null']),
  ...fk('ticket_messages', ['ticket_id', 'support_tickets', 'cascade']),
  ...fk('notifications', ['user_id', 'users', 'cascade']),
  ...fk('push_tokens', ['user_id', 'users', 'cascade'], ['session_id', 'sessions', 'set null']),
  ...fk('consents', ['user_id', 'users', 'cascade']),
  ...fk(
    'documents',
    ['owner_user_id', 'users', 'restrict'],
    ['device_id', 'devices', 'set null'],
    ['repair_id', 'repairs', 'set null'],
    ['payment_id', 'payments', 'set null'],
  ),
  ...fk('diagnosis_sessions', ['user_id', 'users', 'cascade'], ['device_id', 'devices', 'restrict'], ['ticket_id', 'support_tickets', 'set null']),
  ...fk('org_invites', ['org_id', 'organizations', 'cascade'], ['invited_by_user_id', 'users', 'restrict'], ['accepted_by_user_id', 'users', 'set null']),
  ...fk(
    'approval_requests',
    ['org_id', 'organizations', 'cascade'],
    ['repair_id', 'repairs', 'cascade'],
    ['quote_id', 'quotes', 'cascade'],
    ['requested_by_user_id', 'users', 'restrict'],
    ['decided_by_user_id', 'users', 'set null'],
  ),
  ...fk('agent_consents', ['contact_id', 'agent_contacts', 'cascade']),
  ...fk('agent_conversations', ['contact_id', 'agent_contacts', 'restrict']),
  ...fk('agent_messages', ['conversation_id', 'agent_conversations', 'cascade']),
  ...fk('agent_outbox', ['conversation_id', 'agent_conversations', 'cascade']),
  ...fk('agent_media', ['conversation_id', 'agent_conversations', 'cascade']),
  ...fk('agent_tool_calls', ['conversation_id', 'agent_conversations', 'cascade']),
  ...fk('agent_bookings', ['conversation_id', 'agent_conversations', 'restrict'], ['contact_id', 'agent_contacts', 'restrict']),
];

/** Indici di ricerca (quelli unici sono in `SCHEMA`). */
export const INDEXES: [TableName, string[]][] = [
  ['sessions', ['user_id']],
  ['otp_challenges', ['destination_hash', 'created_at']],
  ['memberships', ['user_id']],
  ['devices', ['owner_user_id']],
  ['devices', ['org_id']],
  ['devices', ['assigned_user_id']],
  ['battery_readings', ['device_id', 'measured_at']],
  ['bookings', ['customer_user_id']],
  ['bookings', ['device_id']],
  ['bookings', ['status', 'starts_at']],
  ['bookings', ['location_id', 'slot_id']],
  ['repairs', ['customer_user_id']],
  ['repairs', ['device_id']],
  ['repairs', ['status']],
  ['repair_events', ['repair_id', 'occurred_at']],
  ['diagnosis_sessions', ['user_id', 'created_at']],
  ['org_invites', ['org_id']],
  ['approval_requests', ['org_id', 'status']],
  ['approval_requests', ['quote_id']],
  ['quote_lines', ['quote_id']],
  ['payments', ['user_id']],
  ['payments', ['reference_id']],
  ['subscriptions', ['owner_user_id']],
  ['subscriptions', ['status']],
  ['subscription_devices', ['subscription_id']],
  ['subscription_devices', ['device_id']],
  ['benefit_usages', ['subscription_id']],
  ['support_tickets', ['user_id']],
  ['ticket_messages', ['ticket_id', 'created_at']],
  ['notifications', ['user_id', 'created_at']],
  ['notifications', ['push_status', 'created_at']],
  ['push_tokens', ['user_id']],
  ['consents', ['user_id', 'kind', 'created_at']],
  ['documents', ['owner_user_id']],
  ['documents', ['repair_id']],
  ['audit_log', ['at']],
  ['audit_log', ['entity', 'entity_id']],
  ['outbox', ['status', 'created_at']],
  ['agent_consents', ['contact_id', 'kind', 'created_at']],
  ['agent_conversations', ['contact_id', 'status']],
  ['agent_conversations', ['status', 'updated_at']],
  ['agent_messages', ['conversation_id', 'created_at']],
  ['agent_inbound_events', ['status', 'next_attempt_at']],
  ['agent_outbox', ['status', 'next_attempt_at']],
  ['agent_outbox', ['conversation_id']],
  ['agent_media', ['expires_at']],
  ['agent_tool_calls', ['conversation_id', 'created_at']],
  ['agent_bookings', ['status', 'starts_at']],
];
