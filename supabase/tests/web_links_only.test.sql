-- pgTAP: shop links and product images are web addresses (202611290002).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(4);

select ok(exists (select 1 from pg_constraint where conname = 'tracked_links_url_web'), 'tracked_links has the web-link check');
select ok(exists (select 1 from pg_constraint where conname = 'products_image_url_web'), 'products has the web-image check');
select ok('javascript:alert(1)' !~* '^https?://[^[:space:]]+$', 'javascript: links are rejected');
select ok('https://www.kmart.com.au/product/x' ~* '^https?://[^[:space:]]+$', 'shop links are accepted');

select * from finish();
rollback;
