-- Security hardening (advisor findings, 29 Nov 2026). Re-runnable.

-- 1. New tables and sequences in public no longer give anon/authenticated
--    access by default. Every migration already grants explicitly; this makes
--    a forgotten RLS line fail closed instead of open.
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated;

-- 2. The price views are read-only summaries.
revoke insert, update, delete, truncate, references, trigger
  on public.price_link_daily, public.price_link_stats from anon, authenticated;

-- 3. Signed-in users may only mark their own events read.
revoke update on public.crawl_events from authenticated;
grant update (is_read) on public.crawl_events to authenticated;

-- 4. Helpers used only by signed-in policies or server code: not callable
--    by visitors through /rest/v1/rpc.
revoke execute on function public.owns_product(uuid) from public, anon;
revoke execute on function public.owns_category(uuid) from public, anon;
revoke execute on function public.is_admin() from public, anon;
revoke execute on function public.is_demo_user() from public, anon;
grant execute on function public.owns_product(uuid) to authenticated, service_role;
grant execute on function public.owns_category(uuid) to authenticated, service_role;
grant execute on function public.is_admin() to authenticated, service_role;
grant execute on function public.is_demo_user() to authenticated, service_role;

-- 5. Same quota logic, with an empty search_path and qualified names.
create or replace function public.consume_search_quota(
  p_user uuid,
  p_day_limit integer,
  p_month_limit integer,
  p_site_limit integer
) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'Australia/Sydney')::date;
  user_day integer;
  user_month integer;
  site_day integer;
begin
  perform pg_advisory_xact_lock(hashtext('consume_search_quota'));
  select coalesce(sum(calls), 0) into site_day from public.product_search_usage where day = today;
  select coalesce(sum(calls) filter (where day = today), 0),
         coalesce(sum(calls), 0)
    into user_day, user_month
    from public.product_search_usage
   where user_id = p_user and day >= date_trunc('month', today)::date;
  if user_day >= p_day_limit then return 'user_day'; end if;
  if user_month >= p_month_limit then return 'user_month'; end if;
  if site_day >= p_site_limit then return 'site_day'; end if;
  insert into public.product_search_usage (user_id, day, calls) values (p_user, today, 1)
  on conflict (user_id, day) do update set calls = public.product_search_usage.calls + 1;
  return 'ok';
end;
$$;

revoke all on function public.consume_search_quota(uuid, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_search_quota(uuid, integer, integer, integer) to service_role;

-- 6. Cover foreign keys (faster owner deletes and joins).
create index if not exists crawl_events_link_id_idx on public.crawl_events (link_id);
create index if not exists crawl_jobs_link_id_idx on public.crawl_jobs (link_id);
create index if not exists crawl_jobs_requested_by_idx on public.crawl_jobs (requested_by);
create index if not exists email_delivery_events_outbox_id_idx on public.email_delivery_events (outbox_id);
create index if not exists email_outbox_product_id_idx on public.email_outbox (product_id);
create index if not exists email_outbox_user_id_idx on public.email_outbox (user_id);
create index if not exists email_verification_tokens_user_id_idx on public.email_verification_tokens (user_id);
create index if not exists products_category_id_idx on public.products (category_id);
