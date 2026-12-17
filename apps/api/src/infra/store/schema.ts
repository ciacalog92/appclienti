import type {
  BillingInterval,
  BookingStatus,
  ConsentKind,
  DeviceCategory,
  DocumentKind,
  IdentityProvider,
  MembershipRole,
  NotificationCategory,
  NotificationType,
  OrgKind,
  OtpChannel,
  OtpPurpose,
  PartTier,
  PaymentPurpose,
  PaymentStatus,
  Platform,
  ProblemCategory,
  QuoteLineKind,
  QuoteStatus,
  RepairStatus,
  ServiceMode,
  SubscriptionStatus,
  TicketCategory,
  TicketStatus,
} from '@bottega/shared';

/**
 * Definizione unica delle tabelle usate dall'API (Fase 1).
 * - L'adapter in memoria la usa per i vincoli di unicità.
 * - Gli adapter Supabase e PocketBase la usano per normalizzare date e null.
 * - `scripts/generate-pocketbase-schema.ts` ne ricava le collection PocketBase.
 * - Un test verifica che la migrazione SQL contenga le stesse colonne.
 */

export type ColType = 'uuid' | 'text' | 'int' | 'bool' | 'timestamp' | 'date' | 'json';

export interface Col<T, N extends boolean> {
  type: ColType;
  nullable: N;
  /** Solo per l'inferenza dei tipi. */
  _t?: T;
}

const c = {
  uuid: (): Col<string, false> => ({ type: 'uuid', nullable: false }),
  text: <T extends string = string>(): Col<T, false> => ({ type: 'text', nullable: false }),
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
      provider: c.text<IdentityProvider>(),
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
    platform: c.text<Platform>(),
    created_at: c.timestamp(),
    last_used_at: c.timestamp(),
    expires_at: c.timestamp(),
    revoked_at: n(c.timestamp()),
    revoked_reason: n(c.text()),
  }),
  otp_challenges: table({
    id: c.uuid(),
    channel: c.text<OtpChannel>(),
    purpose: c.text<OtpPurpose>(),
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
    kind: c.text<OrgKind>(),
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
      role: c.text<MembershipRole>(),
      status: c.text<'invited' | 'active' | 'removed'>(),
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
    category: c.text<DeviceCategory>(),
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
    source: c.text<'shop' | 'customer'>(),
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
      device_category: c.text<DeviceCategory>(),
      model_match: c.text(),
      problem_category: c.text<ProblemCategory>(),
      repair_type: c.text(),
      part_tier: n(c.text<PartTier>()),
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
    service_mode: c.text<ServiceMode>(),
    slot_id: c.text(),
    starts_at: c.timestamp(),
    ends_at: c.timestamp(),
    problem_category: c.text<ProblemCategory>(),
    problem_description: c.text(),
    est_min_cents: n(c.int()),
    est_max_cents: n(c.int()),
    status: c.text<BookingStatus>(),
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
      status: c.text<RepairStatus>(),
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
      status: c.text<RepairStatus>(),
      occurred_at: c.timestamp(),
      public_note: n(c.text()),
      technician_name: n(c.text()),
      photos: c.json<RepairPhoto[]>(),
      external_event_id: n(c.text()),
      source: c.text<'gestionale' | 'app' | 'system'>(),
      created_at: c.timestamp(),
    },
    [['external_event_id']],
  ),
  quotes: table(
    {
      id: c.uuid(),
      repair_id: c.uuid(),
      version: c.int(),
      status: c.text<QuoteStatus>(),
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
    kind: c.text<QuoteLineKind>(),
    description: c.text(),
    part_tier: n(c.text<PartTier>()),
    qty: c.int(),
    unit_price_cents: c.int(),
    is_downgrade: c.bool(),
    warranty_months: n(c.int()),
  }),
  payments: table(
    {
      id: c.uuid(),
      user_id: c.uuid(),
      purpose: c.text<PaymentPurpose>(),
      reference_id: c.uuid(),
      amount_cents: c.int(),
      currency: c.text<'EUR'>(),
      status: c.text<PaymentStatus>(),
      provider: c.text<'demo' | 'stripe' | 'in_store'>(),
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
    interval: c.text<BillingInterval>(),
    status: c.text<SubscriptionStatus>(),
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
    category: c.text<TicketCategory>(),
    status: c.text<TicketStatus>(),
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
    author_kind: c.text<'customer' | 'staff' | 'system'>(),
    author_name: c.text(),
    body: c.text(),
    created_at: c.timestamp(),
  }),
  notifications: table({
    id: c.uuid(),
    user_id: c.uuid(),
    type: c.text<NotificationType>(),
    category: c.text<NotificationCategory>(),
    title: c.text(),
    body: c.text(),
    deep_link: n(c.text()),
    data: c.json<Record<string, string>>(),
    read_at: n(c.timestamp()),
    push_status: c.text<'pending' | 'sent' | 'delivered' | 'failed' | 'skipped'>(),
    push_ticket_ids: c.json<string[]>(),
    push_error: n(c.text()),
    fallback: c.bool(),
    fallback_status: c.text<'none' | 'queued' | 'sent'>(),
    created_at: c.timestamp(),
  }),
  push_tokens: table(
    {
      id: c.uuid(),
      user_id: c.uuid(),
      session_id: n(c.uuid()),
      token: c.text(),
      platform: c.text<Platform>(),
      created_at: c.timestamp(),
      last_seen_at: c.timestamp(),
      revoked_at: n(c.timestamp()),
    },
    [['token']],
  ),
  consents: table({
    id: c.uuid(),
    user_id: c.uuid(),
    kind: c.text<ConsentKind>(),
    granted: c.bool(),
    policy_version: c.text(),
    source: c.text<'signup' | 'app'>(),
    created_at: c.timestamp(),
  }),
  documents: table(
    {
      id: c.uuid(),
      owner_user_id: c.uuid(),
      device_id: n(c.uuid()),
      repair_id: n(c.uuid()),
      payment_id: n(c.uuid()),
      kind: c.text<DocumentKind>(),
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
    actor_kind: c.text<'user' | 'gestionale' | 'system'>(),
    actor_id: n(c.text()),
    action: c.text(),
    entity: n(c.text()),
    entity_id: n(c.text()),
    meta: c.json<Record<string, unknown>>(),
    at: c.timestamp(),
  }),
  outbox: table({
    id: c.uuid(),
    topic: c.text<'fallback_message' | 'booking_sync' | 'quote_decision' | 'payment_sync' | 'ticket_message'>(),
    payload: c.json<Record<string, unknown>>(),
    status: c.text<'pending' | 'sent' | 'failed'>(),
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
};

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

export const TABLE_NAMES = Object.keys(SCHEMA) as TableName[];
