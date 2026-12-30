-- pgTAP: Perth fuel daily summary (202612300001_fuel_daily_summary.sql).
-- Read-only for anon/authenticated, writable only by service_role, no TRUNCATE.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(11);

select ok((select relrowsecurity from pg_class where oid = 'public.fuel_daily_summary'::regclass), 'RLS enabled on fuel_daily_summary');

select ok(has_table_privilege('anon', 'public.fuel_daily_summary', 'select'), 'anon can read fuel_daily_summary');
select ok(has_table_privilege('authenticated', 'public.fuel_daily_summary', 'select'), 'authenticated can read fuel_daily_summary');
select ok(not has_table_privilege('anon', 'public.fuel_daily_summary', 'insert'), 'anon cannot insert fuel_daily_summary');
select ok(not has_table_privilege('authenticated', 'public.fuel_daily_summary', 'insert,update,delete'), 'authenticated is read-only on fuel_daily_summary');
select ok(not has_table_privilege('authenticated', 'public.fuel_daily_summary', 'truncate'), 'authenticated cannot truncate fuel_daily_summary');
select ok(has_table_privilege('service_role', 'public.fuel_daily_summary', 'select,insert,update,delete'), 'service_role can maintain fuel_daily_summary');
select ok(not has_table_privilege('service_role', 'public.fuel_daily_summary', 'truncate'), 'service_role cannot truncate fuel_daily_summary');

-- Service role can write a valid row and clients can read it.
insert into public.fuel_daily_summary (
  day, fuel_type, low_cpl, median_cpl, high_cpl,
  low_station_key, low_station_name, low_suburb, station_count
)
values (
  '2026-12-30', 1, 179.9, 189.9, 219.9,
  'costco-perth-airport|perth-airport|142-dunreath-dr', 'Costco Perth Airport', 'Perth Airport', 240
);

set local role authenticated;
select is(
  (select count(*)::int from public.fuel_daily_summary where day = '2026-12-30' and fuel_type = 1),
  1, 'authenticated sees inserted fuel_daily_summary row');
reset role;

-- Reject unknown fuel_type code and zero station_count via check constraints.
select throws_ok(
  $$insert into public.fuel_daily_summary (day, fuel_type, low_cpl, median_cpl, high_cpl, station_count)
    values ('2026-12-30', 99, 179.9, 189.9, 219.9, 10)$$,
  '23514', null, 'unknown fuel_type is rejected');

select throws_ok(
  $$insert into public.fuel_daily_summary (day, fuel_type, low_cpl, median_cpl, high_cpl, station_count)
    values ('2026-12-30', 2, 179.9, 189.9, 219.9, 0)$$,
  '23514', null, 'non-positive station_count is rejected');

select * from finish();
rollback;
