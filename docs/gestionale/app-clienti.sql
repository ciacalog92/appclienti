-- BottegaTech · collegamento con l'app clienti
-- Da eseguire una volta sul progetto Supabase del gestionale (SQL Editor → Run).
-- Non cancella e non modifica dati esistenti; RLS resta attiva ovunque.
--
-- 1. Ogni scheda riceve un codice di 8 caratteri (stampato sulla ricevuta) con
--    cui il cliente collega la riparazione all'app. Niente ricerca per nome.
-- 2. L'app legge le schede solo con la funzione app_riparazioni, che verifica
--    una chiave dedicata (qui se ne conserva solo l'impronta SHA-256) e
--    restituisce i soli campi visibili al cliente: mai seriale, codice di
--    sblocco, firma, note interne, importi o email dello staff.
-- 3. Quando lo stato di una scheda cambia, il database avvisa l'app (pg_net)
--    mandando solo l'id della scheda.

-- ---------------------------------------------------------------- codice per l'app
create or replace function public.bt_codice_app()
returns text language plpgsql volatile set search_path = ''
as $$
declare
  alfabeto constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- niente 0/O/1/I
  b bytea := extensions.gen_random_bytes(8);
  s text := '';
begin
  for i in 0..7 loop
    s := s || substr(alfabeto, (get_byte(b, i) % 32) + 1, 1);
  end loop;
  return s;
end $$;
revoke all on function public.bt_codice_app() from public, anon;
grant execute on function public.bt_codice_app() to authenticated;

alter table public.riparazioni add column if not exists codice_app text;
update public.riparazioni set codice_app = public.bt_codice_app() where codice_app is null;
alter table public.riparazioni alter column codice_app set default public.bt_codice_app();
alter table public.riparazioni alter column codice_app set not null;
create unique index if not exists riparazioni_codice_app_idx on public.riparazioni (codice_app);

-- ---------------------------------------------------------------- chiave dell'app (solo impronta)
create table if not exists public.app_clienti_chiavi (
  chiave_sha256 text primary key,
  nota text,
  creata timestamptz not null default now()
);
alter table public.app_clienti_chiavi enable row level security;
-- nessuna policy: dal browser non si legge né si scrive
revoke all on public.app_clienti_chiavi from anon, authenticated;

-- ---------------------------------------------------------------- lettura per l'app
create or replace function public.app_riparazioni(chiave text, codici text[] default null, ids uuid[] default null)
returns table (
  id uuid, numero bigint, codice_app text, created_at timestamptz, updated_at timestamptz,
  tipo text, modello text, stato text, difetto text, consegna_prevista date, storia jsonb
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if chiave is null or not exists (
    select 1 from public.app_clienti_chiavi k
    where k.chiave_sha256 = encode(extensions.digest(chiave, 'sha256'), 'hex')
  ) then
    raise exception 'chiave non valida' using errcode = '42501';
  end if;
  if coalesce(cardinality(codici), 0) + coalesce(cardinality(ids), 0) > 50 then
    raise exception 'troppe schede in una richiesta';
  end if;
  return query
    select r.id, r.numero, r.codice_app, r.created_at, r.updated_at,
           r.tipo, r.modello, r.stato, r.difetto, r.consegna_prevista,
           coalesce((select jsonb_agg(jsonb_build_object('stato', h->>'stato', 'ts', h->>'ts'))
                     from jsonb_array_elements(r.storia) h), '[]'::jsonb)
    from public.riparazioni r
    where (codici is not null and r.codice_app = any (codici))
       or (ids is not null and r.id = any (ids));
end $$;
revoke all on function public.app_riparazioni(text, text[], uuid[]) from public;
grant execute on function public.app_riparazioni(text, text[], uuid[]) to anon, authenticated;

-- ---------------------------------------------------------------- avviso all'app quando cambia lo stato
create extension if not exists pg_net with schema extensions;

create or replace function public.app_avvisa_cambio_stato()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare u text; t text;
begin
  if new.stato is not distinct from old.stato then return new; end if;
  select decrypted_secret into u from vault.decrypted_secrets where name = 'app_clienti_webhook_url';
  select decrypted_secret into t from vault.decrypted_secrets where name = 'app_clienti_webhook_token';
  if u is null or t is null then return new; end if;
  -- asincrono: se l'app non risponde la scheda si salva lo stesso
  perform net.http_post(
    url := u,
    body := jsonb_build_object('id', new.id),
    headers := jsonb_build_object('content-type', 'application/json', 'authorization', 'Bearer ' || t),
    timeout_milliseconds := 5000
  );
  return new;
end $$;
revoke all on function public.app_avvisa_cambio_stato() from public, anon, authenticated;

drop trigger if exists app_avvisa_cambio_stato on public.riparazioni;
create trigger app_avvisa_cambio_stato after update of stato on public.riparazioni
  for each row execute function public.app_avvisa_cambio_stato();

-- Valori da inserire a parte (non stanno nel repository):
--   insert into public.app_clienti_chiavi (chiave_sha256, nota) values ('<sha256 della chiave>', 'app clienti');
--   select vault.create_secret('https://<indirizzo app>/v1/integrations/gestionale-db/schede', 'app_clienti_webhook_url');
--   select vault.create_secret('<token>', 'app_clienti_webhook_token');
