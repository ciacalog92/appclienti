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

-- Chiavi esterne (dopo le tabelle: payments ↔ documents si riferiscono a vicenda)
alter table public.diagnosis_sessions add constraint diagnosis_sessions_user_id_fkey foreign key (user_id) references public.users (id) on delete cascade;
alter table public.diagnosis_sessions add constraint diagnosis_sessions_device_id_fkey foreign key (device_id) references public.devices (id) on delete restrict;
alter table public.diagnosis_sessions add constraint diagnosis_sessions_ticket_id_fkey foreign key (ticket_id) references public.support_tickets (id) on delete set null;

-- Indici di ricerca
create index diagnosis_sessions_user_id_created_at_idx on public.diagnosis_sessions (user_id, created_at);

-- Nessun accesso diretto dall’app: RLS attivo senza policy, privilegi revocati
alter table public.diagnosis_sessions enable row level security;
revoke all on public.diagnosis_sessions from anon, authenticated;

commit;
