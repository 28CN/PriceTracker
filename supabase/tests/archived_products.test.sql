-- pgTAP: archived_products (202612140002).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(11);
select ok((select relrowsecurity from pg_class where oid = 'public.archived_products'::regclass), 'RLS on archived_products');
select ok(has_table_privilege('anon', 'public.archived_products', 'select'), 'anon can read archived state (RLS limits it to visible products)');
select ok(not has_table_privilege('anon', 'public.archived_products', 'insert'), 'anon cannot archive products');
select ok(has_table_privilege('authenticated', 'public.archived_products', 'select,insert,delete'), 'users can read, archive and unarchive their own products');
select ok(not has_table_privilege('authenticated', 'public.archived_products', 'update'), 'users cannot update archived_products in place');
select ok(not has_table_privilege('authenticated', 'public.archived_products', 'truncate'), 'users cannot truncate archived_products');
select ok(has_table_privilege('service_role', 'public.archived_products', 'select,insert,update,delete'), 'server has full DML access');
select ok(not has_table_privilege('service_role', 'public.archived_products', 'truncate'), 'service_role cannot truncate archived_products');
select ok((select count(*) from pg_policies where schemaname='public' and tablename='archived_products' and permissive='RESTRICTIVE') = 2, 'demo users blocked from insert and delete');
select ok((select count(*) from pg_policies where schemaname='public' and tablename='archived_products' and permissive='PERMISSIVE') = 4, 'owner select, insert and delete plus visitor read policies present');
select ok((select count(*) from pg_policies where schemaname='public' and tablename='archived_products' and policyname='visitors read archived state of visible products') = 1, 'visitors can read archived state of visible products');
select * from finish();
rollback;
