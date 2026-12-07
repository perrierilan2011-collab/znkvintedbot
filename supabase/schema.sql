-- ZNK COP — persistance Supabase
-- Exécutez ce script dans le SQL Editor de votre projet Supabase.
-- La table stocke un instantané JSON complet de l'état SQLite.

create table if not exists public.znk_state (
  id bigint primary key,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.znk_state enable row level security;

-- Aucune policy : seule la clé service_role (côté serveur) peut lire et écrire.
-- Ne placez jamais SUPABASE_SERVICE_ROLE_KEY dans le frontend.

-- Vérification facultative :
-- select id, updated_at, jsonb_array_length(payload->'tables'->'monitors') as monitors
-- from public.znk_state where id = 1;
