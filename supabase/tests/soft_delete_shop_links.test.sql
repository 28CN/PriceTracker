-- pgTAP: soft-deleted shop links keep price_history (202612140003).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(9);
select has_column('public', 'tracked_links', 'removed_at', 'tracked_links has removed_at');
select col_type_is('public', 'tracked_links', 'removed_at', 'timestamp with time zone', 'removed_at is timestamptz');
select is((select confdeltype::text from pg_constraint where conname = 'price_history_link_id_fkey' and conrelid = 'public.price_history'::regclass), 'r', 'price_history.link_id is ON DELETE RESTRICT');
select is((select confdeltype::text from pg_constraint where conname = 'tracked_links_product_id_fkey' and conrelid = 'public.tracked_links'::regclass), 'n', 'tracked_links.product_id is ON DELETE SET NULL');
select ok((select relrowsecurity from pg_class where oid = 'public.tracked_links'::regclass), 'RLS stays enabled on tracked_links');
select ok(has_table_privilege('authenticated', 'public.tracked_links', 'update'), 'owners can update (soft-remove/restore) their links');
select ok(has_table_privilege('anon', 'public.tracked_links', 'select'), 'anon can read visible links');

-- Behaviour: deleting a link that has history is refused; deleting its product keeps the link and history.
insert into public.products (id, name) values ('00000000-0000-4000-8000-00000000f001', 'pgtap soft delete');
insert into public.tracked_links (id, product_id, retailer, url) values ('00000000-0000-4000-8000-00000000f002', '00000000-0000-4000-8000-00000000f001', 'Coles', 'https://www.coles.com.au/product/pgtap');
insert into public.price_history (link_id, price) values ('00000000-0000-4000-8000-00000000f002', 3.5);
select throws_ok($$delete from public.tracked_links where id = '00000000-0000-4000-8000-00000000f002'$$, '23503', null, 'hard-deleting a link with history is refused');
delete from public.products where id = '00000000-0000-4000-8000-00000000f001';
select is((select count(*)::int from public.price_history where link_id = '00000000-0000-4000-8000-00000000f002'), 1, 'deleting the product keeps the price history');
select * from finish();
rollback;
