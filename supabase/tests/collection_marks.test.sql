-- pgTAP: collection_marks (202612060002).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(6);
select ok((select relrowsecurity from pg_class where oid = 'public.collection_marks'::regclass), 'RLS on collection_marks');
select ok(not has_table_privilege('anon', 'public.collection_marks', 'select'), 'anon cannot read collection_marks');
select ok(has_table_privilege('authenticated', 'public.collection_marks', 'select,insert,update,delete'), 'users can read, add, update and delete their own');
select ok(not has_table_privilege('authenticated', 'public.collection_marks', 'truncate'), 'users cannot truncate collection_marks');
select ok(has_table_privilege('service_role', 'public.collection_marks', 'select,insert,update,delete'), 'server has full access');
select ok((select count(*) from pg_policies where schemaname='public' and tablename='collection_marks' and permissive='RESTRICTIVE') = 3, 'demo users blocked from insert, update and delete');
select * from finish();
rollback;
