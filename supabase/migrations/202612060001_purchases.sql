-- "Bought it": a private log of what you bought and at what price, so Price watch
-- can show spend and savings. Product link is kept loose (set null) so deleting
-- a tracked item never deletes the purchase, and nothing here touches price_history.
-- Users manage their own rows; demo accounts cannot write. Re-runnable.
create table if not exists public.purchases (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_name text not null check (length(product_name) between 1 and 200),
  shop text check (shop is null or length(shop) <= 80),
  price numeric(10,2) not null check (price >= 0 and price < 100000),
  quantity integer not null default 1 check (quantity between 1 and 999),
  usual_price numeric(10,2) check (usual_price is null or (usual_price >= 0 and usual_price < 100000)),
  bought_on date not null default current_date,
  created_at timestamptz not null default now()
);

create index if not exists purchases_owner_bought_idx on public.purchases (owner_id, bought_on desc);

alter table public.purchases enable row level security;

drop policy if exists "users read own purchases" on public.purchases;
create policy "users read own purchases" on public.purchases
  for select to authenticated
  using (owner_id = (select auth.uid()));

drop policy if exists "users add own purchases" on public.purchases;
create policy "users add own purchases" on public.purchases
  for insert to authenticated
  with check (owner_id = (select auth.uid()));

drop policy if exists "users delete own purchases" on public.purchases;
create policy "users delete own purchases" on public.purchases
  for delete to authenticated
  using (owner_id = (select auth.uid()));

drop policy if exists "demo users cannot insert" on public.purchases;
create policy "demo users cannot insert" on public.purchases
  as restrictive for insert to authenticated
  with check (not (select public.is_demo_user()));

drop policy if exists "demo users cannot delete" on public.purchases;
create policy "demo users cannot delete" on public.purchases
  as restrictive for delete to authenticated
  using (not (select public.is_demo_user()));

revoke all on public.purchases from public, anon, authenticated;
grant select, insert, delete on public.purchases to authenticated;
grant select, insert, update, delete on public.purchases to service_role;
