-- Per-user "Not interested" dismissals for Picked for you items.
-- Users manage only their own rows; demo accounts cannot write. Re-runnable.
create table if not exists public.pick_dismissals (
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  item_id text not null check (length(item_id) between 1 and 200),
  created_at timestamptz not null default now(),
  primary key (owner_id, item_id)
);

alter table public.pick_dismissals enable row level security;

drop policy if exists "users read own pick dismissals" on public.pick_dismissals;
create policy "users read own pick dismissals" on public.pick_dismissals
  for select to authenticated
  using (owner_id = (select auth.uid()));

drop policy if exists "users add own pick dismissals" on public.pick_dismissals;
create policy "users add own pick dismissals" on public.pick_dismissals
  for insert to authenticated
  with check (owner_id = (select auth.uid()));

drop policy if exists "users delete own pick dismissals" on public.pick_dismissals;
create policy "users delete own pick dismissals" on public.pick_dismissals
  for delete to authenticated
  using (owner_id = (select auth.uid()));

drop policy if exists "demo users cannot insert" on public.pick_dismissals;
create policy "demo users cannot insert" on public.pick_dismissals
  as restrictive for insert to authenticated
  with check (not (select public.is_demo_user()));

drop policy if exists "demo users cannot delete" on public.pick_dismissals;
create policy "demo users cannot delete" on public.pick_dismissals
  as restrictive for delete to authenticated
  using (not (select public.is_demo_user()));

revoke all on public.pick_dismissals from public, anon, authenticated, service_role;
grant select, insert, delete on public.pick_dismissals to authenticated;
grant select, insert, update, delete on public.pick_dismissals to service_role;
