-- ZNK COP — persistance Supabase
-- Exécutez ce script dans le SQL Editor de votre projet Supabase.
-- La table stocke un instantané JSON complet de l'état SQLite.

create table if not exists public.znk_state (
  id bigint primary key,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.znk_state enable row level security;

-- Seule la clé service_role (côté serveur) doit pouvoir lire et écrire.
-- Ne placez jamais SUPABASE_SERVICE_ROLE_KEY dans le frontend.
revoke all on table public.znk_state from anon, authenticated;

grant usage on schema public to service_role;
grant select, insert, update, delete on table public.znk_state to service_role;

drop policy if exists "znk_state_service_role" on public.znk_state;
create policy "znk_state_service_role"
  on public.znk_state
  for all
  to service_role
  using (true)
  with check (true);

-- Force PostgREST à recharger son cache de schéma après la création.
notify pgrst, 'reload schema';

-- Vérification facultative :
-- select id, updated_at, jsonb_array_length(payload->'tables'->'monitors') as monitors
-- from public.znk_state where id = 1;
