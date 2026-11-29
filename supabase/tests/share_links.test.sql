-- pgTAP: private share links (202611290004).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(5);
select ok((select relrowsecurity from pg_class where oid = 'public.share_links'::regclass), 'RLS on share_links');
select ok(not has_table_privilege('anon', 'public.share_links', 'select'), 'anon cannot read share links');
select ok(not has_table_privilege('authenticated', 'public.share_links', 'insert,update,delete'), 'users cannot write share links directly');
select ok(has_table_privilege('authenticated', 'public.share_links', 'select'), 'users can read their own share links');
select ok(has_table_privilege('service_role', 'public.share_links', 'select,insert,update,delete'), 'server manages share links');
select * from finish();
rollback;
