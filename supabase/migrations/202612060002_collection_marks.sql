-- Collection marks: mark tracked items Owned or Wanted with quantity and a short case/wave note.
-- Users manage their own rows; demo accounts cannot write. Re-runnable.
create table if not exists public.collection_marks (
  owner_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  status text not null check (status in ('owned', 'wanted')),
  quantity integer not null default 1 check (quantity between 1 and 999),
  note text check (note is null or length(note) <= 120),
  updated_at timestamptz not null default now(),
  primary key (owner_id, product_id)
);

create index if not exists collection_marks_product_idx on public.collection_marks (product_id);

alter table public.collection_marks enable row level security;

drop policy if exists "users read own collection marks" on public.collection_marks;
create policy "users read own collection marks" on public.collection_marks
  for select to authenticated
  using (owner_id = (select auth.uid()));

drop policy if exists "users add own collection marks" on public.collection_marks;
create policy "users add own collection marks" on public.collection_marks
  for insert to authenticated
  with check (owner_id = (select auth.uid()));

drop policy if exists "users update own collection marks" on public.collection_marks;
create policy "users update own collection marks" on public.collection_marks
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

drop policy if exists "users delete own collection marks" on public.collection_marks;
create policy "users delete own collection marks" on public.collection_marks
  for delete to authenticated
  using (owner_id = (select auth.uid()));

drop policy if exists "demo users cannot insert" on public.collection_marks;
create policy "demo users cannot insert" on public.collection_marks
  as restrictive for insert to authenticated
  with check (not (select public.is_demo_user()));

drop policy if exists "demo users cannot update" on public.collection_marks;
create policy "demo users cannot update" on public.collection_marks
  as restrictive for update to authenticated
  using (not (select public.is_demo_user()))
  with check (not (select public.is_demo_user()));

drop policy if exists "demo users cannot delete" on public.collection_marks;
create policy "demo users cannot delete" on public.collection_marks
  as restrictive for delete to authenticated
  using (not (select public.is_demo_user()));

revoke all on public.collection_marks from public, anon, authenticated;
grant select, insert, update, delete on public.collection_marks to authenticated;
grant select, insert, update, delete on public.collection_marks to service_role;
