import {
  BILLING_INTERVALS,
  BOOKING_STATUSES,
  CONSENT_KINDS,
  DEVICE_CATEGORIES,
  DOCUMENT_KINDS,
  IDENTITY_PROVIDERS,
  MEMBERSHIP_ROLES,
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_CATEGORIES_PHASE_1,
  NOTIFICATION_TYPES_PHASE_1,
  NOTIFICATION_TYPES,
  ORG_KINDS,
  OTP_CHANNELS,
  OTP_PURPOSES,
  PART_TIERS,
  PAYMENT_PURPOSES,
  PAYMENT_STATUSES,
  PLATFORMS,
  PROBLEM_CATEGORIES,
  QUOTE_LINE_KINDS,
  QUOTE_STATUSES,
  REPAIR_STATUSES,
  SERVICE_MODES,
  SUBSCRIPTION_STATUSES,
  TICKET_CATEGORIES,
  TICKET_STATUSES,
  DIAGNOSIS_STATUSES,
  APPROVAL_STATUSES,
  INVITABLE_ROLES,
  type DiagnosisAnswer,
  type Likelihood,
  type ServiceMode,
} from '@bottega/shared';

/**
 * Definizione unica delle tabelle usate dall'API (Fase 1 e Fase 2).
 * - L'adapter in memoria la usa per i vincoli di unicità.
 * - Gli adapter Supabase e PocketBase la usano per normalizzare date e null.
 * - `scripts/generate-pocketbase-schema.ts` ne ricava le collection PocketBase.
 * - Un test verifica che la migrazione SQL contenga le stesse colonne.
 */

export const AGENT_CHANNELS = ['whatsapp', 'web'] as const;
export type AgentChannel = (typeof AGENT_CHANNELS)[number];
/** Consensi separati: servizio, marketing, media per la diagnosi. */
export const AGENT_CONSENT_KINDS = ['service', 'marketing', 'media_diagnosis'] as const;
export type AgentConsentKind = (typeof AGENT_CONSENT_KINDS)[number];
/** bot = risponde l'agente; paused = agente fermo; human = presa in carico da una persona. */
export const AGENT_CONVERSATION_STATUSES = ['bot', 'paused', 'human', 'closed'] as const;
export type AgentConversationStatus = (typeof AGENT_CONVERSATION_STATUSES)[number];

/** Stato di lavoro della conversazione (nessun dato sensibile). */
export interface AgentState {
  device?: { category: 'iphone' | 'ipad' | 'mac'; model: string } | null;
  problem?: string | null;
  /** Prezzi (centesimi) e durate (minuti) usciti dagli strumenti: gli unici citabili. */
  knownPricesCents?: number[];
  knownMinutes?: number[];
  pendingBooking?: { slotId: string; startsAt: string; deviceModel: string; problem: string; sku: string | null; name: string } | null;
  discountAsks?: number;
  consentAskedAt?: string | null;
  mediaConsentAskedAt?: string | null;
  rateNoticeAt?: string | null;
  ticket?: { kind: string; summary: string; at: string } | null;
}

export type ColType = 'uuid' | 'text' | 'int' | 'bool' | 'timestamp' | 'date' | 'json';

export interface Col<T, N extends boolean> {
  type: ColType;
  nullable: N;
  /** Valori ammessi (CHECK in Postgres, select in PocketBase, verificati in memoria). */
  values?: readonly string[];
  /** Valori della migrazione 0001, se poi la lista è cresciuta: la 0002 aggiorna il CHECK. */
  initialValues?: readonly string[];
  /** Solo per l'inferenza dei tipi. */
  _t?: T;
}

const c = {
  uuid: (): Col<string, false> => ({ type: 'uuid', nullable: false }),
  text: (): Col<string, false> => ({ type: 'text', nullable: false }),
  oneOf: <const V extends readonly string[]>(values: V): Col<V[number], false> => ({ type: 'text', nullable: false, values }),
  /** Come `oneOf`, per liste allargate dopo la Fase 1. */
  grownOneOf: <const V extends readonly string[]>(values: V, initialValues: readonly string[]): Col<V[number], false> => ({
    type: 'text',
    nullable: false,
    values,
    initialValues,
  }),
  int: (): Col<number, false> => ({ type: 'int', nullable: false }),
  bool: (): Col<boolean, false> => ({ type: 'bool', nullable: false }),
  timestamp: (): Col<string, false> => ({ type: 'timestamp', nullable: false }),
  date: (): Col<string, false> => ({ type: 'date', nullable: false }),
  json: <T>(): Col<T, false> => ({ type: 'json', nullable: false }),
};

function n<T>(col: Col<T, false>): Col<T, true> {
  return { ...col, nullable: true } as Col<T, true>;
}

export interface TableDef<C extends Record<string, Col<unknown, boolean>>> {
  columns: C;
  unique: string[][];
}

function table<C extends Record<string, Col<unknown, boolean>>>(columns: C, unique: (keyof C & string)[][] = []): TableDef<C> {
  return { columns, unique };
}

export interface RepairPhoto {
  id: string;
  url: string;
  caption: string | null;
  stage: 'before' | 'after';
}

export interface PlanBenefit {
  code: string;
  label: string;
  detail: string;
  perYear: number | null;
  capCents: number | null;
}

/** Domanda del test guidato salvata con la diagnosi (testo fisso lato server). */
export interface DiagnosisQuestion {
  id: string;
  text: string;
  how: string | null;
  answer: DiagnosisAnswer | null;
}

/** Risultato validato del modello: nessun prezzo, solo testo e confidenza. */
export interface DiagnosisResult {
  summary: string;
  causes: { title: string; explanation: string; likelihood: Likelihood }[];
  tips: string[];
  safetyWarning: string | null;
  needsShopCheck: boolean;
}

export const SCHEMA = {
  users: table(
    {
      id: c.uuid(),
      email: n(c.text()),
      phone: n(c.text()),
      phone_verified_at: n(c.timestamp()),
      email_verified_at: n(c.timestamp()),
      password_hash: n(c.text()),
      full_name: c.text(),
      senior_mode: c.bool(),
      terms_version: n(c.text()),
      created_at: c.timestamp(),
      updated_at: c.timestamp(),
      deleted_at: n(c.timestamp()),
    },
    [['email']],
  ),
  auth_identities: table(
    {
      id: c.uuid(),
      user_id: c.uuid(),
      provider: c.oneOf(IDENTITY_PROVIDERS),
      subject: c.text(),
      email: n(c.text()),
      created_at: c.timestamp(),
    },
    [['provider', 'subject']],
  ),
  sessions: table({
    id: c.uuid(),
    user_id: c.uuid(),
    refresh_hash: c.text(),
    prev_refresh_hash: n(c.text()),
    rotated_at: n(c.timestamp()),
    device_name: c.text(),
    platform: c.oneOf(PLATFORMS),
    created_at: c.timestamp(),
    last_used_at: c.timestamp(),
    expires_at: c.timestamp(),
    revoked_at: n(c.timestamp()),
    revoked_reason: n(c.text()),
  }),
  otp_challenges: table({
    id: c.uuid(),
    channel: c.oneOf(OTP_CHANNELS),
    purpose: c.oneOf(OTP_PURPOSES),
    destination_hash: c.text(),
    destination_enc: c.text(),
    user_id: n(c.uuid()),
    code_hash: c.text(),
    attempts: c.int(),
    expires_at: c.timestamp(),
    consumed_at: n(c.timestamp()),
    created_at: c.timestamp(),
  }),
  organizations: table({
    id: c.uuid(),
    kind: c.oneOf(ORG_KINDS),
    name: c.text(),
    owner_user_id: c.uuid(),
    monthly_budget_cents: n(c.int()),
    created_at: c.timestamp(),
  }),
  memberships: table(
    {
      id: c.uuid(),
      org_id: c.uuid(),
      user_id: c.uuid(),
      role: c.oneOf(MEMBERSHIP_ROLES),
      status: c.oneOf(['invited', 'active', 'removed'] as const),
      can_approve_quotes: c.bool(),
      spending_limit_cents: n(c.int()),
      created_at: c.timestamp(),
    },
    [['org_id', 'user_id']],
  ),
  devices: table({
    id: c.uuid(),
    owner_user_id: c.uuid(),
    org_id: n(c.uuid()),
    assigned_user_id: n(c.uuid()),
    category: c.oneOf(DEVICE_CATEGORIES),
    model: c.text(),
    capacity_gb: n(c.int()),
    color: n(c.text()),
    nickname: n(c.text()),
    serial_enc: n(c.text()),
    serial_last4: n(c.text()),
    imei_enc: n(c.text()),
    imei_last4: n(c.text()),
    purchase_date: n(c.date()),
    apple_warranty_until: n(c.date()),
    shop_warranty_until: n(c.date()),
    is_primary: c.bool(),
    created_at: c.timestamp(),
    archived_at: n(c.timestamp()),
  }),
  battery_readings: table({
    id: c.uuid(),
    device_id: c.uuid(),
    health_pct: c.int(),
    cycle_count: n(c.int()),
    source: c.oneOf(['shop', 'customer'] as const),
    measured_at: c.timestamp(),
  }),
  locations: table({
    id: c.uuid(),
    name: c.text(),
    address: c.text(),
    phone: c.text(),
    opening_hours: c.json<string[]>(),
    service_modes: c.json<ServiceMode[]>(),
    active: c.bool(),
  }),
  price_list_items: table(
    {
      id: c.uuid(),
      sku: c.text(),
      device_category: c.oneOf(DEVICE_CATEGORIES),
      model_match: c.text(),
      problem_category: c.oneOf(PROBLEM_CATEGORIES),
      repair_type: c.text(),
      part_tier: n(c.oneOf(PART_TIERS)),
      price_cents: c.int(),
      duration_minutes: c.int(),
      warranty_months: c.int(),
      is_downgrade: c.bool(),
      active: c.bool(),
      list_version: c.text(),
      updated_at: c.timestamp(),
    },
    [['sku']],
  ),
  bookings: table({
    id: c.uuid(),
    customer_user_id: c.uuid(),
    device_id: c.uuid(),
    location_id: c.uuid(),
    service_mode: c.oneOf(SERVICE_MODES),
    slot_id: c.text(),
    starts_at: c.timestamp(),
    ends_at: c.timestamp(),
    problem_category: c.oneOf(PROBLEM_CATEGORIES),
    problem_description: c.text(),
    est_min_cents: n(c.int()),
    est_max_cents: n(c.int()),
    status: c.oneOf(BOOKING_STATUSES),
    gestionale_ref: n(c.text()),
    reminder_sent_at: n(c.timestamp()),
    created_at: c.timestamp(),
    updated_at: c.timestamp(),
    cancelled_at: n(c.timestamp()),
  }),
  repairs: table(
    {
      id: c.uuid(),
      code: c.text(),
      gestionale_ref: c.text(),
      customer_user_id: c.uuid(),
      org_id: n(c.uuid()),
      device_id: c.uuid(),
      booking_id: n(c.uuid()),
      status: c.oneOf(REPAIR_STATUSES),
      status_changed_at: c.timestamp(),
      problem_summary: c.text(),
      technician_name: n(c.text()),
      intake_at: c.timestamp(),
      estimated_ready_at: n(c.timestamp()),
      ready_at: n(c.timestamp()),
      completed_at: n(c.timestamp()),
      pickup_code_hash: n(c.text()),
      pickup_code_enc: n(c.text()),
      pickup_delegate_name: n(c.text()),
      pickup_reminder_sent_at: n(c.timestamp()),
      version: c.int(),
      created_at: c.timestamp(),
      updated_at: c.timestamp(),
    },
    [['gestionale_ref']],
  ),
  repair_events: table(
    {
      id: c.uuid(),
      repair_id: c.uuid(),
      status: c.oneOf(REPAIR_STATUSES),
      occurred_at: c.timestamp(),
      public_note: n(c.text()),
      technician_name: n(c.text()),
      photos: c.json<RepairPhoto[]>(),
      external_event_id: n(c.text()),
      source: c.oneOf(['gestionale', 'app', 'system'] as const),
      created_at: c.timestamp(),
    },
    [['external_event_id']],
  ),
  quotes: table(
    {
      id: c.uuid(),
      repair_id: c.uuid(),
      version: c.int(),
      status: c.oneOf(QUOTE_STATUSES),
      total_cents: c.int(),
      valid_until: c.timestamp(),
      notes: n(c.text()),
      decided_at: n(c.timestamp()),
      decided_by_user_id: n(c.uuid()),
      rejection_reason: n(c.text()),
      created_at: c.timestamp(),
    },
    [['repair_id', 'version']],
  ),
  quote_lines: table({
    id: c.uuid(),
    quote_id: c.uuid(),
    position: c.int(),
    kind: c.oneOf(QUOTE_LINE_KINDS),
    description: c.text(),
    part_tier: n(c.oneOf(PART_TIERS)),
    qty: c.int(),
    unit_price_cents: c.int(),
    is_downgrade: c.bool(),
    warranty_months: n(c.int()),
  }),
  payments: table(
    {
      id: c.uuid(),
      user_id: c.uuid(),
      purpose: c.oneOf(PAYMENT_PURPOSES),
      reference_id: c.uuid(),
      amount_cents: c.int(),
      currency: c.oneOf(['EUR'] as const),
      status: c.oneOf(PAYMENT_STATUSES),
      provider: c.oneOf(['demo', 'stripe', 'in_store'] as const),
      provider_ref: n(c.text()),
      idempotency_key: c.text(),
      failure_reason: n(c.text()),
      receipt_document_id: n(c.uuid()),
      created_at: c.timestamp(),
      updated_at: c.timestamp(),
      succeeded_at: n(c.timestamp()),
    },
    [['idempotency_key']],
  ),
  plans: table(
    {
      id: c.uuid(),
      code: c.text(),
      name: c.text(),
      tagline: c.text(),
      monthly_cents: c.int(),
      yearly_cents: c.int(),
      max_devices: c.int(),
      is_addon: c.bool(),
      benefits: c.json<PlanBenefit[]>(),
      legal_note: c.text(),
      active: c.bool(),
      sort_order: c.int(),
    },
    [['code']],
  ),
  subscriptions: table({
    id: c.uuid(),
    plan_id: c.uuid(),
    owner_user_id: c.uuid(),
    org_id: n(c.uuid()),
    interval: c.oneOf(BILLING_INTERVALS),
    status: c.oneOf(SUBSCRIPTION_STATUSES),
    price_cents: c.int(),
    current_period_start: n(c.timestamp()),
    current_period_end: n(c.timestamp()),
    cancel_at_period_end: c.bool(),
    cancelled_at: n(c.timestamp()),
    grace_until: n(c.timestamp()),
    provider_ref: n(c.text()),
    terms_version: c.text(),
    renewal_reminder_for: n(c.text()),
    benefit_reminder_for: n(c.text()),
    created_at: c.timestamp(),
    updated_at: c.timestamp(),
  }),
  subscription_devices: table({
    id: c.uuid(),
    subscription_id: c.uuid(),
    device_id: c.uuid(),
    added_at: c.timestamp(),
    removed_at: n(c.timestamp()),
  }),
  benefit_usages: table({
    id: c.uuid(),
    subscription_id: c.uuid(),
    benefit_code: c.text(),
    repair_id: n(c.uuid()),
    amount_cents: c.int(),
    used_at: c.timestamp(),
  }),
  support_tickets: table({
    id: c.uuid(),
    user_id: c.uuid(),
    subject: c.text(),
    category: c.oneOf(TICKET_CATEGORIES),
    status: c.oneOf(TICKET_STATUSES),
    device_id: n(c.uuid()),
    repair_id: n(c.uuid()),
    rating: n(c.int()),
    rating_comment: n(c.text()),
    unread_for_customer: c.bool(),
    created_at: c.timestamp(),
    updated_at: c.timestamp(),
    closed_at: n(c.timestamp()),
  }),
  ticket_messages: table({
    id: c.uuid(),
    ticket_id: c.uuid(),
    author_kind: c.oneOf(['customer', 'staff', 'system'] as const),
    author_name: c.text(),
    body: c.text(),
    created_at: c.timestamp(),
  }),
  notifications: table({
    id: c.uuid(),
    user_id: c.uuid(),
    type: c.grownOneOf(NOTIFICATION_TYPES, NOTIFICATION_TYPES_PHASE_1),
    category: c.grownOneOf(NOTIFICATION_CATEGORIES, NOTIFICATION_CATEGORIES_PHASE_1),
    title: c.text(),
    body: c.text(),
    deep_link: n(c.text()),
    data: c.json<Record<string, string>>(),
    read_at: n(c.timestamp()),
    push_status: c.oneOf(['pending', 'sent', 'delivered', 'failed', 'skipped'] as const),
    push_ticket_ids: c.json<string[]>(),
    push_error: n(c.text()),
    fallback: c.bool(),
    fallback_status: c.oneOf(['none', 'queued', 'sent'] as const),
    created_at: c.timestamp(),
  }),
  push_tokens: table(
    {
      id: c.uuid(),
      user_id: c.uuid(),
      session_id: n(c.uuid()),
      token: c.text(),
      platform: c.oneOf(PLATFORMS),
      created_at: c.timestamp(),
      last_seen_at: c.timestamp(),
      revoked_at: n(c.timestamp()),
    },
    [['token']],
  ),
  consents: table({
    id: c.uuid(),
    user_id: c.uuid(),
    kind: c.oneOf(CONSENT_KINDS),
    granted: c.bool(),
    policy_version: c.text(),
    source: c.oneOf(['signup', 'app'] as const),
    created_at: c.timestamp(),
  }),
  documents: table(
    {
      id: c.uuid(),
      owner_user_id: c.uuid(),
      device_id: n(c.uuid()),
      repair_id: n(c.uuid()),
      payment_id: n(c.uuid()),
      kind: c.oneOf(DOCUMENT_KINDS),
      title: c.text(),
      file_key: c.text(),
      mime: c.text(),
      size_bytes: c.int(),
      issued_at: c.timestamp(),
      gestionale_ref: n(c.text()),
      fiscal: c.bool(),
      created_at: c.timestamp(),
    },
    [['gestionale_ref']],
  ),
  audit_log: table({
    id: c.uuid(),
    actor_kind: c.oneOf(['user', 'gestionale', 'system'] as const),
    actor_id: n(c.text()),
    action: c.text(),
    entity: n(c.text()),
    entity_id: n(c.text()),
    meta: c.json<Record<string, unknown>>(),
    at: c.timestamp(),
  }),
  outbox: table({
    id: c.uuid(),
    topic: c.oneOf(['fallback_message', 'booking_sync', 'quote_decision', 'payment_sync', 'ticket_message'] as const),
    payload: c.json<Record<string, unknown>>(),
    status: c.oneOf(['pending', 'sent', 'failed'] as const),
    attempts: c.int(),
    last_error: n(c.text()),
    created_at: c.timestamp(),
    processed_at: n(c.timestamp()),
  }),
  idempotency_keys: table(
    {
      id: c.uuid(),
      scope: c.text(),
      key: c.text(),
      response: c.json<{ status: number; body: unknown }>(),
      created_at: c.timestamp(),
    },
    [['scope', 'key']],
  ),
  /* ---------------- Fase 2 (migrazione 0002) ---------------- */
  diagnosis_sessions: table({
    id: c.uuid(),
    user_id: c.uuid(),
    device_id: c.uuid(),
    description: c.text(),
    problem_category: n(c.oneOf(PROBLEM_CATEGORIES)),
    status: c.oneOf(DIAGNOSIS_STATUSES),
    complexity: n(c.oneOf(['simple', 'complex'] as const)),
    questions: c.json<DiagnosisQuestion[]>(),
    result: n(c.json<DiagnosisResult>()),
    confidence_pct: n(c.int()),
    engine: c.text(),
    ticket_id: n(c.uuid()),
    created_at: c.timestamp(),
    updated_at: c.timestamp(),
  }),
  org_invites: table(
    {
      id: c.uuid(),
      org_id: c.uuid(),
      invited_by_user_id: c.uuid(),
      label: c.text(),
      role: c.oneOf(INVITABLE_ROLES),
      can_approve_quotes: c.bool(),
      spending_limit_cents: n(c.int()),
      code_hash: c.text(),
      expires_at: c.timestamp(),
      accepted_by_user_id: n(c.uuid()),
      accepted_at: n(c.timestamp()),
      revoked_at: n(c.timestamp()),
      created_at: c.timestamp(),
    },
    [['code_hash']],
  ),
  approval_requests: table({
    id: c.uuid(),
    org_id: c.uuid(),
    repair_id: c.uuid(),
    quote_id: c.uuid(),
    quote_version: c.int(),
    requested_by_user_id: c.uuid(),
    amount_cents: c.int(),
    reason: c.oneOf(['role', 'member_limit', 'budget'] as const),
    status: c.oneOf(APPROVAL_STATUSES),
    decided_by_user_id: n(c.uuid()),
    decided_at: n(c.timestamp()),
    note: n(c.text()),
    created_at: c.timestamp(),
  }),
  /* ---------------- Agente clienti WhatsApp + chat sito (migrazione 0003) ---------------- */
  agent_contacts: table(
    {
      id: c.uuid(),
      channel: c.oneOf(AGENT_CHANNELS),
      /** HMAC del telefono (WhatsApp) o del token di sessione (chat sito): mai il dato in chiaro. */
      external_hash: c.text(),
      phone_enc: n(c.text()),
      display_name: n(c.text()),
      demo: c.bool(),
      erased_at: n(c.timestamp()),
      created_at: c.timestamp(),
      updated_at: c.timestamp(),
    },
    [['channel', 'external_hash']],
  ),
  agent_consents: table({
    id: c.uuid(),
    contact_id: c.uuid(),
    kind: c.oneOf(AGENT_CONSENT_KINDS),
    granted: c.bool(),
    text_version: c.text(),
    source: c.oneOf(['whatsapp', 'web', 'console'] as const),
    created_at: c.timestamp(),
  }),
  agent_conversations: table({
    id: c.uuid(),
    contact_id: c.uuid(),
    channel: c.oneOf(AGENT_CHANNELS),
    status: c.oneOf(AGENT_CONVERSATION_STATUSES),
    assigned_to: n(c.text()),
    handoff_reason: n(c.text()),
    last_inbound_at: n(c.timestamp()),
    code_attempts: c.int(),
    code_attempts_day: n(c.text()),
    state: c.json<AgentState>(),
    demo: c.bool(),
    version: c.int(),
    created_at: c.timestamp(),
    updated_at: c.timestamp(),
  }),
  agent_messages: table({
    id: c.uuid(),
    conversation_id: c.uuid(),
    direction: c.oneOf(['in', 'out', 'internal'] as const),
    author: c.oneOf(['customer', 'agent', 'staff', 'system'] as const),
    kind: c.oneOf(['text', 'interactive', 'template', 'media', 'note'] as const),
    /** Testo già ripulito da carte, IMEI, seriali, codici e password. */
    text: c.text(),
    flags: c.json<string[]>(),
    model: n(c.text()),
    input_tokens: n(c.int()),
    output_tokens: n(c.int()),
    cost_micros: n(c.int()),
    latency_ms: n(c.int()),
    created_at: c.timestamp(),
  }),
  agent_inbound_events: table(
    {
      id: c.uuid(),
      source: c.oneOf(AGENT_CHANNELS),
      idempotency_key: c.text(),
      payload_enc: c.text(),
      status: c.oneOf(['new', 'processing', 'done', 'failed'] as const),
      attempts: c.int(),
      next_attempt_at: c.timestamp(),
      last_error: n(c.text()),
      created_at: c.timestamp(),
      updated_at: c.timestamp(),
    },
    [['idempotency_key']],
  ),
  agent_outbox: table({
    id: c.uuid(),
    conversation_id: c.uuid(),
    kind: c.oneOf(['text', 'interactive', 'template'] as const),
    /** Testo da inviare, cifrato (può contenere il codice di prenotazione per il cliente). */
    body_enc: c.text(),
    buttons: c.json<{ id: string; title: string }[]>(),
    template_name: n(c.text()),
    template_params: c.json<string[]>(),
    status: c.oneOf(['draft', 'pending', 'sent', 'simulated', 'blocked', 'failed', 'discarded'] as const),
    block_reason: n(c.text()),
    attempts: c.int(),
    next_attempt_at: c.timestamp(),
    provider_message_id: n(c.text()),
    delivery: n(c.text()),
    approved_by: n(c.text()),
    created_at: c.timestamp(),
    updated_at: c.timestamp(),
  }),
  agent_media: table({
    id: c.uuid(),
    conversation_id: c.uuid(),
    file_key: c.text(),
    mime: c.text(),
    size_bytes: c.int(),
    expires_at: c.timestamp(),
    deleted_at: n(c.timestamp()),
    created_at: c.timestamp(),
  }),
  agent_tool_calls: table({
    id: c.uuid(),
    conversation_id: c.uuid(),
    tool: c.text(),
    input: c.json<Record<string, unknown>>(),
    outcome: c.oneOf(['ok', 'denied', 'error'] as const),
    summary: c.text(),
    duration_ms: c.int(),
    created_at: c.timestamp(),
  }),
  agent_bookings: table({
    id: c.uuid(),
    conversation_id: c.uuid(),
    contact_id: c.uuid(),
    code_hash: c.text(),
    gestionale_ref: c.text(),
    slot_id: c.text(),
    starts_at: c.timestamp(),
    ends_at: c.timestamp(),
    device_model: c.text(),
    problem: c.oneOf(PROBLEM_CATEGORIES),
    sku: n(c.text()),
    part_reserved: c.bool(),
    status: c.oneOf(['confirmed', 'cancelled'] as const),
    cancel_reason: n(c.text()),
    reminder_sent_at: n(c.timestamp()),
    demo: c.bool(),
    created_at: c.timestamp(),
    updated_at: c.timestamp(),
  }),
};

/** Tabelle introdotte dalla Fase 2: finiscono in `0002_fase2.sql`, non nella migrazione iniziale. */
export const PHASE_2_TABLES: readonly string[] = ['diagnosis_sessions', 'org_invites', 'approval_requests'];

/** Tabelle dell'agente clienti: finiscono in `0003_agente.sql`. */
export const AGENT_TABLES: readonly string[] = [
  'agent_contacts',
  'agent_consents',
  'agent_conversations',
  'agent_messages',
  'agent_inbound_events',
  'agent_outbox',
  'agent_media',
  'agent_tool_calls',
  'agent_bookings',
];

type ColValue<C> = C extends Col<infer T, infer N> ? (N extends true ? T | null : T) : never;
type RowOf<D> = D extends TableDef<infer C> ? { [K in keyof C]: ColValue<C[K]> } : never;

export type TableName = keyof typeof SCHEMA;
export type Rows = { [K in TableName]: RowOf<(typeof SCHEMA)[K]> };
export type Row<K extends TableName> = Rows[K];

export type UserRow = Row<'users'>;
export type SessionRow = Row<'sessions'>;
export type OtpChallengeRow = Row<'otp_challenges'>;
export type OrganizationRow = Row<'organizations'>;
export type MembershipRow = Row<'memberships'>;
export type DeviceRow = Row<'devices'>;
export type BatteryReadingRow = Row<'battery_readings'>;
export type LocationRow = Row<'locations'>;
export type PriceListItemRow = Row<'price_list_items'>;
export type BookingRow = Row<'bookings'>;
export type RepairRow = Row<'repairs'>;
export type RepairEventRow = Row<'repair_events'>;
export type QuoteRow = Row<'quotes'>;
export type QuoteLineRow = Row<'quote_lines'>;
export type PaymentRow = Row<'payments'>;
export type PlanRow = Row<'plans'>;
export type SubscriptionRow = Row<'subscriptions'>;
export type SubscriptionDeviceRow = Row<'subscription_devices'>;
export type BenefitUsageRow = Row<'benefit_usages'>;
export type TicketRow = Row<'support_tickets'>;
export type TicketMessageRow = Row<'ticket_messages'>;
export type NotificationRow = Row<'notifications'>;
export type PushTokenRow = Row<'push_tokens'>;
export type ConsentRow = Row<'consents'>;
export type DocumentRow = Row<'documents'>;
export type AuditRow = Row<'audit_log'>;
export type OutboxRow = Row<'outbox'>;
export type DiagnosisRow = Row<'diagnosis_sessions'>;
export type OrgInviteRow = Row<'org_invites'>;
export type ApprovalRow = Row<'approval_requests'>;

export type AgentContactRow = Row<'agent_contacts'>;
export type AgentConversationRow = Row<'agent_conversations'>;
export type AgentMessageRow = Row<'agent_messages'>;
export type AgentInboundRow = Row<'agent_inbound_events'>;
export type AgentOutboxRow = Row<'agent_outbox'>;
export type AgentBookingRow = Row<'agent_bookings'>;

export const TABLE_NAMES = Object.keys(SCHEMA) as TableName[];
