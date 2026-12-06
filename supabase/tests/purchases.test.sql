-- pgTAP: purchases (202612060001).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(6);
select ok((select relrowsecurity from pg_class where oid = 'public.purchases'::regclass), 'RLS on purchases');
select ok(not has_table_privilege('anon', 'public.purchases', 'select'), 'anon cannot read purchases');
select ok(has_table_privilege('authenticated', 'public.purchases', 'select,insert,delete'), 'users can read, add and delete their own');
select ok(not has_table_privilege('authenticated', 'public.purchases', 'update'), 'users cannot edit rows in place');
select ok(has_table_privilege('service_role', 'public.purchases', 'select,insert,update,delete'), 'server has full access');
select ok((select count(*) from pg_policies where schemaname='public' and tablename='purchases' and permissive='RESTRICTIVE') = 2, 'demo users blocked from insert and delete');
select * from finish();
rollback;
