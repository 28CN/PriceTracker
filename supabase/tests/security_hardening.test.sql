-- pgTAP: security hardening (202611290001).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(10);

select ok(not has_function_privilege('anon', 'public.owns_product(uuid)', 'execute'), 'anon cannot call owns_product');
select ok(not has_function_privilege('anon', 'public.owns_category(uuid)', 'execute'), 'anon cannot call owns_category');
select ok(not has_function_privilege('anon', 'public.is_admin()', 'execute'), 'anon cannot call is_admin');
select ok(not has_function_privilege('anon', 'public.is_demo_user()', 'execute'), 'anon cannot call is_demo_user');
select ok(has_function_privilege('authenticated', 'public.owns_product(uuid)', 'execute'), 'signed-in policies can still call owns_product');
select ok(not has_table_privilege('authenticated', 'public.price_link_daily', 'insert,update,delete'), 'price_link_daily is read-only');
select ok(not has_table_privilege('authenticated', 'public.price_link_stats', 'insert,update,delete'), 'price_link_stats is read-only');
select ok(not has_table_privilege('authenticated', 'public.crawl_events', 'update'), 'no table-wide update on crawl_events');
select ok(has_column_privilege('authenticated', 'public.crawl_events', 'is_read', 'update'), 'users can mark events read');
select is(
  (select proconfig from pg_proc where oid = 'public.consume_search_quota(uuid,integer,integer,integer)'::regprocedure),
  array['search_path=""'], 'consume_search_quota has an empty search_path');

select * from finish();
rollback;
