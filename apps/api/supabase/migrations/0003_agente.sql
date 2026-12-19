-- Bottega Tech · Agente clienti WhatsApp + chat sito (dopo 0002_fase2.sql). Solo aggiunte, nessun DROP.
-- GENERATO da apps/api/scripts/generate-schemas.ts: non modificare a mano.
-- Fonte: apps/api/src/infra/store/schema.ts e relations.ts.
--
-- Accesso: solo l’API del negozio, con la chiave service_role. RLS attivo e
-- nessuna policy: l’app e la chiave anon non possono leggere né scrivere.

begin;

create table public.agent_contacts (
  id uuid primary key,
  channel text not null check (channel in ('whatsapp', 'web')),
  external_hash text not null,
  phone_enc text,
  display_name text,
  demo boolean not null,
  erased_at timestamptz,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  constraint agent_contacts_channel_external_hash_key unique (channel, external_hash)
);
comment on table public.agent_contacts is 'Agente clienti: contatti WhatsApp/chat. Telefono solo come HMAC e cifrato AES-256-GCM; anonimizzabile su richiesta.';

create table public.agent_consents (
  id uuid primary key,
  contact_id uuid not null,
  kind text not null check (kind in ('service', 'marketing', 'media_diagnosis')),
  granted boolean not null,
  text_version text not null,
  source text not null check (source in ('whatsapp', 'web', 'console')),
  created_at timestamptz not null
);
comment on table public.agent_consents is 'Agente clienti: consensi separati servizio/marketing/media, solo in aggiunta.';

create table public.agent_conversations (
  id uuid primary key,
  contact_id uuid not null,
  channel text not null check (channel in ('whatsapp', 'web')),
  status text not null check (status in ('bot', 'paused', 'human', 'closed')),
  assigned_to text,
  handoff_reason text,
  last_inbound_at timestamptz,
  code_attempts integer not null,
  code_attempts_day text,
  state jsonb not null,
  demo boolean not null,
  version integer not null,
  created_at timestamptz not null,
  updated_at timestamptz not null
);
comment on table public.agent_conversations is 'Agente clienti: conversazioni, stato bot/pausa/umano e finestra 24 ore.';

create table public.agent_messages (
  id uuid primary key,
  conversation_id uuid not null,
  direction text not null check (direction in ('in', 'out', 'internal')),
  author text not null check (author in ('customer', 'agent', 'staff', 'system')),
  kind text not null check (kind in ('text', 'interactive', 'template', 'media', 'note')),
  text text not null,
  flags jsonb not null,
  model text,
  input_tokens integer,
  output_tokens integer,
  cost_micros integer,
  latency_ms integer,
  created_at timestamptz not null
);
comment on table public.agent_messages is 'Agente clienti: messaggi già ripuliti da dati sensibili, con costo e modello AI. Conservazione 12 mesi.';

create table public.agent_inbound_events (
  id uuid primary key,
  source text not null check (source in ('whatsapp', 'web')),
  idempotency_key text not null,
  payload_enc text not null,
  status text not null check (status in ('new', 'processing', 'done', 'failed')),
  attempts integer not null,
  next_attempt_at timestamptz not null,
  last_error text,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  constraint agent_inbound_events_idempotency_key_key unique (idempotency_key)
);
comment on table public.agent_inbound_events is 'Agente clienti: coda eventi in entrata, chiave di idempotenza unica, payload cifrato.';

create table public.agent_outbox (
  id uuid primary key,
  conversation_id uuid not null,
  kind text not null check (kind in ('text', 'interactive', 'template')),
  body_enc text not null,
  buttons jsonb not null,
  template_name text,
  template_params jsonb not null,
  status text not null check (status in ('draft', 'pending', 'sent', 'simulated', 'blocked', 'failed', 'discarded')),
  block_reason text,
  attempts integer not null,
  next_attempt_at timestamptz not null,
  provider_message_id text,
  delivery text,
  approved_by text,
  created_at timestamptz not null,
  updated_at timestamptz not null
);
comment on table public.agent_outbox is 'Agente clienti: messaggi in uscita con retry, bozze da approvare e blocco fuori finestra.';

create table public.agent_media (
  id uuid primary key,
  conversation_id uuid not null,
  file_key text not null,
  mime text not null,
  size_bytes integer not null,
  expires_at timestamptz not null,
  deleted_at timestamptz,
  created_at timestamptz not null
);
comment on table public.agent_media is 'Agente clienti: foto/video/audio in storage privato, scadenza 30 giorni.';

create table public.agent_tool_calls (
  id uuid primary key,
  conversation_id uuid not null,
  tool text not null,
  input jsonb not null,
  outcome text not null check (outcome in ('ok', 'denied', 'error')),
  summary text not null,
  duration_ms integer not null,
  created_at timestamptz not null
);
comment on table public.agent_tool_calls is 'Agente clienti: audit di ogni strumento chiamato dall’agente (input ripulito).';

create table public.agent_bookings (
  id uuid primary key,
  conversation_id uuid not null,
  contact_id uuid not null,
  code_hash text not null,
  gestionale_ref text not null,
  slot_id text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  device_model text not null,
  problem text not null check (problem in ('screen', 'battery', 'charging', 'camera', 'audio', 'buttons', 'water', 'software', 'connectivity', 'other')),
  sku text,
  part_reserved boolean not null,
  status text not null check (status in ('confirmed', 'cancelled')),
  cancel_reason text,
  reminder_sent_at timestamptz,
  demo boolean not null,
  created_at timestamptz not null,
  updated_at timestamptz not null
);
comment on table public.agent_bookings is 'Agente clienti: appuntamenti presi in chat; codice di gestione solo come hash.';

-- Chiavi esterne (dopo le tabelle: payments ↔ documents si riferiscono a vicenda)
alter table public.agent_consents add constraint agent_consents_contact_id_fkey foreign key (contact_id) references public.agent_contacts (id) on delete cascade;
alter table public.agent_conversations add constraint agent_conversations_contact_id_fkey foreign key (contact_id) references public.agent_contacts (id) on delete restrict;
alter table public.agent_messages add constraint agent_messages_conversation_id_fkey foreign key (conversation_id) references public.agent_conversations (id) on delete cascade;
alter table public.agent_outbox add constraint agent_outbox_conversation_id_fkey foreign key (conversation_id) references public.agent_conversations (id) on delete cascade;
alter table public.agent_media add constraint agent_media_conversation_id_fkey foreign key (conversation_id) references public.agent_conversations (id) on delete cascade;
alter table public.agent_tool_calls add constraint agent_tool_calls_conversation_id_fkey foreign key (conversation_id) references public.agent_conversations (id) on delete cascade;
alter table public.agent_bookings add constraint agent_bookings_conversation_id_fkey foreign key (conversation_id) references public.agent_conversations (id) on delete restrict;
alter table public.agent_bookings add constraint agent_bookings_contact_id_fkey foreign key (contact_id) references public.agent_contacts (id) on delete restrict;

-- Indici di ricerca
create index agent_consents_contact_id_kind_created_at_idx on public.agent_consents (contact_id, kind, created_at);
create index agent_conversations_contact_id_status_idx on public.agent_conversations (contact_id, status);
create index agent_conversations_status_updated_at_idx on public.agent_conversations (status, updated_at);
create index agent_messages_conversation_id_created_at_idx on public.agent_messages (conversation_id, created_at);
create index agent_inbound_events_status_next_attempt_at_idx on public.agent_inbound_events (status, next_attempt_at);
create index agent_outbox_status_next_attempt_at_idx on public.agent_outbox (status, next_attempt_at);
create index agent_outbox_conversation_id_idx on public.agent_outbox (conversation_id);
create index agent_media_expires_at_idx on public.agent_media (expires_at);
create index agent_tool_calls_conversation_id_created_at_idx on public.agent_tool_calls (conversation_id, created_at);
create index agent_bookings_status_starts_at_idx on public.agent_bookings (status, starts_at);

-- Nessun accesso diretto dall’app: RLS attivo senza policy, privilegi revocati.
-- Solo l’API (service_role) legge e scrive: i progetti Supabase recenti non le danno più questi permessi da soli.
alter table public.agent_contacts enable row level security;
revoke all on public.agent_contacts from anon, authenticated;
grant select, insert, update, delete on public.agent_contacts to service_role;
alter table public.agent_consents enable row level security;
revoke all on public.agent_consents from anon, authenticated;
grant select, insert, update, delete on public.agent_consents to service_role;
alter table public.agent_conversations enable row level security;
revoke all on public.agent_conversations from anon, authenticated;
grant select, insert, update, delete on public.agent_conversations to service_role;
alter table public.agent_messages enable row level security;
revoke all on public.agent_messages from anon, authenticated;
grant select, insert, update, delete on public.agent_messages to service_role;
alter table public.agent_inbound_events enable row level security;
revoke all on public.agent_inbound_events from anon, authenticated;
grant select, insert, update, delete on public.agent_inbound_events to service_role;
alter table public.agent_outbox enable row level security;
revoke all on public.agent_outbox from anon, authenticated;
grant select, insert, update, delete on public.agent_outbox to service_role;
alter table public.agent_media enable row level security;
revoke all on public.agent_media from anon, authenticated;
grant select, insert, update, delete on public.agent_media to service_role;
alter table public.agent_tool_calls enable row level security;
revoke all on public.agent_tool_calls from anon, authenticated;
grant select, insert, update, delete on public.agent_tool_calls to service_role;
alter table public.agent_bookings enable row level security;
revoke all on public.agent_bookings from anon, authenticated;
grant select, insert, update, delete on public.agent_bookings to service_role;

commit;
