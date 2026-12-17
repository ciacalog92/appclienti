-- Bottega Tech · App clienti · tabelle aggiunte dalla Fase 2 (dopo 0001_init.sql)
-- GENERATO da apps/api/scripts/generate-schemas.ts: non modificare a mano.
-- Fonte: apps/api/src/infra/store/schema.ts e relations.ts.
--
-- Accesso: solo l’API del negozio, con la chiave service_role. RLS attivo e
-- nessuna policy: l’app e la chiave anon non possono leggere né scrivere.

begin;

create table public.diagnosis_sessions (
  id uuid primary key,
  user_id uuid not null,
  device_id uuid not null,
  description text not null,
  problem_category text check (problem_category in ('screen', 'battery', 'charging', 'camera', 'audio', 'buttons', 'water', 'software', 'connectivity', 'other')),
  status text not null check (status in ('questions', 'done', 'handoff')),
  complexity text check (complexity in ('simple', 'complex')),
  questions jsonb not null,
  result jsonb,
  confidence_pct integer,
  engine text not null,
  ticket_id uuid,
  created_at timestamptz not null,
  updated_at timestamptz not null
);
comment on table public.diagnosis_sessions is 'Diagnosi AI guidate. Descrizione con numeri di carta mascherati; nessun prezzo generato dal modello.';

create table public.org_invites (
  id uuid primary key,
  org_id uuid not null,
  invited_by_user_id uuid not null,
  label text not null,
  role text not null check (role in ('admin', 'member', 'employee')),
  can_approve_quotes boolean not null,
  spending_limit_cents integer,
  code_hash text not null,
  expires_at timestamptz not null,
  accepted_by_user_id uuid,
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null,
  constraint org_invites_code_hash_key unique (code_hash)
);
comment on table public.org_invites is 'Inviti a famiglia o azienda: solo l’hash del codice monouso, valido 7 giorni.';

create table public.approval_requests (
  id uuid primary key,
  org_id uuid not null,
  repair_id uuid not null,
  quote_id uuid not null,
  quote_version integer not null,
  requested_by_user_id uuid not null,
  amount_cents integer not null,
  reason text not null check (reason in ('role', 'member_limit', 'budget')),
  status text not null check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  decided_by_user_id uuid,
  decided_at timestamptz,
  note text,
  created_at timestamptz not null
);
comment on table public.approval_requests is 'Richieste al responsabile per preventivi oltre il limite del membro o il budget mensile.';

-- Valori ammessi aggiunti a tabelle della Fase 1
alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type in ('booking.confirmed', 'booking.reminder', 'booking.changed', 'repair.received', 'repair.status', 'quote.ready', 'repair.part_arrived', 'repair.delayed', 'repair.ready', 'repair.pickup_reminder', 'payment.succeeded', 'payment.failed', 'subscription.renewal', 'subscription.suspended', 'benefit.expiring', 'support.reply', 'marketing.offer', 'org.member_joined', 'approval.requested', 'approval.decided'));
alter table public.notifications drop constraint notifications_category_check;
alter table public.notifications add constraint notifications_category_check check (category in ('bookings', 'repairs', 'payments', 'plans', 'support', 'health', 'requests', 'offers', 'organization'));

-- Chiavi esterne (dopo le tabelle: payments ↔ documents si riferiscono a vicenda)
alter table public.diagnosis_sessions add constraint diagnosis_sessions_user_id_fkey foreign key (user_id) references public.users (id) on delete cascade;
alter table public.diagnosis_sessions add constraint diagnosis_sessions_device_id_fkey foreign key (device_id) references public.devices (id) on delete restrict;
alter table public.diagnosis_sessions add constraint diagnosis_sessions_ticket_id_fkey foreign key (ticket_id) references public.support_tickets (id) on delete set null;
alter table public.org_invites add constraint org_invites_org_id_fkey foreign key (org_id) references public.organizations (id) on delete cascade;
alter table public.org_invites add constraint org_invites_invited_by_user_id_fkey foreign key (invited_by_user_id) references public.users (id) on delete restrict;
alter table public.org_invites add constraint org_invites_accepted_by_user_id_fkey foreign key (accepted_by_user_id) references public.users (id) on delete set null;
alter table public.approval_requests add constraint approval_requests_org_id_fkey foreign key (org_id) references public.organizations (id) on delete cascade;
alter table public.approval_requests add constraint approval_requests_repair_id_fkey foreign key (repair_id) references public.repairs (id) on delete cascade;
alter table public.approval_requests add constraint approval_requests_quote_id_fkey foreign key (quote_id) references public.quotes (id) on delete cascade;
alter table public.approval_requests add constraint approval_requests_requested_by_user_id_fkey foreign key (requested_by_user_id) references public.users (id) on delete restrict;
alter table public.approval_requests add constraint approval_requests_decided_by_user_id_fkey foreign key (decided_by_user_id) references public.users (id) on delete set null;

-- Indici di ricerca
create index diagnosis_sessions_user_id_created_at_idx on public.diagnosis_sessions (user_id, created_at);
create index org_invites_org_id_idx on public.org_invites (org_id);
create index approval_requests_org_id_status_idx on public.approval_requests (org_id, status);
create index approval_requests_quote_id_idx on public.approval_requests (quote_id);

-- Nessun accesso diretto dall’app: RLS attivo senza policy, privilegi revocati.
-- Solo l’API (service_role) legge e scrive: i progetti Supabase recenti non le danno più questi permessi da soli.
alter table public.diagnosis_sessions enable row level security;
revoke all on public.diagnosis_sessions from anon, authenticated;
grant select, insert, update, delete on public.diagnosis_sessions to service_role;
alter table public.org_invites enable row level security;
revoke all on public.org_invites from anon, authenticated;
grant select, insert, update, delete on public.org_invites to service_role;
alter table public.approval_requests enable row level security;
revoke all on public.approval_requests from anon, authenticated;
grant select, insert, update, delete on public.approval_requests to service_role;

commit;
