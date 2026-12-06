-- Weekend trip runs: pick a subset of already-tracked items in a shop group for
-- this weekend's run, visible read-only on the owner's private Partner link.
-- Server routes use service_role to write (after checking auth + non-demo);
-- authenticated users can only read their own rows. Re-runnable.
create table if not exists public.trip_runs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  shop_group text not null check (length(shop_group) between 1 and 40),
  status text not null default 'active' check (status in ('active', 'done')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists trip_runs_owner_id_idx on public.trip_runs (owner_id);
-- At most one active trip per person per shop group.
create unique index if not exists trip_runs_one_active_per_owner_group
  on public.trip_runs (owner_id, shop_group) where status = 'active';

create table if not exists public.trip_run_items (
  trip_id uuid not null references public.trip_runs(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  shop_key text not null check (length(shop_key) between 1 and 40),
  checked_at timestamptz,
  checked_by_label text check (checked_by_label is null or length(checked_by_label) <= 40),
  primary key (trip_id, product_id)
);

create index if not exists trip_run_items_product_id_idx on public.trip_run_items (product_id);

alter table public.trip_runs enable row level security;
alter table public.trip_run_items enable row level security;

drop policy if exists "users read own trip runs" on public.trip_runs;
create policy "users read own trip runs" on public.trip_runs
  for select to authenticated
  using (owner_id = (select auth.uid()));

drop policy if exists "users read own trip run items" on public.trip_run_items;
create policy "users read own trip run items" on public.trip_run_items
  for select to authenticated
  using (
    exists (
      select 1 from public.trip_runs r
      where r.id = trip_run_items.trip_id
        and r.owner_id = (select auth.uid())
    )
  );

-- Explicit grants (no TRUNCATE for anyone), consistent with 202610290012.
-- Authenticated users are read-only; server routes write via service_role.
revoke all on public.trip_runs from public, anon, authenticated, service_role;
grant select on public.trip_runs to authenticated;
grant select, insert, update, delete on public.trip_runs to service_role;

revoke all on public.trip_run_items from public, anon, authenticated, service_role;
grant select on public.trip_run_items to authenticated;
grant select, insert, update, delete on public.trip_run_items to service_role;
