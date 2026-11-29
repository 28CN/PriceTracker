-- Shop links and product images must be web addresses. The app already checks
-- this, but signed-in users can also write through the REST API directly, and
-- a javascript: link would run on a public watchlist. Re-runnable.

alter table public.tracked_links drop constraint if exists tracked_links_url_web;
alter table public.tracked_links
  add constraint tracked_links_url_web
  check (url ~* '^https?://[^[:space:]]+$' and length(url) <= 2048);

alter table public.products drop constraint if exists products_image_url_web;
alter table public.products
  add constraint products_image_url_web
  check (
    image_url is null
    or (image_url ~* '^(https?://|/[^/\\])[^[:space:]]*$' and length(image_url) <= 2048)
  );
