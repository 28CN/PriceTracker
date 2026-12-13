-- pgTAP: extension_tokens (202612140001).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(10);
select ok((select relrowsecurity from pg_class where oid = 'public.extension_tokens'::regclass), 'RLS on extension_tokens');
select ok(not has_table_privilege('anon', 'public.extension_tokens', 'select'), 'anon cannot read extension_tokens');
select ok(has_table_privilege('authenticated', 'public.extension_tokens', 'select,update'), 'users can read and revoke their own extension tokens');
select ok(not has_table_privilege('authenticated', 'public.extension_tokens', 'insert'), 'users cannot insert extension_tokens directly');
select ok(not has_table_privilege('authenticated', 'public.extension_tokens', 'delete'), 'users cannot delete extension_tokens directly');
select ok(not has_table_privilege('authenticated', 'public.extension_tokens', 'truncate'), 'users cannot truncate extension_tokens');
select ok(has_table_privilege('service_role', 'public.extension_tokens', 'select,insert,update,delete'), 'server has full DML access');
select ok(not has_table_privilege('service_role', 'public.extension_tokens', 'truncate'), 'service_role cannot truncate extension_tokens');
select ok((select count(*) from pg_policies where schemaname='public' and tablename='extension_tokens' and permissive='PERMISSIVE') = 2, 'authenticated select and update policies exist');
select ok((select count(*) from pg_policies where schemaname='public' and tablename='extension_tokens' and permissive='RESTRICTIVE') = 1, 'demo users blocked from updating extension_tokens');
select * from finish();
rollback;
