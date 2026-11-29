-- Pack size seen on the shop page, to flag shrinkflation (same price, smaller
-- pack). Written by the crawler (service role). Re-runnable; no data removed.
alter table public.tracked_links add column if not exists pack_size text;
alter table public.tracked_links add column if not exists previous_pack_size text;
alter table public.tracked_links add column if not exists pack_size_changed_at timestamptz;

alter table public.tracked_links drop constraint if exists tracked_links_pack_size_len;
alter table public.tracked_links
  add constraint tracked_links_pack_size_len
  check (
    (pack_size is null or length(pack_size) <= 40)
    and (previous_pack_size is null or length(previous_pack_size) <= 40)
  );

-- Existing table grants already cover new columns (RLS unchanged):
-- anon/authenticated read rows they may see; service_role writes.
grant select on public.tracked_links to anon, authenticated;
grant select, insert, update, delete on public.tracked_links to service_role;
