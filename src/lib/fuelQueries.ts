import type { SupabaseClient } from '@supabase/supabase-js';

import { PERTH_CYCLE_SAMPLE_BOX } from '@/lib/fuelCycle';

/** Matches PostgREST / Supabase max_rows = 1000 so every page returns in full. */
export const FUEL_PAGE_SIZE = 1000;
export const FUEL_PRICES_MAX_ROWS = 8000;
export const FUEL_HISTORY_MAX_ROWS = 4000;

export type RawFuelRow = {
  day: string;
  fuel_type: number;
  station_key: string;
  brand: string;
  trading_name: string;
  address: string;
  suburb: string;
  lat: number;
  lon: number;
  price_cpl: number | string;
  fetched_at: string;
};

export type RawHistoryRow = {
  day: string;
  fuel_type: number;
  price_cpl: number | string;
};

export type RawDailySummaryRow = {
  day: string;
  fuel_type: number;
  low_cpl: number | string;
  median_cpl: number | string;
  high_cpl: number | string;
  station_count: number;
};

export type FuelQueryResult<T> = {
  data: T[];
  error: { message: string } | null;
};

type PagedResponse<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

export async function fetchAllPagedRows<T>(
  fetchPage: (from: number, to: number) => PagedResponse<T>,
  options?: { pageSize?: number; maxRows?: number }
): Promise<FuelQueryResult<T>> {
  const pageSize = options?.pageSize ?? FUEL_PAGE_SIZE;
  const maxRows = options?.maxRows ?? FUEL_PRICES_MAX_ROWS;
  const rows: T[] = [];

  for (let offset = 0; offset < maxRows; offset += pageSize) {
    const to = Math.min(offset + pageSize, maxRows) - 1;
    const { data, error } = await fetchPage(offset, to);
    if (error) return { data: [], error };
    const page = data ?? [];
    rows.push(...page);
    if (page.length < pageSize) break;
  }

  return { data: rows, error: null };
}

export async function fetchFuelPriceRows(
  supabase: Pick<SupabaseClient, 'from'>,
  days: readonly string[],
  options?: { pageSize?: number; maxRows?: number }
): Promise<FuelQueryResult<RawFuelRow>> {
  return fetchAllPagedRows<RawFuelRow>(
    (from, to) =>
      supabase
        .from('fuel_prices')
        .select('day, fuel_type, station_key, brand, trading_name, address, suburb, lat, lon, price_cpl, fetched_at')
        .in('day', [...days])
        .order('price_cpl', { ascending: true })
        .order('day', { ascending: true })
        .order('fuel_type', { ascending: true })
        .order('station_key', { ascending: true })
        .range(from, to),
    {
      pageSize: options?.pageSize ?? FUEL_PAGE_SIZE,
      maxRows: options?.maxRows ?? FUEL_PRICES_MAX_ROWS
    }
  );
}

export async function fetchFuelHistoryRows(
  supabase: Pick<SupabaseClient, 'from'>,
  fromDay: string,
  toDay: string,
  options?: { pageSize?: number; maxRows?: number }
): Promise<FuelQueryResult<RawHistoryRow>> {
  return fetchAllPagedRows<RawHistoryRow>(
    (from, to) =>
      supabase
        .from('fuel_prices')
        .select('day, fuel_type, price_cpl')
        .gte('day', fromDay)
        .lte('day', toDay)
        .gte('lat', PERTH_CYCLE_SAMPLE_BOX.minLat)
        .lte('lat', PERTH_CYCLE_SAMPLE_BOX.maxLat)
        .gte('lon', PERTH_CYCLE_SAMPLE_BOX.minLon)
        .lte('lon', PERTH_CYCLE_SAMPLE_BOX.maxLon)
        .order('day', { ascending: false })
        .order('fuel_type', { ascending: true })
        .order('station_key', { ascending: true })
        .range(from, to),
    {
      pageSize: options?.pageSize ?? FUEL_PAGE_SIZE,
      maxRows: options?.maxRows ?? FUEL_HISTORY_MAX_ROWS
    }
  );
}

export async function fetchFuelDailySummaries(
  supabase: Pick<SupabaseClient, 'from'>,
  fromDay: string,
  toDay: string
): Promise<FuelQueryResult<RawDailySummaryRow>> {
  const { data, error } = await supabase
    .from('fuel_daily_summary')
    .select('day, fuel_type, low_cpl, median_cpl, high_cpl, station_count')
    .gte('day', fromDay)
    .lte('day', toDay)
    .order('fuel_type', { ascending: true })
    .order('day', { ascending: true });
  if (error) return { data: [], error };
  return { data: (data as RawDailySummaryRow[] | null) ?? [], error: null };
}
