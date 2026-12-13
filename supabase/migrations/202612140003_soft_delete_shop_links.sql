-- Soft-delete (remove) shop links without losing price history.
-- Removing a tracked_links row used to cascade-delete its price_history rows.
-- From now on the app marks a link as removed (removed_at) instead of deleting it,
-- and the database refuses hard deletes of links or products that still have history.
-- Never deletes price_history. Re-runnable; explicit grants only.

alter table public.tracked_links
  add column if not exists removed_at timestamptz;

create index if not exists tracked_links_removed_at_idx
  on public.tracked_links (product_id)
  where removed_at is not null;

-- price_history.link_id: ON DELETE CASCADE -> RESTRICT, so deleting a link row
-- that still has history fails instead of silently wiping it.
do $$
declare
  current_action "char";
begin
  select c.confdeltype into current_action
  from pg_constraint c
  where c.conname = 'price_history_link_id_fkey'
    and c.conrelid = 'public.price_history'::regclass;

  if current_action is distinct from 'r' then
    alter table public.price_history drop constraint if exists price_history_link_id_fkey;
    alter table public.price_history
      add constraint price_history_link_id_fkey
      foreign key (link_id) references public.tracked_links (id) on delete restrict;
  end if;
end $$;

-- tracked_links.product_id: ON DELETE CASCADE -> SET NULL. A hard product delete
-- (account "clear watchlist", catalogue undo, deleting the account) no longer
-- cascades into that product's links; the links stay as hidden orphans
-- (product_id null, invisible under RLS) and keep their price_history rows.
do $$
declare
  current_action "char";
begin
  select c.confdeltype into current_action
  from pg_constraint c
  where c.conname = 'tracked_links_product_id_fkey'
    and c.conrelid = 'public.tracked_links'::regclass;

  if current_action is distinct from 'n' then
    alter table public.tracked_links drop constraint if exists tracked_links_product_id_fkey;
    alter table public.tracked_links
      add constraint tracked_links_product_id_fkey
      foreign key (product_id) references public.products (id) on delete set null;
  end if;
end $$;

-- RLS on tracked_links is unchanged: the existing owner update policy lets the
-- owner set or clear removed_at. Explicit grants (table-level grants already
-- cover new columns; restated here as required).
alter table public.tracked_links enable row level security;
grant select on public.tracked_links to anon;
grant select, insert, update, delete on public.tracked_links to authenticated;
grant select, insert, update, delete on public.tracked_links to service_role;
grant select on public.price_history to anon, authenticated;
grant select, insert, update, delete on public.price_history to service_role;
