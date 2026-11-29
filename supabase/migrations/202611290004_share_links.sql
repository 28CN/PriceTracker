-- Private read-only link to your list (e.g. for a partner), without making the
-- list public. Only a SHA-256 hash of the token is stored. Server routes use
-- the service role; users may read (not write) their own rows. Re-runnable.
create table if not exists public.share_links (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  last_viewed_at timestamptz
);

create index if not exists share_links_owner_id_idx on public.share_links (owner_id);
-- At most one live link per person.
create unique index if not exists share_links_one_live_per_owner
  on public.share_links (owner_id) where revoked_at is null;

alter table public.share_links enable row level security;

drop policy if exists "users read own share links" on public.share_links;
create policy "users read own share links" on public.share_links
  for select to authenticated
  using (owner_id = (select auth.uid()));

revoke all on public.share_links from public, anon, authenticated;
grant select on public.share_links to authenticated;
grant select, insert, update, delete on public.share_links to service_role;
