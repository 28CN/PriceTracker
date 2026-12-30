-- Compact long-term daily summary of Perth FuelWatch prices (4 rows/day:
-- one per fuel type, ~1,460 rows/year). Keeps long-term price trends without
-- retaining raw station-level rows past fuel_prices' 14-day rolling window.
--
-- Visitors and signed-in users can read fuel_daily_summary; only the scheduled
-- fetcher (service_role) writes. Separate from append-only price_history.

create table if not exists public.fuel_daily_summary (
  day date not null,
  fuel_type smallint not null check (fuel_type in (1, 2, 4, 6)),
  low_cpl numeric(6,1) not null check (low_cpl > 0 and low_cpl < 1000),
  median_cpl numeric(6,1) not null check (median_cpl > 0 and median_cpl < 1000),
  high_cpl numeric(6,1) not null check (high_cpl > 0 and high_cpl < 1000),
  low_station_key text check (low_station_key is null or length(low_station_key) between 1 and 160),
  low_station_name text check (low_station_name is null or length(low_station_name) between 1 and 160),
  low_suburb text check (low_suburb is null or length(low_suburb) between 1 and 80),
  station_count integer not null check (station_count > 0),
  updated_at timestamptz not null default now(),
  primary key (day, fuel_type)
);

create index if not exists fuel_daily_summary_type_day_idx
  on public.fuel_daily_summary (fuel_type, day desc);

alter table public.fuel_daily_summary enable row level security;

drop policy if exists "fuel daily summary is public" on public.fuel_daily_summary;
create policy "fuel daily summary is public" on public.fuel_daily_summary
  for select to anon, authenticated using (true);

-- Explicit grants: read-only for clients, service_role writes, no TRUNCATE for anyone.
revoke all on public.fuel_daily_summary from public, anon, authenticated, service_role;

grant select on public.fuel_daily_summary to anon, authenticated;
grant select, insert, update, delete, references, trigger on public.fuel_daily_summary to service_role;
