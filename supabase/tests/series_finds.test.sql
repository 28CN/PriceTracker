-- pgTAP: series_finds RLS, privileges, and demo auto_add guard.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(13);

-- Table security & explicit grants
select ok((select relrowsecurity from pg_class where oid = 'public.series_finds'::regclass), 'RLS enabled on series_finds');
select ok(not has_table_privilege('anon', 'public.series_finds', 'select'), 'anon cannot read series_finds');
select ok(has_table_privilege('authenticated', 'public.series_finds', 'select'), 'authenticated can select series_finds (RLS filters rows)');
select ok(not has_table_privilege('authenticated', 'public.series_finds', 'insert'), 'authenticated cannot insert series_finds');
select ok(not has_table_privilege('authenticated', 'public.series_finds', 'update'), 'authenticated cannot update series_finds');
select ok(not has_table_privilege('authenticated', 'public.series_finds', 'delete'), 'authenticated cannot delete series_finds');
select ok(has_table_privilege('service_role', 'public.series_finds', 'select,insert,update,delete'), 'service_role can manage series_finds');

-- Seed two normal users and test rows as table owner
insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values
  ('00000000-0000-0000-0000-000000000000', '55555555-5555-4555-8555-555555555555', 'authenticated', 'authenticated',
   'alice-finds@users.invalid', '{"username":"alice-finds"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '66666666-6666-4666-8666-666666666666', 'authenticated', 'authenticated',
   'bob-finds@users.invalid', '{"username":"bob-finds"}', now(), now());

insert into public.deal_brand_prefs (user_id, brand_key, label, state, auto_add)
values
  ('55555555-5555-4555-8555-555555555555', 'hot wheels premium', 'Hot Wheels Premium', 'follow', false),
  ('55555555-5555-4555-8555-555555555555', 'matchbox moving parts', 'Matchbox Moving Parts', 'mute', false),
  ('d3300000-0000-4000-8000-00000000de30', 'hot wheels premium', 'Hot Wheels Premium', 'follow', false)
on conflict (user_id, brand_key) do update set state = excluded.state, auto_add = excluded.auto_add;

insert into public.series_finds (follow_key, retailer, url, name, price)
values
  ('hot wheels premium', 'Target', 'https://www.target.com.au/p/hot-wheels-premium-test/1', 'Hot Wheels Premium Car Culture Test', 8.00),
  ('matchbox moving parts', 'Target', 'https://www.target.com.au/p/matchbox-moving-parts-test/2', 'Matchbox Moving Parts Test', 5.00);

-- Alice sees only finds for keys she follows (not muted keys)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"55555555-5555-4555-8555-555555555555","role":"authenticated"}', true);

select is(
  (select array_agg(follow_key order by follow_key) from public.series_finds),
  array['hot wheels premium']::text[],
  'user sees only finds for keys they follow'
);

-- Authenticated cannot insert into series_finds
select throws_ok(
  $$insert into public.series_finds (follow_key, retailer, url, name) values ('hot wheels premium', 'Target', 'https://www.target.com.au/p/x/99', 'Injected')$$,
  '42501', null, 'authenticated cannot insert series_finds'
);

-- Normal user can turn auto_add on
select lives_ok(
  $$update public.deal_brand_prefs set auto_add = true where user_id = '55555555-5555-4555-8555-555555555555' and brand_key = 'hot wheels premium'$$,
  'normal user can update auto_add on own follow'
);

-- Bob follows nothing, so sees no finds
select set_config('request.jwt.claims', '{"sub":"66666666-6666-4666-8666-666666666666","role":"authenticated"}', true);
select is_empty($$select 1 from public.series_finds$$, 'user with no follows sees no finds');

-- Demo account cannot set auto_add (neither insert nor update)
select set_config('request.jwt.claims', '{"sub":"d3300000-0000-4000-8000-00000000de30","role":"authenticated"}', true);
select throws_ok(
  $$insert into public.deal_brand_prefs (user_id, brand_key, label, state, auto_add) values ('d3300000-0000-4000-8000-00000000de30', 'car culture', 'Car Culture', 'follow', true)$$,
  '42501', null, 'demo user cannot insert follow with auto_add'
);

update public.deal_brand_prefs
set auto_add = true
where user_id = 'd3300000-0000-4000-8000-00000000de30'
  and brand_key = 'hot wheels premium';

reset role;
select is(
  (select auto_add from public.deal_brand_prefs where user_id = 'd3300000-0000-4000-8000-00000000de30' and brand_key = 'hot wheels premium'),
  false,
  'demo user cannot enable auto_add via update'
);

select * from finish();
rollback;
