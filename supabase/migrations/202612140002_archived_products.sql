-- Soft-delete (archive) table for user products.
-- Keeping a separate table avoids touching column-level grants on public.products
-- and preserves price_history rows (tracked_links and price_history use ON DELETE CASCADE).
-- Users manage only their own rows for products they own; demo accounts cannot write. Re-runnable.
create table if not exists public.archived_products (
  product_id uuid primary key references public.products(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  archived_at timestamptz not null default now()
);

create index if not exists archived_products_owner_id_idx
  on public.archived_products (owner_id);

alter table public.archived_products enable row level security;

drop policy if exists "users read own archived products" on public.archived_products;
create policy "users read own archived products" on public.archived_products
  for select to authenticated
  using (owner_id = (select auth.uid()) and public.owns_product(product_id));

drop policy if exists "users archive own products" on public.archived_products;
create policy "users archive own products" on public.archived_products
  for insert to authenticated
  with check (owner_id = (select auth.uid()) and public.owns_product(product_id));

-- Public watchlists (/<username>) are read by visitors through the anon/user client.
-- They only need to know which visible products are archived, so visitors can read
-- archived rows of products they are allowed to see.
drop policy if exists "visitors read archived state of visible products" on public.archived_products;
create policy "visitors read archived state of visible products" on public.archived_products
  for select to anon, authenticated
  using (public.can_view_product(product_id));

drop policy if exists "users unarchive own products" on public.archived_products;
create policy "users unarchive own products" on public.archived_products
  for delete to authenticated
  using (owner_id = (select auth.uid()) and public.owns_product(product_id));

drop policy if exists "demo users cannot insert" on public.archived_products;
create policy "demo users cannot insert" on public.archived_products
  as restrictive for insert to authenticated
  with check (not (select public.is_demo_user()));

drop policy if exists "demo users cannot delete" on public.archived_products;
create policy "demo users cannot delete" on public.archived_products
  as restrictive for delete to authenticated
  using (not (select public.is_demo_user()));

revoke all on public.archived_products from public, anon, authenticated, service_role;
grant select on public.archived_products to anon;
grant select, insert, delete on public.archived_products to authenticated;
grant select, insert, update, delete on public.archived_products to service_role;
