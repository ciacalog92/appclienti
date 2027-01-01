-- Bottega Tech · App clienti · schema Fase 1 (Supabase / Postgres)
-- GENERATO da apps/api/scripts/generate-schemas.ts: non modificare a mano.
-- Fonte: apps/api/src/infra/store/schema.ts e relations.ts.
--
-- Accesso: solo l’API del negozio, con la chiave service_role. RLS attivo e
-- nessuna policy: l’app e la chiave anon non possono leggere né scrivere.

begin;

create table public.users (
  id uuid primary key,
  email text,
  phone text,
  phone_verified_at timestamptz,
  email_verified_at timestamptz,
  password_hash text,
  full_name text not null,
  senior_mode boolean not null,
  terms_version text,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  constraint users_email_key unique (email)
);
comment on table public.users is 'Clienti. La cancellazione account anonimizza la riga (deleted_at) per conservare i documenti fiscali.';

create table public.auth_identities (
  id uuid primary key,
  user_id uuid not null,
  provider text not null check (provider in ('apple', 'google')),
  subject text not null,
  email text,
  created_at timestamptz not null,
  constraint auth_identities_provider_subject_key unique (provider, subject)
);

create table public.sessions (
  id uuid primary key,
  user_id uuid not null,
  refresh_hash text not null,
  prev_refresh_hash text,
  rotated_at timestamptz,
  device_name text not null,
  platform text not null check (platform in ('ios', 'android', 'web')),
  created_at timestamptz not null,
  last_used_at timestamptz not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  revoked_reason text
);
comment on table public.sessions is 'Sessioni: refresh token ruotati, salvati solo come hash SHA-256.';

create table public.otp_challenges (
  id uuid primary key,
  channel text not null check (channel in ('email', 'sms')),
  purpose text not null check (purpose in ('login', 'verify_phone', 'reauth')),
  destination_hash text not null,
  destination_enc text not null,
  user_id uuid,
  code_hash text not null,
  attempts integer not null,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null
);
comment on table public.otp_challenges is 'Codici OTP: solo hash con pepper; destinazione cifrata. Cancellati dopo 24 ore.';

create table public.organizations (
  id uuid primary key,
  kind text not null check (kind in ('family', 'business')),
  name text not null,
  owner_user_id uuid not null,
  monthly_budget_cents integer,
  created_at timestamptz not null
);

create table public.memberships (
  id uuid primary key,
  org_id uuid not null,
  user_id uuid not null,
  role text not null check (role in ('owner', 'admin', 'member', 'employee')),
  status text not null check (status in ('invited', 'active', 'removed')),
  can_approve_quotes boolean not null,
  spending_limit_cents integer,
  created_at timestamptz not null,
  constraint memberships_org_id_user_id_key unique (org_id, user_id)
);

create table public.devices (
  id uuid primary key,
  owner_user_id uuid not null,
  org_id uuid,
  assigned_user_id uuid,
  category text not null check (category in ('iphone', 'ipad', 'mac', 'watch')),
  model text not null,
  capacity_gb integer,
  color text,
  nickname text,
  serial_enc text,
  serial_last4 text,
  imei_enc text,
  imei_last4 text,
  purchase_date date,
  apple_warranty_until date,
  shop_warranty_until date,
  is_primary boolean not null,
  created_at timestamptz not null,
  archived_at timestamptz
);
comment on table public.devices is 'Passaporto del dispositivo. Seriale e IMEI cifrati AES-256-GCM dall’API; in chiaro solo le ultime 4 cifre.';

create table public.battery_readings (
  id uuid primary key,
  device_id uuid not null,
  health_pct integer not null,
  cycle_count integer,
  source text not null check (source in ('shop', 'customer')),
  measured_at timestamptz not null
);

create table public.locations (
  id uuid primary key,
  name text not null,
  address text not null,
  phone text not null,
  opening_hours jsonb not null,
  service_modes jsonb not null,
  active boolean not null
);

create table public.price_list_items (
  id uuid primary key,
  sku text not null,
  device_category text not null check (device_category in ('iphone', 'ipad', 'mac', 'watch')),
  model_match text not null,
  problem_category text not null check (problem_category in ('screen', 'battery', 'charging', 'camera', 'audio', 'buttons', 'water', 'software', 'connectivity', 'other')),
  repair_type text not null,
  part_tier text check (part_tier in ('economy', 'premium', 'original')),
  price_cents integer not null,
  duration_minutes integer not null,
  warranty_months integer not null,
  is_downgrade boolean not null,
  active boolean not null,
  list_version text not null,
  updated_at timestamptz not null,
  constraint price_list_items_sku_key unique (sku)
);

create table public.bookings (
  id uuid primary key,
  customer_user_id uuid not null,
  device_id uuid not null,
  location_id uuid not null,
  service_mode text not null check (service_mode in ('in_store', 'home_pickup', 'courier')),
  slot_id text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  problem_category text not null check (problem_category in ('screen', 'battery', 'charging', 'camera', 'audio', 'buttons', 'water', 'software', 'connectivity', 'other')),
  problem_description text not null,
  est_min_cents integer,
  est_max_cents integer,
  status text not null check (status in ('requested', 'confirmed', 'cancelled', 'completed')),
  gestionale_ref text,
  reminder_sent_at timestamptz,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  cancelled_at timestamptz
);

create table public.repairs (
  id uuid primary key,
  code text not null,
  gestionale_ref text not null,
  customer_user_id uuid not null,
  org_id uuid,
  device_id uuid not null,
  booking_id uuid,
  status text not null check (status in ('received', 'diagnosis', 'awaiting_approval', 'awaiting_part', 'in_repair', 'testing', 'ready', 'delivered', 'cancelled')),
  status_changed_at timestamptz not null,
  problem_summary text not null,
  technician_name text,
  intake_at timestamptz not null,
  estimated_ready_at timestamptz,
  ready_at timestamptz,
  completed_at timestamptz,
  pickup_code_hash text,
  pickup_code_enc text,
  pickup_delegate_name text,
  pickup_reminder_sent_at timestamptz,
  version integer not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  constraint repairs_gestionale_ref_key unique (gestionale_ref)
);
comment on table public.repairs is 'Stato autorevole dal gestionale; version per la concorrenza ottimistica.';

create table public.repair_events (
  id uuid primary key,
  repair_id uuid not null,
  status text not null check (status in ('received', 'diagnosis', 'awaiting_approval', 'awaiting_part', 'in_repair', 'testing', 'ready', 'delivered', 'cancelled')),
  occurred_at timestamptz not null,
  public_note text,
  technician_name text,
  photos jsonb not null,
  external_event_id text,
  source text not null check (source in ('gestionale', 'app', 'system')),
  created_at timestamptz not null,
  constraint repair_events_external_event_id_key unique (external_event_id)
);

create table public.quotes (
  id uuid primary key,
  repair_id uuid not null,
  version integer not null,
  status text not null check (status in ('pending', 'approved', 'rejected', 'expired', 'superseded')),
  total_cents integer not null,
  valid_until timestamptz not null,
  notes text,
  decided_at timestamptz,
  decided_by_user_id uuid,
  rejection_reason text,
  created_at timestamptz not null,
  constraint quotes_repair_id_version_key unique (repair_id, version)
);

create table public.quote_lines (
  id uuid primary key,
  quote_id uuid not null,
  position integer not null,
  kind text not null check (kind in ('part', 'labor', 'discount')),
  description text not null,
  part_tier text check (part_tier in ('economy', 'premium', 'original')),
  qty integer not null,
  unit_price_cents integer not null,
  is_downgrade boolean not null,
  warranty_months integer
);

create table public.payments (
  id uuid primary key,
  user_id uuid not null,
  purpose text not null check (purpose in ('repair', 'deposit', 'subscription')),
  reference_id uuid not null,
  amount_cents integer not null,
  currency text not null check (currency in ('EUR')),
  status text not null check (status in ('requires_confirmation', 'processing', 'succeeded', 'failed', 'refunded', 'cancelled')),
  provider text not null check (provider in ('demo', 'stripe', 'in_store')),
  provider_ref text,
  idempotency_key text not null,
  failure_reason text,
  receipt_document_id uuid,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  succeeded_at timestamptz,
  constraint payments_idempotency_key_key unique (idempotency_key)
);
comment on table public.payments is 'Nessun dato di carta: solo riferimenti del provider (Stripe) e importi calcolati dal server.';

create table public.plans (
  id uuid primary key,
  code text not null,
  name text not null,
  tagline text not null,
  monthly_cents integer not null,
  yearly_cents integer not null,
  max_devices integer not null,
  is_addon boolean not null,
  benefits jsonb not null,
  legal_note text not null,
  active boolean not null,
  sort_order integer not null,
  constraint plans_code_key unique (code)
);
comment on table public.plans is 'Piani di assistenza del negozio (non assicurativi). Prezzi modificabili qui senza aggiornare l’app.';

create table public.subscriptions (
  id uuid primary key,
  plan_id uuid not null,
  owner_user_id uuid not null,
  org_id uuid,
  interval text not null check (interval in ('month', 'year')),
  status text not null check (status in ('incomplete', 'active', 'past_due', 'suspended', 'cancelled')),
  price_cents integer not null,
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null,
  cancelled_at timestamptz,
  grace_until timestamptz,
  provider_ref text,
  terms_version text not null,
  renewal_reminder_for text,
  benefit_reminder_for text,
  created_at timestamptz not null,
  updated_at timestamptz not null
);

create table public.subscription_devices (
  id uuid primary key,
  subscription_id uuid not null,
  device_id uuid not null,
  added_at timestamptz not null,
  removed_at timestamptz
);

create table public.benefit_usages (
  id uuid primary key,
  subscription_id uuid not null,
  benefit_code text not null,
  repair_id uuid,
  amount_cents integer not null,
  used_at timestamptz not null
);

create table public.support_tickets (
  id uuid primary key,
  user_id uuid not null,
  subject text not null,
  category text not null check (category in ('repair', 'device_help', 'plan', 'payment', 'other')),
  status text not null check (status in ('open', 'waiting_customer', 'waiting_shop', 'closed')),
  device_id uuid,
  repair_id uuid,
  rating integer,
  rating_comment text,
  unread_for_customer boolean not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  closed_at timestamptz
);

create table public.ticket_messages (
  id uuid primary key,
  ticket_id uuid not null,
  author_kind text not null check (author_kind in ('customer', 'staff', 'system')),
  author_name text not null,
  body text not null,
  created_at timestamptz not null
);

create table public.notifications (
  id uuid primary key,
  user_id uuid not null,
  type text not null check (type in ('booking.confirmed', 'booking.reminder', 'booking.changed', 'repair.received', 'repair.status', 'quote.ready', 'repair.part_arrived', 'repair.delayed', 'repair.ready', 'repair.pickup_reminder', 'payment.succeeded', 'payment.failed', 'subscription.renewal', 'subscription.suspended', 'benefit.expiring', 'support.reply', 'marketing.offer')),
  category text not null check (category in ('bookings', 'repairs', 'payments', 'plans', 'support', 'health', 'requests', 'offers')),
  title text not null,
  body text not null,
  deep_link text,
  data jsonb not null,
  read_at timestamptz,
  push_status text not null check (push_status in ('pending', 'sent', 'delivered', 'failed', 'skipped')),
  push_ticket_ids jsonb not null,
  push_error text,
  fallback boolean not null,
  fallback_status text not null check (fallback_status in ('none', 'queued', 'sent')),
  created_at timestamptz not null
);
comment on table public.notifications is 'Centro notifiche: ogni push ha qui la sua copia. Mai dati sensibili nel testo.';

create table public.push_tokens (
  id uuid primary key,
  user_id uuid not null,
  session_id uuid,
  token text not null,
  platform text not null check (platform in ('ios', 'android', 'web')),
  created_at timestamptz not null,
  last_seen_at timestamptz not null,
  revoked_at timestamptz,
  constraint push_tokens_token_key unique (token)
);

create table public.consents (
  id uuid primary key,
  user_id uuid not null,
  kind text not null check (kind in ('service_notifications', 'marketing', 'ai_processing', 'remote_assistance')),
  granted boolean not null,
  policy_version text not null,
  source text not null check (source in ('signup', 'app')),
  created_at timestamptz not null
);
comment on table public.consents is 'Registro dei consensi, solo in aggiunta (append-only).';

create table public.documents (
  id uuid primary key,
  owner_user_id uuid not null,
  device_id uuid,
  repair_id uuid,
  payment_id uuid,
  kind text not null check (kind in ('invoice', 'receipt', 'warranty', 'quote', 'plan_contract', 'consent', 'device_document')),
  title text not null,
  file_key text not null,
  mime text not null,
  size_bytes integer not null,
  issued_at timestamptz not null,
  gestionale_ref text,
  fiscal boolean not null,
  created_at timestamptz not null,
  constraint documents_gestionale_ref_key unique (gestionale_ref)
);

create table public.audit_log (
  id uuid primary key,
  actor_kind text not null check (actor_kind in ('user', 'gestionale', 'system')),
  actor_id text,
  action text not null,
  entity text,
  entity_id text,
  meta jsonb not null,
  at timestamptz not null
);
comment on table public.audit_log is 'Registro delle operazioni sensibili. Conservazione 12 mesi.';

create table public.outbox (
  id uuid primary key,
  topic text not null check (topic in ('fallback_message', 'booking_sync', 'quote_decision', 'payment_sync', 'ticket_message')),
  payload jsonb not null,
  status text not null check (status in ('pending', 'sent', 'failed')),
  attempts integer not null,
  last_error text,
  created_at timestamptz not null,
  processed_at timestamptz
);
comment on table public.outbox is 'Messaggi verso il gestionale (consegna affidabile con nuovi tentativi).';

create table public.idempotency_keys (
  id uuid primary key,
  scope text not null,
  key text not null,
  response jsonb not null,
  created_at timestamptz not null,
  constraint idempotency_keys_scope_key_key unique (scope, key)
);

-- Chiavi esterne (dopo le tabelle: payments ↔ documents si riferiscono a vicenda)
alter table public.auth_identities add constraint auth_identities_user_id_fkey foreign key (user_id) references public.users (id) on delete cascade;
alter table public.sessions add constraint sessions_user_id_fkey foreign key (user_id) references public.users (id) on delete cascade;
alter table public.otp_challenges add constraint otp_challenges_user_id_fkey foreign key (user_id) references public.users (id) on delete set null;
alter table public.organizations add constraint organizations_owner_user_id_fkey foreign key (owner_user_id) references public.users (id) on delete restrict;
alter table public.memberships add constraint memberships_org_id_fkey foreign key (org_id) references public.organizations (id) on delete cascade;
alter table public.memberships add constraint memberships_user_id_fkey foreign key (user_id) references public.users (id) on delete cascade;
alter table public.devices add constraint devices_owner_user_id_fkey foreign key (owner_user_id) references public.users (id) on delete restrict;
alter table public.devices add constraint devices_org_id_fkey foreign key (org_id) references public.organizations (id) on delete set null;
alter table public.devices add constraint devices_assigned_user_id_fkey foreign key (assigned_user_id) references public.users (id) on delete set null;
alter table public.battery_readings add constraint battery_readings_device_id_fkey foreign key (device_id) references public.devices (id) on delete cascade;
alter table public.bookings add constraint bookings_customer_user_id_fkey foreign key (customer_user_id) references public.users (id) on delete restrict;
alter table public.bookings add constraint bookings_device_id_fkey foreign key (device_id) references public.devices (id) on delete restrict;
alter table public.bookings add constraint bookings_location_id_fkey foreign key (location_id) references public.locations (id) on delete restrict;
alter table public.repairs add constraint repairs_customer_user_id_fkey foreign key (customer_user_id) references public.users (id) on delete restrict;
alter table public.repairs add constraint repairs_org_id_fkey foreign key (org_id) references public.organizations (id) on delete set null;
alter table public.repairs add constraint repairs_device_id_fkey foreign key (device_id) references public.devices (id) on delete restrict;
alter table public.repairs add constraint repairs_booking_id_fkey foreign key (booking_id) references public.bookings (id) on delete set null;
alter table public.repair_events add constraint repair_events_repair_id_fkey foreign key (repair_id) references public.repairs (id) on delete cascade;
alter table public.quotes add constraint quotes_repair_id_fkey foreign key (repair_id) references public.repairs (id) on delete cascade;
alter table public.quotes add constraint quotes_decided_by_user_id_fkey foreign key (decided_by_user_id) references public.users (id) on delete set null;
alter table public.quote_lines add constraint quote_lines_quote_id_fkey foreign key (quote_id) references public.quotes (id) on delete cascade;
alter table public.payments add constraint payments_user_id_fkey foreign key (user_id) references public.users (id) on delete restrict;
alter table public.payments add constraint payments_receipt_document_id_fkey foreign key (receipt_document_id) references public.documents (id) on delete set null;
alter table public.subscriptions add constraint subscriptions_plan_id_fkey foreign key (plan_id) references public.plans (id) on delete restrict;
alter table public.subscriptions add constraint subscriptions_owner_user_id_fkey foreign key (owner_user_id) references public.users (id) on delete restrict;
alter table public.subscriptions add constraint subscriptions_org_id_fkey foreign key (org_id) references public.organizations (id) on delete set null;
alter table public.subscription_devices add constraint subscription_devices_subscription_id_fkey foreign key (subscription_id) references public.subscriptions (id) on delete cascade;
alter table public.subscription_devices add constraint subscription_devices_device_id_fkey foreign key (device_id) references public.devices (id) on delete restrict;
alter table public.benefit_usages add constraint benefit_usages_subscription_id_fkey foreign key (subscription_id) references public.subscriptions (id) on delete cascade;
alter table public.benefit_usages add constraint benefit_usages_repair_id_fkey foreign key (repair_id) references public.repairs (id) on delete set null;
alter table public.support_tickets add constraint support_tickets_user_id_fkey foreign key (user_id) references public.users (id) on delete cascade;
alter table public.support_tickets add constraint support_tickets_device_id_fkey foreign key (device_id) references public.devices (id) on delete set null;
alter table public.support_tickets add constraint support_tickets_repair_id_fkey foreign key (repair_id) references public.repairs (id) on delete set null;
alter table public.ticket_messages add constraint ticket_messages_ticket_id_fkey foreign key (ticket_id) references public.support_tickets (id) on delete cascade;
alter table public.notifications add constraint notifications_user_id_fkey foreign key (user_id) references public.users (id) on delete cascade;
alter table public.push_tokens add constraint push_tokens_user_id_fkey foreign key (user_id) references public.users (id) on delete cascade;
alter table public.push_tokens add constraint push_tokens_session_id_fkey foreign key (session_id) references public.sessions (id) on delete set null;
alter table public.consents add constraint consents_user_id_fkey foreign key (user_id) references public.users (id) on delete cascade;
alter table public.documents add constraint documents_owner_user_id_fkey foreign key (owner_user_id) references public.users (id) on delete restrict;
alter table public.documents add constraint documents_device_id_fkey foreign key (device_id) references public.devices (id) on delete set null;
alter table public.documents add constraint documents_repair_id_fkey foreign key (repair_id) references public.repairs (id) on delete set null;
alter table public.documents add constraint documents_payment_id_fkey foreign key (payment_id) references public.payments (id) on delete set null;

-- Indici di ricerca
create index sessions_user_id_idx on public.sessions (user_id);
create index otp_challenges_destination_hash_created_at_idx on public.otp_challenges (destination_hash, created_at);
create index memberships_user_id_idx on public.memberships (user_id);
create index devices_owner_user_id_idx on public.devices (owner_user_id);
create index devices_org_id_idx on public.devices (org_id);
create index devices_assigned_user_id_idx on public.devices (assigned_user_id);
create index battery_readings_device_id_measured_at_idx on public.battery_readings (device_id, measured_at);
create index bookings_customer_user_id_idx on public.bookings (customer_user_id);
create index bookings_device_id_idx on public.bookings (device_id);
create index bookings_status_starts_at_idx on public.bookings (status, starts_at);
create index bookings_location_id_slot_id_idx on public.bookings (location_id, slot_id);
create index repairs_customer_user_id_idx on public.repairs (customer_user_id);
create index repairs_device_id_idx on public.repairs (device_id);
create index repairs_status_idx on public.repairs (status);
create index repair_events_repair_id_occurred_at_idx on public.repair_events (repair_id, occurred_at);
create index quote_lines_quote_id_idx on public.quote_lines (quote_id);
create index payments_user_id_idx on public.payments (user_id);
create index payments_reference_id_idx on public.payments (reference_id);
create index subscriptions_owner_user_id_idx on public.subscriptions (owner_user_id);
create index subscriptions_status_idx on public.subscriptions (status);
create index subscription_devices_subscription_id_idx on public.subscription_devices (subscription_id);
create index subscription_devices_device_id_idx on public.subscription_devices (device_id);
create index benefit_usages_subscription_id_idx on public.benefit_usages (subscription_id);
create index support_tickets_user_id_idx on public.support_tickets (user_id);
create index ticket_messages_ticket_id_created_at_idx on public.ticket_messages (ticket_id, created_at);
create index notifications_user_id_created_at_idx on public.notifications (user_id, created_at);
create index notifications_push_status_created_at_idx on public.notifications (push_status, created_at);
create index push_tokens_user_id_idx on public.push_tokens (user_id);
create index consents_user_id_kind_created_at_idx on public.consents (user_id, kind, created_at);
create index documents_owner_user_id_idx on public.documents (owner_user_id);
create index documents_repair_id_idx on public.documents (repair_id);
create index audit_log_at_idx on public.audit_log (at);
create index audit_log_entity_entity_id_idx on public.audit_log (entity, entity_id);
create index outbox_status_created_at_idx on public.outbox (status, created_at);

-- Nessun accesso diretto dall’app: RLS attivo senza policy, privilegi revocati.
-- Solo l’API (service_role) legge e scrive: i progetti Supabase recenti non le danno più questi permessi da soli.
alter table public.users enable row level security;
revoke all on public.users from anon, authenticated;
grant select, insert, update, delete on public.users to service_role;
alter table public.auth_identities enable row level security;
revoke all on public.auth_identities from anon, authenticated;
grant select, insert, update, delete on public.auth_identities to service_role;
alter table public.sessions enable row level security;
revoke all on public.sessions from anon, authenticated;
grant select, insert, update, delete on public.sessions to service_role;
alter table public.otp_challenges enable row level security;
revoke all on public.otp_challenges from anon, authenticated;
grant select, insert, update, delete on public.otp_challenges to service_role;
alter table public.organizations enable row level security;
revoke all on public.organizations from anon, authenticated;
grant select, insert, update, delete on public.organizations to service_role;
alter table public.memberships enable row level security;
revoke all on public.memberships from anon, authenticated;
grant select, insert, update, delete on public.memberships to service_role;
alter table public.devices enable row level security;
revoke all on public.devices from anon, authenticated;
grant select, insert, update, delete on public.devices to service_role;
alter table public.battery_readings enable row level security;
revoke all on public.battery_readings from anon, authenticated;
grant select, insert, update, delete on public.battery_readings to service_role;
alter table public.locations enable row level security;
revoke all on public.locations from anon, authenticated;
grant select, insert, update, delete on public.locations to service_role;
alter table public.price_list_items enable row level security;
revoke all on public.price_list_items from anon, authenticated;
grant select, insert, update, delete on public.price_list_items to service_role;
alter table public.bookings enable row level security;
revoke all on public.bookings from anon, authenticated;
grant select, insert, update, delete on public.bookings to service_role;
alter table public.repairs enable row level security;
revoke all on public.repairs from anon, authenticated;
grant select, insert, update, delete on public.repairs to service_role;
alter table public.repair_events enable row level security;
revoke all on public.repair_events from anon, authenticated;
grant select, insert, update, delete on public.repair_events to service_role;
alter table public.quotes enable row level security;
revoke all on public.quotes from anon, authenticated;
grant select, insert, update, delete on public.quotes to service_role;
alter table public.quote_lines enable row level security;
revoke all on public.quote_lines from anon, authenticated;
grant select, insert, update, delete on public.quote_lines to service_role;
alter table public.payments enable row level security;
revoke all on public.payments from anon, authenticated;
grant select, insert, update, delete on public.payments to service_role;
alter table public.plans enable row level security;
revoke all on public.plans from anon, authenticated;
grant select, insert, update, delete on public.plans to service_role;
alter table public.subscriptions enable row level security;
revoke all on public.subscriptions from anon, authenticated;
grant select, insert, update, delete on public.subscriptions to service_role;
alter table public.subscription_devices enable row level security;
revoke all on public.subscription_devices from anon, authenticated;
grant select, insert, update, delete on public.subscription_devices to service_role;
alter table public.benefit_usages enable row level security;
revoke all on public.benefit_usages from anon, authenticated;
grant select, insert, update, delete on public.benefit_usages to service_role;
alter table public.support_tickets enable row level security;
revoke all on public.support_tickets from anon, authenticated;
grant select, insert, update, delete on public.support_tickets to service_role;
alter table public.ticket_messages enable row level security;
revoke all on public.ticket_messages from anon, authenticated;
grant select, insert, update, delete on public.ticket_messages to service_role;
alter table public.notifications enable row level security;
revoke all on public.notifications from anon, authenticated;
grant select, insert, update, delete on public.notifications to service_role;
alter table public.push_tokens enable row level security;
revoke all on public.push_tokens from anon, authenticated;
grant select, insert, update, delete on public.push_tokens to service_role;
alter table public.consents enable row level security;
revoke all on public.consents from anon, authenticated;
grant select, insert, update, delete on public.consents to service_role;
alter table public.documents enable row level security;
revoke all on public.documents from anon, authenticated;
grant select, insert, update, delete on public.documents to service_role;
alter table public.audit_log enable row level security;
revoke all on public.audit_log from anon, authenticated;
grant select, insert, update, delete on public.audit_log to service_role;
alter table public.outbox enable row level security;
revoke all on public.outbox from anon, authenticated;
grant select, insert, update, delete on public.outbox to service_role;
alter table public.idempotency_keys enable row level security;
revoke all on public.idempotency_keys from anon, authenticated;
grant select, insert, update, delete on public.idempotency_keys to service_role;

-- Bucket privato per PDF e allegati (solo link firmati generati dall’API)
insert into storage.buckets (id, name, public) values ('documents', 'documents', false) on conflict (id) do nothing;

commit;
