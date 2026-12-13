-- Scoped bearer tokens for the Chrome extension and userscript.
-- Only a SHA-256 hex hash of the token is stored. Minting is server-side only;
-- users can list and revoke their own rows under RLS. Demo accounts cannot write.
-- Re-runnable.
create table if not exists public.extension_tokens (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  label text not null default 'extension' check (length(label) <= 60),
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  expires_at timestamptz not null default now() + interval '365 days',
  revoked_at timestamptz
);

create index if not exists extension_tokens_owner_id_idx
  on public.extension_tokens (owner_id);

alter table public.extension_tokens enable row level security;

drop policy if exists "users read own extension tokens" on public.extension_tokens;
create policy "users read own extension tokens" on public.extension_tokens
  for select to authenticated
  using (owner_id = (select auth.uid()));

drop policy if exists "users update own extension tokens" on public.extension_tokens;
create policy "users update own extension tokens" on public.extension_tokens
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

drop policy if exists "demo users cannot update" on public.extension_tokens;
create policy "demo users cannot update" on public.extension_tokens
  as restrictive for update to authenticated
  using (not (select public.is_demo_user()))
  with check (not (select public.is_demo_user()));

revoke all on public.extension_tokens from public, anon, authenticated, service_role;
grant select, update on public.extension_tokens to authenticated;
grant select, insert, update, delete on public.extension_tokens to service_role;
