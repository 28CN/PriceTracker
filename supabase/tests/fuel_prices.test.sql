-- pgTAP: Perth FuelWatch prices (202612070002_fuel_prices.sql).
-- fuel_prices is read-only for anon/authenticated and writable only by service_role;
-- fuel_refresh_state stays private to service_role; nobody has TRUNCATE.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(14);

select ok((select relrowsecurity from pg_class where oid = 'public.fuel_prices'::regclass), 'RLS enabled on fuel_prices');
select ok((select relrowsecurity from pg_class where oid = 'public.fuel_refresh_state'::regclass), 'RLS enabled on fuel_refresh_state');

select ok(has_table_privilege('anon', 'public.fuel_prices', 'select'), 'anon can read fuel_prices');
select ok(has_table_privilege('authenticated', 'public.fuel_prices', 'select'), 'authenticated can read fuel_prices');
select ok(not has_table_privilege('anon', 'public.fuel_prices', 'insert'), 'anon cannot insert fuel_prices');
select ok(not has_table_privilege('authenticated', 'public.fuel_prices', 'insert,update,delete'), 'authenticated is read-only on fuel_prices');
select ok(not has_table_privilege('authenticated', 'public.fuel_prices', 'truncate'), 'authenticated cannot truncate fuel_prices');
select ok(has_table_privilege('service_role', 'public.fuel_prices', 'select,insert,update,delete'), 'service_role can maintain fuel_prices');
select ok(not has_table_privilege('service_role', 'public.fuel_prices', 'truncate'), 'service_role cannot truncate fuel_prices');

select ok(not has_table_privilege('anon', 'public.fuel_refresh_state', 'select'), 'anon cannot read fuel_refresh_state');
select ok(not has_table_privilege('authenticated', 'public.fuel_refresh_state', 'select,update'), 'authenticated cannot access fuel_refresh_state');
select ok(has_table_privilege('service_role', 'public.fuel_refresh_state', 'select,insert,update'), 'service_role can read and update fuel_refresh_state');

-- Service role can write a valid row and clients can read it.
insert into public.fuel_prices (day, fuel_type, station_key, brand, trading_name, address, suburb, lat, lon, price_cpl)
values ('2026-12-07', 1, 'ampol-como|247-canning-hwy', 'Ampol', 'Ampol Como', '247 Canning Hwy', 'Como', -31.9945, 115.8627, 171.9);

set local role authenticated;
select is(
  (select count(*)::int from public.fuel_prices where station_key = 'ampol-como|247-canning-hwy'),
  1, 'authenticated sees inserted fuel_prices row');
reset role;

-- Reject unknown fuel type code via check constraint.
select throws_ok(
  $$insert into public.fuel_prices (day, fuel_type, station_key, brand, trading_name, address, suburb, lat, lon, price_cpl)
    values ('2026-12-07', 99, 'bad-fuel', 'Ampol', 'Ampol Como', '247 Canning Hwy', 'Como', -31.9945, 115.8627, 171.9)$$,
  '23514', null, 'unknown fuel_type is rejected');

select * from finish();
rollback;
