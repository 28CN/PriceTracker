-- Cached AUD -> CNY reference exchange rate for the optional AUD / ~RMB display toggle.
-- Read-only reference data for visitors and signed-in users; only service_role writes
-- via the scheduled daily refresh. Re-runnable.
create table if not exists public.fx_rates (
  pair text primary key check (pair = 'AUD_CNY'),
  rate numeric(10,6) not null check (rate > 0),
  as_of date not null,
  source text not null check (length(source) between 1 and 40),
  fetched_at timestamptz not null default now()
);

alter table public.fx_rates enable row level security;

drop policy if exists "fx rates are public" on public.fx_rates;
create policy "fx rates are public" on public.fx_rates
  for select to anon, authenticated
  using (true);

-- Explicit grants (no TRUNCATE for anyone), consistent with 202610290012.
-- Authenticated and anon users can only read; only service_role writes.
revoke all on public.fx_rates from public, anon, authenticated, service_role;
grant select on public.fx_rates to anon, authenticated;
grant select, insert, update on public.fx_rates to service_role;
