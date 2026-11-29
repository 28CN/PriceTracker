-- Daily series/keyword shop finds and per-follow auto-add toggle.
-- Re-runnable; explicit grants only (default privileges are revoked).

alter table public.deal_brand_prefs
  add column if not exists auto_add boolean not null default false;

create table if not exists public.series_finds (
  id uuid primary key default gen_random_uuid(),
  follow_key text not null check (follow_key ~ '^[a-z0-9 ]{1,40}$'),
  retailer text not null check (char_length(retailer) <= 40),
  url text not null check (url ~ '^https://' and char_length(url) <= 2000),
  name text not null check (char_length(name) between 1 and 200),
  image_url text check (image_url is null or (image_url ~ '^https://' and char_length(image_url) <= 2000)),
  price numeric check (price is null or price >= 0),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (follow_key, url)
);

create index if not exists series_finds_follow_first_seen_idx
  on public.series_finds (follow_key, first_seen_at desc);

alter table public.series_finds enable row level security;

drop policy if exists "users read finds for followed keys" on public.series_finds;
create policy "users read finds for followed keys" on public.series_finds
  for select to authenticated
  using (
    exists (
      select 1
      from public.deal_brand_prefs p
      where p.user_id = (select auth.uid())
        and p.state = 'follow'
        and p.brand_key = series_finds.follow_key
    )
  );

revoke all on public.series_finds from public, anon, authenticated, service_role;
grant select on public.series_finds to authenticated;
grant select, insert, update, delete on public.series_finds to service_role;
