import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';

import { PAGE_SIZE } from '@/lib/priceInsight';
import type { DailyPriceRow } from '@/lib/sparkline';
import {
  loadProductDailyForDeals,
  loadProductDailyForWorthALook,
  type ProductDailyRow
} from '@/lib/watchData';

type QueryError = { message: string } | null;

/**
 * Minimal Supabase query builder stand-in that caps each response at 1000 rows,
 * honours `.range(from, to)`, and records every table/select/filter/order/range call.
 */
function fakeDailyDb<T>(
  rows: T[],
  options?: {
    cap?: number;
    failOnPage?: number;
    errorMessage?: string;
  }
) {
  const cap = options?.cap ?? PAGE_SIZE;
  const tables: string[] = [];
  const selects: string[] = [];
  const ins: Array<[string, unknown[]]> = [];
  const gtes: Array<[string, unknown]> = [];
  const orders: Array<Array<[string, boolean]>> = [];
  const ranges: Array<[number, number]> = [];
  let pageCalls = 0;

  const from = (table: string) => {
    tables.push(table);
    let rangeFrom = 0;
    let rangeTo = rows.length - 1;
    const queryOrders: Array<[string, boolean]> = [];
    orders.push(queryOrders);
    const builder: Record<string, unknown> = {};

    builder.select = (columns: string) => {
      selects.push(columns);
      return builder;
    };
    builder.in = (column: string, values: unknown[]) => {
      ins.push([column, values]);
      return builder;
    };
    builder.gte = (column: string, value: unknown) => {
      gtes.push([column, value]);
      return builder;
    };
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
      resolve: (value: { data: T[] | null; error: QueryError }) => unknown,
      reject: (reason: unknown) => unknown
    ) => {
      pageCalls += 1;
      if (options?.failOnPage === pageCalls) {
        return Promise.resolve({
          data: null,
          error: { message: options.errorMessage ?? 'boom' }
        }).then(resolve, reject);
      }
      const end = Math.min(rangeTo + 1, rangeFrom + cap);
      return Promise.resolve({ data: rows.slice(rangeFrom, end), error: null }).then(resolve, reject);
    };

    return builder;
  };

  return {
    db: { from } as unknown as SupabaseClient,
    tables,
    selects,
    ins,
    gtes,
    orders,
    ranges
  };
}

describe('loadProductDailyForDeals', () => {
  it('short-circuits without querying when productIds is empty', async () => {
    const { db, tables } = fakeDailyDb<DailyPriceRow>([]);
    const result = await loadProductDailyForDeals(db, [], '2026-09-27');
    expect(result).toEqual([]);
    expect(tables).toEqual([]);
  });

  it('pages past 1000 rows in order with unchanged columns, filters, and no order clause', async () => {
    const source: DailyPriceRow[] = Array.from({ length: 2350 }, (_, i) => ({
      link_id: `link-${i % 4}`,
      product_id: `prod-${i % 3}`,
      day: `2026-10-${String((i % 28) + 1).padStart(2, '0')}`,
      min_price: 10 + i * 0.01
    }));
    const { db, tables, selects, ins, gtes, orders, ranges } = fakeDailyDb(source);

    const result = await loadProductDailyForDeals(db, ['prod-0', 'prod-1', 'prod-2'], '2026-09-27');

    expect(result).toEqual(source);
    expect(tables).toEqual(['price_link_daily', 'price_link_daily', 'price_link_daily']);
    expect(selects).toEqual([
      'link_id, product_id, day, min_price',
      'link_id, product_id, day, min_price',
      'link_id, product_id, day, min_price'
    ]);
    expect(ins).toEqual([
      ['product_id', ['prod-0', 'prod-1', 'prod-2']],
      ['product_id', ['prod-0', 'prod-1', 'prod-2']],
      ['product_id', ['prod-0', 'prod-1', 'prod-2']]
    ]);
    expect(gtes).toEqual([
      ['day', '2026-09-27'],
      ['day', '2026-09-27'],
      ['day', '2026-09-27']
    ]);
    expect(orders).toEqual([[], [], []]);
    expect(ranges).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999]
    ]);
  });

  it('returns no rows without throwing when a later page errors', async () => {
    const source: DailyPriceRow[] = Array.from({ length: 1500 }, (_, i) => ({
      link_id: `link-${i}`,
      product_id: 'prod-1',
      day: '2026-10-01',
      min_price: 5 + i * 0.01
    }));
    const { db } = fakeDailyDb(source, { failOnPage: 2, errorMessage: 'timeout' });

    const result = await loadProductDailyForDeals(db, ['prod-1'], '2026-09-27');
    expect(result).toEqual([]);
  });

  it('stops at maxRows when every page is full', async () => {
    const source: DailyPriceRow[] = Array.from({ length: 3000 }, (_, i) => ({
      link_id: `link-${i}`,
      product_id: 'prod-1',
      day: '2026-10-01',
      min_price: 5 + i * 0.01
    }));
    const { db, ranges } = fakeDailyDb(source);

    const result = await loadProductDailyForDeals(db, ['prod-1'], '2026-09-27', 2000);
    expect(result).toHaveLength(2000);
    expect(result).toEqual(source.slice(0, 2000));
    expect(ranges).toEqual([
      [0, 999],
      [1000, 1999]
    ]);
  });
});

describe('loadProductDailyForWorthALook', () => {
  it('short-circuits without querying when productIds is empty', async () => {
    const { db, tables } = fakeDailyDb<ProductDailyRow>([]);
    const result = await loadProductDailyForWorthALook(db, [], '2026-09-27');
    expect(result).toEqual([]);
    expect(tables).toEqual([]);
  });

  it('pages past 1000 rows in order with only day ascending (no tiebreaker)', async () => {
    const source: ProductDailyRow[] = Array.from({ length: 2250 }, (_, i) => ({
      product_id: `prod-${i % 2}`,
      day: `2026-10-${String(Math.floor(i / 100) + 1).padStart(2, '0')}`,
      min_price: 20 + (i % 50)
    }));
    const { db, tables, selects, ins, gtes, orders, ranges } = fakeDailyDb(source);

    const result = await loadProductDailyForWorthALook(db, ['prod-0', 'prod-1'], '2026-09-27');

    expect(result).toEqual(source);
    expect(tables).toEqual(['price_link_daily', 'price_link_daily', 'price_link_daily']);
    expect(selects).toEqual([
      'product_id, day, min_price',
      'product_id, day, min_price',
      'product_id, day, min_price'
    ]);
    expect(ins).toEqual([
      ['product_id', ['prod-0', 'prod-1']],
      ['product_id', ['prod-0', 'prod-1']],
      ['product_id', ['prod-0', 'prod-1']]
    ]);
    expect(gtes).toEqual([
      ['day', '2026-09-27'],
      ['day', '2026-09-27'],
      ['day', '2026-09-27']
    ]);
    expect(orders).toEqual([[['day', true]], [['day', true]], [['day', true]]]);
    expect(ranges).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999]
    ]);
  });

  it('returns no rows without throwing when the first or a later page errors', async () => {
    const source: ProductDailyRow[] = Array.from({ length: 1500 }, (_, i) => ({
      product_id: 'prod-1',
      day: '2026-10-01',
      min_price: 10 + i
    }));
    const first = fakeDailyDb(source, { failOnPage: 1 });
    const later = fakeDailyDb(source, { failOnPage: 2 });

    expect(await loadProductDailyForWorthALook(first.db, ['prod-1'], '2026-09-27')).toEqual([]);
    expect(await loadProductDailyForWorthALook(later.db, ['prod-1'], '2026-09-27')).toEqual([]);
  });
});
