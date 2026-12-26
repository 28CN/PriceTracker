import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';

import {
  FUEL_PAGE_SIZE,
  fetchAllPagedRows,
  fetchFuelHistoryRows,
  fetchFuelPriceRows,
  type RawFuelRow,
  type RawHistoryRow
} from '@/lib/fuelQueries';

type QueryError = { message: string } | null;

/**
 * Minimal Supabase query builder stand-in that enforces PostgREST's
 * 1000-row response cap and records every range/order operation.
 */
function fakeFuelDb<T>(
  rows: T[],
  options?: {
    cap?: number;
    failOnPage?: number;
    errorMessage?: string;
  }
) {
  const cap = options?.cap ?? 1000;
  const ranges: Array<[number, number]> = [];
  const orders: Array<Array<[string, boolean]>> = [];
  let pageCalls = 0;

  const from = () => {
    let rangeFrom = 0;
    let rangeTo = rows.length - 1;
    const queryOrders: Array<[string, boolean]> = [];
    orders.push(queryOrders);
    const builder: Record<string, unknown> = {};

    for (const op of ['select', 'in', 'gte', 'lte']) {
      builder[op] = () => builder;
    }
    builder.order = (column: string, opts?: { ascending?: boolean }) => {
      queryOrders.push([column, opts?.ascending ?? true]);
      return builder;
    };
    builder.range = (fromIdx: number, toIdx: number) => {
      rangeFrom = fromIdx;
      rangeTo = toIdx;
      ranges.push([fromIdx, toIdx]);
      return builder;
    };
    builder.then = (
      resolve: (value: { data: T[]; error: QueryError }) => unknown,
      reject: (reason: unknown) => unknown
    ) => {
      pageCalls += 1;
      if (options?.failOnPage === pageCalls) {
        return Promise.resolve({
          data: [],
          error: { message: options.errorMessage ?? 'boom' }
        }).then(resolve, reject);
      }
      const end = Math.min(rangeTo + 1, rangeFrom + cap);
      return Promise.resolve({ data: rows.slice(rangeFrom, end), error: null }).then(resolve, reject);
    };

    return builder;
  };

  return { supabase: { from } as unknown as Pick<SupabaseClient, 'from'>, ranges, orders };
}

function makePriceRow(index: number, fuelType: number, priceCpl: number): RawFuelRow {
  return {
    day: '2026-12-26',
    fuel_type: fuelType,
    station_key: `station-${index}`,
    brand: 'Test',
    trading_name: `Station ${index}`,
    address: '1 Main St',
    suburb: 'Perth',
    lat: -31.95,
    lon: 115.86,
    price_cpl: priceCpl,
    fetched_at: '2026-12-26T00:00:00.000Z'
  };
}

describe('fetchAllPagedRows', () => {
  it('pages past a 1000-row cap until a short page is returned', async () => {
    const source = Array.from({ length: 2350 }, (_, i) => i);
    const requested: Array<[number, number]> = [];

    const result = await fetchAllPagedRows(async (from, to) => {
      requested.push([from, to]);
      return { data: source.slice(from, Math.min(to + 1, from + 1000)), error: null };
    });

    expect(result.error).toBeNull();
    expect(result.data).toHaveLength(2350);
    expect(result.data[0]).toBe(0);
    expect(result.data[2349]).toBe(2349);
    expect(requested).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999]
    ]);
  });

  it('stops at maxRows even if every page is full', async () => {
    const requested: Array<[number, number]> = [];
    const result = await fetchAllPagedRows(
      async (from, to) => {
        requested.push([from, to]);
        return { data: Array.from({ length: to - from + 1 }, (_, i) => from + i), error: null };
      },
      { pageSize: 1000, maxRows: 2500 }
    );

    expect(result.error).toBeNull();
    expect(result.data).toHaveLength(2500);
    expect(requested).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2499]
    ]);
  });
});

describe('fetchFuelPriceRows', () => {
  it('returns dearer diesel and 98 RON rows beyond the first 1000 rows under a 1000-row cap', async () => {
    const ulpRows = Array.from({ length: 860 }, (_, i) => makePriceRow(i, 1, 176.7 + i * 0.01));
    const pulp95Rows = Array.from({ length: 119 }, (_, i) => makePriceRow(1000 + i, 2, 195 + i * 0.02));
    const ron98Rows = Array.from({ length: 120 }, (_, i) => makePriceRow(2000 + i, 6, 205 + i * 0.03));
    const dieselRows = Array.from({ length: 200 }, (_, i) => makePriceRow(3000 + i, 4, 215.3 + i * 0.05));
    const allRows = [...ulpRows, ...pulp95Rows, ...ron98Rows, ...dieselRows];

    const { supabase, ranges, orders } = fakeFuelDb(allRows, { cap: 1000 });
    const result = await fetchFuelPriceRows(supabase, ['2026-12-26', '2026-12-27']);

    expect(result.error).toBeNull();
    expect(result.data).toHaveLength(allRows.length);
    expect(result.data.filter((row) => row.fuel_type === 4)).toHaveLength(200);
    expect(result.data.filter((row) => row.fuel_type === 6)).toHaveLength(120);
    expect(ranges).toEqual([
      [0, FUEL_PAGE_SIZE - 1],
      [FUEL_PAGE_SIZE, FUEL_PAGE_SIZE * 2 - 1]
    ]);
    expect(orders).toEqual([
      [
        ['price_cpl', true],
        ['day', true],
        ['fuel_type', true],
        ['station_key', true]
      ],
      [
        ['price_cpl', true],
        ['day', true],
        ['fuel_type', true],
        ['station_key', true]
      ]
    ]);
  });

  it('returns an error and empty data when a later page fails', async () => {
    const allRows = Array.from({ length: 1500 }, (_, i) => makePriceRow(i, 4, 215.3));
    const { supabase } = fakeFuelDb(allRows, { cap: 1000, failOnPage: 2, errorMessage: 'db down' });

    const result = await fetchFuelPriceRows(supabase, ['2026-12-26', '2026-12-27']);

    expect(result.data).toEqual([]);
    expect(result.error).toEqual({ message: 'db down' });
  });
});

describe('fetchFuelHistoryRows', () => {
  it('pages history rows with a stable primary-key tie-breaker', async () => {
    const historyRows: RawHistoryRow[] = Array.from({ length: 1200 }, (_, i) => ({
      day: '2026-12-26',
      fuel_type: 4,
      price_cpl: 215.3 + (i % 10)
    }));

    const { supabase, ranges, orders } = fakeFuelDb(historyRows, { cap: 1000 });
    const result = await fetchFuelHistoryRows(supabase, '2026-12-13', '2026-12-26');

    expect(result.error).toBeNull();
    expect(result.data).toHaveLength(1200);
    expect(ranges).toEqual([
      [0, 999],
      [1000, 1999]
    ]);
    expect(orders).toEqual([
      [
        ['day', false],
        ['fuel_type', true],
        ['station_key', true]
      ],
      [
        ['day', false],
        ['fuel_type', true],
        ['station_key', true]
      ]
    ]);
  });
});
