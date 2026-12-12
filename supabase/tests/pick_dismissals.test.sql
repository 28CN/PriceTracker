-- pgTAP: pick_dismissals (202612120001).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(8);
select ok((select relrowsecurity from pg_class where oid = 'public.pick_dismissals'::regclass), 'RLS on pick_dismissals');
select ok(not has_table_privilege('anon', 'public.pick_dismissals', 'select'), 'anon cannot read pick_dismissals');
select ok(has_table_privilege('authenticated', 'public.pick_dismissals', 'select,insert,delete'), 'users can read, add and delete their own dismissals');
select ok(not has_table_privilege('authenticated', 'public.pick_dismissals', 'update'), 'users cannot update pick_dismissals in place');
select ok(not has_table_privilege('authenticated', 'public.pick_dismissals', 'truncate'), 'users cannot truncate pick_dismissals');
select ok(has_table_privilege('service_role', 'public.pick_dismissals', 'select,insert,update,delete'), 'server has full DML access');
select ok(not has_table_privilege('service_role', 'public.pick_dismissals', 'truncate'), 'service_role cannot truncate pick_dismissals');
select ok((select count(*) from pg_policies where schemaname='public' and tablename='pick_dismissals' and permissive='RESTRICTIVE') = 2, 'demo users blocked from insert and delete');
select * from finish();
rollback;
