-- Perth / WA FuelWatch prices for /fuel, from the official WA Government
-- FuelWatch public RSS feed (fuelwatch.wa.gov.au). Today's and tomorrow's
-- locked prices are cached here (rolling 14-day window; separate from
-- append-only price_history, which is never touched).
--
-- Visitors and signed-in users can read fuel_prices; only the scheduled
-- fetcher (service_role) writes. Refresh state and conditional GET validators
-- stay private to service_role. User suburb and fuel type preferences live in
-- the existing public.user_preferences table (key = 'fuel').

create table if not exists public.fuel_prices (
  day date not null,
  fuel_type smallint not null check (fuel_type in (1, 2, 4, 6)),
  station_key text not null check (length(station_key) between 1 and 160),
  brand text not null check (length(brand) between 1 and 80),
  trading_name text not null check (length(trading_name) between 1 and 160),
  address text not null check (length(address) between 1 and 240),
  suburb text not null check (length(suburb) between 1 and 80),
  lat double precision not null check (lat between -90 and 90),
  lon double precision not null check (lon between -180 and 180),
  price_cpl numeric(6,1) not null check (price_cpl > 0 and price_cpl < 1000),
  fetched_at timestamptz not null default now(),
  primary key (day, fuel_type, station_key)
);

create index if not exists fuel_prices_type_day_idx
  on public.fuel_prices (fuel_type, day desc);

-- One-row refresh clock and conditional GET validators, mirroring ozb_refresh_state.
create table if not exists public.fuel_refresh_state (
  id boolean primary key default true check (id),
  last_attempt_at timestamptz,
  last_ok_at timestamptz,
  last_dispatch_at timestamptz,
  last_morning_day date,
  last_tomorrow_day date,
  etags jsonb not null default '{}'::jsonb
);

insert into public.fuel_refresh_state (id) values (true) on conflict (id) do nothing;

alter table public.fuel_prices enable row level security;
alter table public.fuel_refresh_state enable row level security;

drop policy if exists "fuel prices are public" on public.fuel_prices;
create policy "fuel prices are public" on public.fuel_prices
  for select to anon, authenticated using (true);

-- Explicit grants: read-only for clients on fuel_prices, private refresh state,
-- service_role writes, and no TRUNCATE for anyone.
revoke all on public.fuel_prices from public, anon, authenticated, service_role;
revoke all on public.fuel_refresh_state from public, anon, authenticated, service_role;

grant select on public.fuel_prices to anon, authenticated;
grant select, insert, update, delete, references, trigger on public.fuel_prices to service_role;
grant select, insert, update on public.fuel_refresh_state to service_role;
