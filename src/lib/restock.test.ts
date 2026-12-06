import { describe, expect, it } from 'vitest';

import type { Purchase } from './purchases';
import { restockSuggestions } from './restock';

const NOW = new Date('2026-12-06T04:00:00Z'); // 12:00 in Perth (2026-12-06)
const PROD_A = '3f2b8a60-1c1e-4b5e-9d3e-0a1b2c3d4e5f';
const PROD_B = '7a1c9d40-2b3e-4c6f-8e1a-5b4c3d2e1f0a';

let seq = 0;
function buy(
  productName: string,
  boughtOn: string,
  overrides: Partial<Pick<Purchase, 'productId' | 'quantity' | 'price' | 'shop'>> = {}
): Purchase {
  seq += 1;
  return {
    id: `p-${seq}`,
    productId: overrides.productId ?? null,
    productName,
    shop: overrides.shop ?? 'Woolworths',
    price: overrides.price ?? 4,
    quantity: overrides.quantity ?? 1,
    usualPrice: null,
    boughtOn
  };
}

describe('restockSuggestions', () => {
  it('returns nothing for empty input or fewer than 3 distinct purchase days', () => {
    expect(restockSuggestions([], NOW)).toEqual([]);
    expect(
      restockSuggestions([buy('Milk', '2026-11-22'), buy('Milk', '2026-11-29')], NOW)
    ).toEqual([]);
  });

  it('groups by productId when present, else by lower-cased trimmed productName', () => {
    const purchases = [
      // Same productId even though the saved name changed over time
      buy('Oat Milk 1L', '2026-11-12', { productId: PROD_A }),
      buy('Oat Milk 1L (old)', '2026-11-20', { productId: PROD_A }),
      buy('Vitasoy Oat Milk 1L', '2026-11-28', { productId: PROD_A }),
      // Unlinked purchases with different casing and extra spaces
      buy('  dish tablets ', '2026-10-08'),
      buy('Dish Tablets', '2026-11-07'),
      buy('DISH TABLETS  ', '2026-12-07'),
      // Same name as PROD_A but without productId: stays in its own group (<3 buys, ignored)
      buy('Vitasoy Oat Milk 1L', '2026-11-25'),
      buy('Vitasoy Oat Milk 1L', '2026-12-01')
    ];

    const result = restockSuggestions(purchases, NOW);
    expect(result).toEqual([
      {
        key: `id:${PROD_A}`,
        productId: PROD_A,
        name: 'Vitasoy Oat Milk 1L',
        everyDays: 8,
        lastBoughtOn: '2026-11-28',
        dueOn: '2026-12-06',
        daysOverdue: 0,
        buys: 3
      }
    ]);
  });

  it('normalises trimmed lower-case names into one group when productId is null', () => {
    const purchases = [
      buy('  Eggs 12pk ', '2026-11-08'),
      buy('eggs 12pk', '2026-11-22'),
      buy('Eggs 12pk', '2026-12-06')
    ];
    // Due 2026-12-20 -> check on 2026-12-15 (5 days before due)
    const result = restockSuggestions(purchases, new Date('2026-12-15T04:00:00Z'));
    expect(result).toHaveLength(1);
    expect(result[0]).toEqual({
      key: 'name:eggs 12pk',
      productId: null,
      name: 'Eggs 12pk',
      everyDays: 14,
      lastBoughtOn: '2026-12-06',
      dueOn: '2026-12-20',
      daysOverdue: -5,
      buys: 3
    });
  });

  it('deduplicates same-day buys and ignores quantity', () => {
    // Only 2 distinct days even with 4 rows and high quantity -> no suggestion
    const twoDays = [
      buy('Bread', '2026-11-22', { quantity: 4 }),
      buy('Bread', '2026-11-22', { quantity: 2 }),
      buy('Bread', '2026-11-29', { quantity: 3 }),
      buy('Bread', '2026-11-29', { quantity: 1 })
    ];
    expect(restockSuggestions(twoDays, NOW)).toEqual([]);

    // 3 distinct days with duplicate buys on the same day -> buys = 3, gaps [7, 7]
    const threeDays = [
      buy('Bread', '2026-11-15', { quantity: 2 }),
      buy('Bread', '2026-11-15', { quantity: 1 }),
      buy('Bread', '2026-11-22', { quantity: 5 }),
      buy('Bread', '2026-11-29', { quantity: 1 }),
      buy('Bread', '2026-11-29', { quantity: 2 })
    ];
    const result = restockSuggestions(threeDays, NOW);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      everyDays: 7,
      lastBoughtOn: '2026-11-29',
      dueOn: '2026-12-06',
      daysOverdue: 0,
      buys: 3
    });
  });

  it('uses the median gap (odd and even gap counts)', () => {
    // Gaps: 8, 12, 10 -> median 10 (all within 5..15)
    const oddGaps = [
      buy('Coffee', '2026-10-27'),
      buy('Coffee', '2026-11-04'), // +8
      buy('Coffee', '2026-11-16'), // +12
      buy('Coffee', '2026-11-26') // +10 -> due 2026-12-06
    ];
    // Gaps: 10, 11 -> median 10.5 -> rounded to 11
    const evenGaps = [
      buy('Tea', '2026-11-04'),
      buy('Tea', '2026-11-14'), // +10
      buy('Tea', '2026-11-25') // +11 -> due 2026-12-06
    ];

    const result = restockSuggestions([...oddGaps, ...evenGaps], NOW);
    expect(result.find((s) => s.name === 'Coffee')).toMatchObject({
      everyDays: 10,
      dueOn: '2026-12-06',
      daysOverdue: 0,
      buys: 4
    });
    expect(result.find((s) => s.name === 'Tea')).toMatchObject({
      everyDays: 11,
      dueOn: '2026-12-06',
      daysOverdue: 0,
      buys: 3
    });
  });

  it('ignores noisy gaps outside 0.5x..1.5x of the median and accepts the boundary', () => {
    // Gaps: [10, 30, 10] -> median 10, 30 > 15 -> ignored
    const noisyHigh = [
      buy('Noisy High', '2026-10-07'),
      buy('Noisy High', '2026-10-17'), // +10
      buy('Noisy High', '2026-11-16'), // +30
      buy('Noisy High', '2026-11-26') // +10
    ];
    // Gaps: [4, 10, 10] -> median 10, 4 < 5 -> ignored
    const noisyLow = [
      buy('Noisy Low', '2026-11-02'),
      buy('Noisy Low', '2026-11-06'), // +4
      buy('Noisy Low', '2026-11-16'), // +10
      buy('Noisy Low', '2026-11-26') // +10
    ];
    // Gaps: [5, 10, 15] -> median 10, exact 0.5x and 1.5x -> accepted
    const onBoundary = [
      buy('Steady Enough', '2026-10-27'),
      buy('Steady Enough', '2026-11-01'), // +5
      buy('Steady Enough', '2026-11-11'), // +10
      buy('Steady Enough', '2026-11-26') // +15 -> due 2026-12-06
    ];

    const result = restockSuggestions([...noisyHigh, ...noisyLow, ...onBoundary], NOW);
    expect(result.map((s) => s.name)).toEqual(['Steady Enough']);
  });

  it('ignores typical gaps shorter than 5 days or longer than 180 days, and keeps 5 and 180', () => {
    // 4-day gap -> ignored
    const tooShort = [
      buy('Daily Snack', '2026-11-24'),
      buy('Daily Snack', '2026-11-28'), // +4
      buy('Daily Snack', '2026-12-02') // +4
    ];
    // 181-day gap -> ignored
    const tooLong = [
      buy('Filter', '2025-06-11'),
      buy('Filter', '2025-12-09'), // +181
      buy('Filter', '2026-06-08') // +181 -> due 2026-12-06
    ];
    // 5-day gap -> kept
    const minOk = [
      buy('Bananas', '2026-11-21'),
      buy('Bananas', '2026-11-26'), // +5
      buy('Bananas', '2026-12-01') // +5 -> due 2026-12-06
    ];
    // 180-day gap -> kept
    const maxOk = [
      buy('Toothbrush Head', '2025-06-13'),
      buy('Toothbrush Head', '2025-12-10'), // +180
      buy('Toothbrush Head', '2026-06-08') // +180 -> due 2026-12-05 (1 day over)
    ];

    const result = restockSuggestions([...tooShort, ...tooLong, ...minOk, ...maxOk], NOW);
    expect(result.map((s) => ({ name: s.name, everyDays: s.everyDays }))).toEqual([
      { name: 'Toothbrush Head', everyDays: 180 },
      { name: 'Bananas', everyDays: 5 }
    ]);
  });

  it('only shows items within 7 days before dueOn and drops stale items past 2x everyDays overdue', () => {
    // everyDays = 10, lastBoughtOn = 2026-12-04 -> dueOn = 2026-12-14 (8 days away -> hidden)
    const tooEarly = [
      buy('Too Early', '2026-11-14'),
      buy('Too Early', '2026-11-24'),
      buy('Too Early', '2026-12-04')
    ];
    // everyDays = 10, lastBoughtOn = 2026-12-03 -> dueOn = 2026-12-13 (7 days away -> shown, -7)
    const edgeEarly = [
      buy('Edge Early', '2026-11-13'),
      buy('Edge Early', '2026-11-23'),
      buy('Edge Early', '2026-12-03')
    ];
    // everyDays = 10, lastBoughtOn = 2026-11-06 -> dueOn = 2026-11-16 (20 days overdue = 2x -> shown)
    const edgeStale = [
      buy('Edge Stale', '2026-10-17'),
      buy('Edge Stale', '2026-10-27'),
      buy('Edge Stale', '2026-11-06')
    ];
    // everyDays = 10, lastBoughtOn = 2026-11-05 -> dueOn = 2026-11-15 (21 days overdue > 2x -> dropped)
    const tooStale = [
      buy('Too Stale', '2026-10-16'),
      buy('Too Stale', '2026-10-26'),
      buy('Too Stale', '2026-11-05')
    ];

    const result = restockSuggestions([...tooEarly, ...edgeEarly, ...edgeStale, ...tooStale], NOW);
    expect(result.map((s) => ({ name: s.name, daysOverdue: s.daysOverdue }))).toEqual([
      { name: 'Edge Stale', daysOverdue: 20 },
      { name: 'Edge Early', daysOverdue: -7 }
    ]);
  });

  it('sorts most overdue first and caps at 20 suggestions', () => {
    const purchases: Purchase[] = [];
    // Create 25 items with 14-day cadence, due dates spread across -7..+17 days overdue
    for (let i = 0; i < 25; i += 1) {
      const name = `Item ${String(i).padStart(2, '0')}`;
      // lastBoughtOn = 2026-11-29 minus i days -> dueOn = 2026-12-13 minus i days -> daysOverdue = i - 7
      const d3 = new Date(Date.UTC(2026, 10, 29 - i));
      const d2 = new Date(d3.getTime() - 14 * 86_400_000);
      const d1 = new Date(d2.getTime() - 14 * 86_400_000);
      const iso = (d: Date) => d.toISOString().slice(0, 10);
      purchases.push(
        buy(name, iso(d1), { productId: i === 24 ? PROD_B : null }),
        buy(name, iso(d2), { productId: i === 24 ? PROD_B : null }),
        buy(name, iso(d3), { productId: i === 24 ? PROD_B : null })
      );
    }

    const result = restockSuggestions(purchases, NOW);
    expect(result).toHaveLength(20);
    expect(result[0]).toMatchObject({ name: 'Item 24', productId: PROD_B, daysOverdue: 17 });
    expect(result[19]).toMatchObject({ name: 'Item 05', daysOverdue: -2 });
    // Confirm strictly descending daysOverdue
    for (let i = 1; i < result.length; i += 1) {
      expect(result[i - 1].daysOverdue).toBeGreaterThanOrEqual(result[i].daysOverdue);
    }
  });

  it('uses the Australia/Perth calendar day for now', () => {
    // everyDays = 10, lastBoughtOn = 2026-12-03 -> dueOn = 2026-12-13
    const purchases = [
      buy('Yoghurt', '2026-11-13'),
      buy('Yoghurt', '2026-11-23'),
      buy('Yoghurt', '2026-12-03')
    ];

    // 2026-12-05T15:30:00Z is 23:30 on 5 Dec in Perth -> 8 days before 13 Dec -> not shown yet
    expect(restockSuggestions(purchases, new Date('2026-12-05T15:30:00Z'))).toEqual([]);

    // 2026-12-05T16:30:00Z is 00:30 on 6 Dec in Perth (still 5 Dec in UTC) -> 7 days before 13 Dec -> shown
    const perthNextDay = restockSuggestions(purchases, new Date('2026-12-05T16:30:00Z'));
    expect(perthNextDay).toHaveLength(1);
    expect(perthNextDay[0]).toMatchObject({
      dueOn: '2026-12-13',
      daysOverdue: -7
    });
  });
});
