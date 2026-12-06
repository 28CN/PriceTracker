-- pgTAP: fx_rates is readable by anon and authenticated, writable only by service_role.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(15);

select ok((select relrowsecurity from pg_class where oid = 'public.fx_rates'::regclass), 'RLS on fx_rates');
select ok(has_table_privilege('anon', 'public.fx_rates', 'select'), 'anon can read fx_rates');
select ok(has_table_privilege('authenticated', 'public.fx_rates', 'select'), 'authenticated can read fx_rates');
select ok(not has_table_privilege('anon', 'public.fx_rates', 'insert'), 'anon cannot insert fx_rates');
select ok(not has_table_privilege('anon', 'public.fx_rates', 'update'), 'anon cannot update fx_rates');
select ok(not has_table_privilege('anon', 'public.fx_rates', 'delete'), 'anon cannot delete fx_rates');
select ok(not has_table_privilege('authenticated', 'public.fx_rates', 'insert'), 'authenticated cannot insert fx_rates');
select ok(not has_table_privilege('authenticated', 'public.fx_rates', 'update'), 'authenticated cannot update fx_rates');
select ok(not has_table_privilege('authenticated', 'public.fx_rates', 'delete'), 'authenticated cannot delete fx_rates');
select ok(has_table_privilege('service_role', 'public.fx_rates', 'select,insert,update'), 'service_role can read and upsert fx_rates');
select ok(not has_table_privilege('service_role', 'public.fx_rates', 'truncate'), 'service_role cannot truncate fx_rates');

insert into public.fx_rates (pair, rate, as_of, source)
values ('AUD_CNY', 4.651200, '2026-12-06', 'ECB')
on conflict (pair) do update
  set rate = excluded.rate,
      as_of = excluded.as_of,
      source = excluded.source,
      fetched_at = now();

set local role anon;
select is((select count(*)::int from public.fx_rates where pair = 'AUD_CNY'), 1, 'anon reads AUD_CNY rate');
reset role;

set local role authenticated;
select is((select count(*)::int from public.fx_rates where pair = 'AUD_CNY'), 1, 'authenticated reads AUD_CNY rate');
reset role;

select throws_ok(
  $$insert into public.fx_rates (pair, rate, as_of, source)
    values ('USD_CNY', 7.200000, '2026-12-06', 'ECB')$$,
  '23514', null, 'only AUD_CNY pair is allowed');

select throws_ok(
  $$update public.fx_rates set rate = 0 where pair = 'AUD_CNY'$$,
  '23514', null, 'rate must be positive');

select * from finish();
rollback;
