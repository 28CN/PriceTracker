-- pgTAP: trip_runs and trip_run_items (202612070003).
-- Authenticated users can only read their own rows; anon has no access; service_role writes.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(16);

select ok((select relrowsecurity from pg_class where oid = 'public.trip_runs'::regclass), 'RLS on trip_runs');
select ok((select relrowsecurity from pg_class where oid = 'public.trip_run_items'::regclass), 'RLS on trip_run_items');

select ok(not has_table_privilege('anon', 'public.trip_runs', 'select'), 'anon cannot read trip_runs');
select ok(not has_table_privilege('anon', 'public.trip_run_items', 'select'), 'anon cannot read trip_run_items');

select ok(has_table_privilege('authenticated', 'public.trip_runs', 'select'), 'authenticated can read own trip_runs');
select ok(not has_table_privilege('authenticated', 'public.trip_runs', 'insert'), 'authenticated cannot insert trip_runs');
select ok(not has_table_privilege('authenticated', 'public.trip_runs', 'update'), 'authenticated cannot update trip_runs');
select ok(not has_table_privilege('authenticated', 'public.trip_runs', 'delete'), 'authenticated cannot delete trip_runs');
select ok(not has_table_privilege('authenticated', 'public.trip_runs', 'truncate'), 'authenticated cannot truncate trip_runs');

select ok(has_table_privilege('authenticated', 'public.trip_run_items', 'select'), 'authenticated can read own trip_run_items');
select ok(not has_table_privilege('authenticated', 'public.trip_run_items', 'insert'), 'authenticated cannot insert trip_run_items');
select ok(not has_table_privilege('authenticated', 'public.trip_run_items', 'update'), 'authenticated cannot update trip_run_items');
select ok(not has_table_privilege('authenticated', 'public.trip_run_items', 'delete'), 'authenticated cannot delete trip_run_items');

select ok(has_table_privilege('service_role', 'public.trip_runs', 'select,insert,update,delete'), 'service_role manages trip_runs');
select ok(has_table_privilege('service_role', 'public.trip_run_items', 'select,insert,update,delete'), 'service_role manages trip_run_items');
select ok(
  not has_table_privilege('service_role', 'public.trip_runs', 'truncate')
  and not has_table_privilege('service_role', 'public.trip_run_items', 'truncate'),
  'service_role cannot truncate trip tables'
);

select * from finish();
rollback;
