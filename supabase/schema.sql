-- ZNK COP — persistance Supabase
-- Exécutez ce script dans le SQL Editor de votre projet Supabase.
-- La table stocke un instantané JSON complet de l'état SQLite.

create table if not exists public.znk_state (
  id bigint primary key,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.znk_state enable row level security;

-- Seule la clé service_role (côté serveur Railway) doit pouvoir lire et écrire.
-- Ne placez jamais SUPABASE_SERVICE_ROLE_KEY dans le frontend.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on table public.znk_state from anon';
  end if;

  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on table public.znk_state from authenticated';
  end if;

  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant usage on schema public to service_role';
    execute 'grant select, insert, update, delete on table public.znk_state to service_role';
    execute 'drop policy if exists "znk_state_service_role" on public.znk_state';
    execute 'create policy "znk_state_service_role" on public.znk_state
             for all to service_role using (true) with check (true)';
  end if;
end $$;

-- Force PostgREST à recharger son cache de schéma après la création.
notify pgrst, 'reload schema';

-- Vérification facultative :
-- select id, updated_at,
--        jsonb_array_length(coalesce(payload->'tables'->'monitors', '[]'::jsonb)) as monitors
-- from public.znk_state where id = 1;
