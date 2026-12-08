import { describe, expect, it } from 'vitest';

import {
  buildActivity,
  countActivityByKind,
  filterActivity,
  formatActivityDay,
  groupActivityByDay,
  MAX_ACTIVITY_ENTRIES,
  parseActivityKind,
  shouldShowFindSeries,
  titleImpliesSeries,
  type ActivityDailyRow,
  type ActivityFind
} from '@/lib/activity';
import type { LinkView, ProductView } from '@/lib/types';

function makeLink(overrides: Partial<LinkView> = {}): LinkView {
  return {
    id: 'link-1',
    retailer: 'Woolworths',
    url: 'https://www.woolworths.com.au/shop/productdetails/123',
    isActive: true,
    stockStatus: 'in_stock',
    latestPrice: 10,
    priceStale: false,
    latestAt: '2026-12-06T02:00:00.000Z',
    imageUrl: null,
    imageCandidates: [],
    createdAt: '2026-10-01T00:00:00.000Z',
    ...overrides
  };
}

function makeProduct(overrides: Partial<ProductView> = {}): ProductView {
  return {
    id: 'prod-1',
    name: 'Matchbox Basic Car',
    categoryId: 'cat-1',
    categoryName: 'Toys',
    targetPrice: null,
    imageUrl: null,
    links: [makeLink()],
    lowestPrice: 10,
    lowestRetailer: 'Woolworths',
    ...overrides
  };
}

function makeRow(linkId: string, day: string, minPrice: number, lastAt?: string): ActivityDailyRow {
  return {
    linkId,
    day,
    minPrice,
    lastAt: lastAt ?? `${day}T02:00:00.000Z`
  };
}

const NOW = new Date('2026-12-06T12:00:00.000Z'); // 20:00 AWST (Australia/Perth) on 6 Dec 2026

describe('buildActivity', () => {
  it('detects price drops that are at least 3% AND at least $0.20 vs previous distinct day', () => {
    const product = makeProduct({ id: 'p1', name: 'LEGO Classic' });
    const rows: ActivityDailyRow[] = [
      makeRow('link-1', '2026-12-01', 10),
      // 3% and $0.30 -> qualifies
      makeRow('link-1', '2026-12-03', 9.7),
      // rises back up -> no drop
      makeRow('link-1', '2026-12-04', 10),
      // $0.19 drop (1.9%) -> rejected
      makeRow('link-1', '2026-12-05', 9.81),
      // $0.20 drop from 9.81 -> 9.61 is ~2.04% (< 3%) -> rejected
      makeRow('link-1', '2026-12-06', 9.61)
    ];

    const entries = buildActivity({ products: [product], dailyRows: rows }, NOW);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      kind: 'drop',
      productId: 'p1',
      title: 'LEGO Classic',
      was: 10,
      price: 9.7,
      shop: 'Woolworths'
    });
    expect(entries[0].detail).toContain('$10.00');
    expect(entries[0].detail).toContain('$9.70');
  });

  it('rejects a >=3% drop when the dollar fall is under $0.20, and accepts exact $0.20 & >=3%', () => {
    const pSmall = makeProduct({
      id: 'p-small',
      name: 'Small Item',
      links: [makeLink({ id: 'l-small' })]
    });
    const pExact = makeProduct({
      id: 'p-exact',
      name: 'Exact Item',
      links: [makeLink({ id: 'l-exact' })]
    });

    const rows: ActivityDailyRow[] = [
      makeRow('l-small', '2026-12-02', 5.0),
      makeRow('l-small', '2026-12-03', 4.85), // 3%, $0.15 -> too small in dollars
      makeRow('l-exact', '2026-12-02', 5.0),
      makeRow('l-exact', '2026-12-03', 4.8) // 4%, $0.20 -> qualifies
    ];

    const entries = buildActivity({ products: [pSmall, pExact], dailyRows: rows }, NOW);
    expect(entries).toHaveLength(1);
    expect(entries[0].productId).toBe('p-exact');
    expect(entries[0].was).toBe(5);
    expect(entries[0].price).toBe(4.8);
  });

  it('uses the cheapest fresh price across active links and expires stale links after 7 days', () => {
    const product = makeProduct({
      id: 'p-multi',
      name: 'Hot Wheels Pack',
      links: [
        makeLink({ id: 'l-w', retailer: 'Woolworths' }),
        makeLink({ id: 'l-c', retailer: 'Coles', url: 'https://www.coles.com.au/product/1' })
      ]
    });

    const rows: ActivityDailyRow[] = [
      // Nov 20: Woolworths $10, Coles $12 -> cheapest fresh = $10
      makeRow('l-w', '2026-11-20', 10),
      makeRow('l-c', '2026-11-20', 12),
      // Nov 22: only Coles crawled at $11; Woolworths $10 is 2 days old (fresh) -> still $10
      makeRow('l-c', '2026-11-22', 11),
      // Nov 24: Coles drops to $8 -> cheapest fresh drops $10 -> $8 (real drop!)
      makeRow('l-c', '2026-11-24', 8),
      // Dec 03 (9 days later): Coles $8 is now stale (> 7 days); Woolworths crawled at $10 -> $10 (rise)
      makeRow('l-w', '2026-12-03', 10),
      // Dec 05: Woolworths drops to $9 -> drop from $10 to $9 (-10%, -$1)
      makeRow('l-w', '2026-12-05', 9)
    ];

    const entries = buildActivity({ products: [product], dailyRows: rows }, NOW);
    const drops = entries.filter((e) => e.kind === 'drop');
    expect(drops).toHaveLength(2);
    expect(drops[0]).toMatchObject({ price: 9, was: 10, shop: 'Woolworths' });
    expect(drops[1]).toMatchObject({ price: 8, was: 10, shop: 'Coles' });
  });

  it('detects goal reached only when crossing from above to at or below Goal', () => {
    const product = makeProduct({
      id: 'p-goal',
      name: 'Coffee Beans',
      targetPrice: 15
    });

    const rows: ActivityDailyRow[] = [
      makeRow('link-1', '2026-11-25', 15.1),
      // Crosses from 15.10 -> 15.00 (goal reached, even though drop < $0.20)
      makeRow('link-1', '2026-11-27', 15.0),
      // Stays below goal (15 -> 14.50) -> NOT a new goal crossing, only a drop
      makeRow('link-1', '2026-11-29', 14.5),
      // Goes back above goal
      makeRow('link-1', '2026-12-01', 18.0),
      // Crosses below goal again -> triggers both goal and drop
      makeRow('link-1', '2026-12-04', 14.0)
    ];

    const entries = buildActivity({ products: [product], dailyRows: rows }, NOW);
    const goals = entries.filter((e) => e.kind === 'goal');
    expect(goals).toHaveLength(2);
    expect(goals[0]).toMatchObject({
      kind: 'goal',
      productId: 'p-goal',
      price: 14,
      was: 18,
      detail: 'Reached your $15.00 goal'
    });
    expect(goals[1]).toMatchObject({
      kind: 'goal',
      productId: 'p-goal',
      price: 15,
      was: 15.1
    });

    const drops = entries.filter((e) => e.kind === 'drop');
    expect(drops).toHaveLength(2);
    expect(drops[0].price).toBe(14);
    expect(drops[1].price).toBe(14.5);
  });

  it('includes new series finds with clean product titles, meta series only when not implied, and safe URLs', () => {
    const finds: ActivityFind[] = [
      {
        id: 'f-1',
        series: 'Hot Wheels Premium',
        title: 'Nissan Skyline GT-R',
        retailer: 'Kmart',
        url: 'https://www.kmart.com.au/product/skyline?utm_source=test',
        price: 8,
        createdAt: '2026-12-05T03:00:00.000Z'
      },
      {
        id: 'f-implied',
        series: 'Hot Wheels Premium',
        title: 'Hot Wheels Premium Car Culture Porsche 911',
        retailer: 'Kmart',
        url: 'https://www.kmart.com.au/product/porsche',
        price: 9,
        createdAt: '2026-12-05T01:00:00.000Z'
      },
      {
        id: 'f-old',
        series: 'Hot Wheels Premium',
        title: 'Too Old Car',
        retailer: 'Kmart',
        url: 'https://www.kmart.com.au/product/old',
        price: 8,
        createdAt: '2026-10-01T03:00:00.000Z'
      },
      {
        id: 'f-bad-url',
        series: 'Matchbox Collectors',
        title: 'Land Rover',
        retailer: 'Big W',
        url: 'javascript:alert(1)',
        price: null,
        createdAt: '2026-12-04T03:00:00.000Z'
      }
    ];

    const entries = buildActivity({ products: [], dailyRows: [], finds }, NOW);
    expect(entries).toHaveLength(3);
    expect(entries[0]).toMatchObject({
      id: 'find:f-1',
      kind: 'find',
      title: 'Nissan Skyline GT-R',
      detail: 'Hot Wheels Premium',
      shop: 'Kmart',
      price: 8,
      url: 'https://www.kmart.com.au/product/skyline'
    });
    expect(entries[1]).toMatchObject({
      id: 'find:f-implied',
      kind: 'find',
      title: 'Hot Wheels Premium Car Culture Porsche 911',
      detail: '',
      shop: 'Kmart',
      price: 9
    });
    expect(entries[2]).toMatchObject({
      id: 'find:f-bad-url',
      kind: 'find',
      title: 'Land Rover',
      detail: 'Matchbox Collectors',
      shop: 'Big W'
    });
    expect(entries[2].url).toBeUndefined();
    expect(entries[2].price).toBeUndefined();
  });

  it('detects back-in-stock using the same rule as watchData', () => {
    const restocked = makeProduct({
      id: 'p-back',
      name: 'Play-Doh Pack',
      links: [
        makeLink({
          id: 'l-back',
          retailer: 'Big W',
          stockStatus: 'in_stock',
          latestPrice: 12,
          priceStale: false,
          latestAt: '2026-12-05T06:00:00.000Z'
        })
      ]
    });
    const stillOut = makeProduct({
      id: 'p-out',
      name: 'Out Item',
      links: [
        makeLink({
          id: 'l-out',
          stockStatus: 'unavailable',
          latestPrice: null,
          priceStale: false,
          latestAt: '2026-12-05T06:00:00.000Z'
        })
      ]
    });
    const staleLink = makeProduct({
      id: 'p-stale',
      name: 'Stale Item',
      links: [
        makeLink({
          id: 'l-stale',
          stockStatus: 'in_stock',
          latestPrice: 10,
          priceStale: true,
          latestAt: '2026-11-20T06:00:00.000Z'
        })
      ]
    });

    const entries = buildActivity(
      {
        products: [restocked, stillOut, staleLink],
        dailyRows: [],
        lastOutOfStock: {
          'l-back': '2026-12-01T00:00:00.000Z',
          'l-out': '2026-12-01T00:00:00.000Z',
          'l-stale': '2026-11-10T00:00:00.000Z'
        }
      },
      NOW
    );

    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      kind: 'restock',
      productId: 'p-back',
      title: 'Play-Doh Pack',
      detail: 'Big W has it again',
      price: 12,
      shop: 'Big W'
    });
  });

  it('uses a prior baseline from before the 30-day window without emitting old events', () => {
    const product = makeProduct({ id: 'p-win', name: 'Milk', targetPrice: 4 });
    const rows: ActivityDailyRow[] = [
      // Before 30-day window (Nov 1)
      makeRow('link-1', '2026-11-01', 5.5),
      // Still before 30-day window (Nov 4) -> drop happened > 30 days ago, should NOT appear
      makeRow('link-1', '2026-11-04', 4.5),
      // Inside 30-day window (Nov 10) -> drop from 4.5 to 3.8 AND crosses Goal 4 -> SHOULD appear
      makeRow('link-1', '2026-11-10', 3.8)
    ];

    const entries = buildActivity({ products: [product], dailyRows: rows }, NOW);
    expect(entries).toHaveLength(2);
    expect(entries.map((e) => e.kind)).toEqual(['goal', 'drop']);
    expect(entries[0].was).toBe(4.5);
    expect(entries[0].price).toBe(3.8);
  });

  it('sorts newest first and caps results at 100 entries', () => {
    const finds: ActivityFind[] = Array.from({ length: 125 }, (_, i) => ({
      id: `f-${i}`,
      series: 'Car Culture',
      title: `Car ${i}`,
      retailer: 'Kmart',
      url: `https://www.kmart.com.au/product/${i}`,
      price: 9,
      createdAt: new Date(NOW.getTime() - i * 3_600_000).toISOString()
    }));

    const entries = buildActivity({ products: [], dailyRows: [], finds }, NOW);
    expect(entries).toHaveLength(MAX_ACTIVITY_ENTRIES);
    expect(entries[0].id).toBe('find:f-0');
    expect(entries[99].id).toBe('find:f-99');
  });
});

describe('day grouping and filtering in Australia/Perth', () => {
  it('labels Today, Yesterday, and d MMM using Australia/Perth calendar days', () => {
    // 2026-12-06T02:00:00Z is 10:00 AWST on 6 Dec 2026
    const now = new Date('2026-12-06T02:00:00.000Z');
    // 2026-12-05T17:00:00Z is 01:00 AWST on 6 Dec 2026 -> Today in Perth!
    expect(formatActivityDay('2026-12-05T17:00:00.000Z', now)).toBe('Today');
    // 2026-12-05T15:00:00Z is 23:00 AWST on 5 Dec 2026 -> Yesterday in Perth!
    expect(formatActivityDay('2026-12-05T15:00:00.000Z', now)).toBe('Yesterday');
    // 2026-12-04T04:00:00Z is 12:00 AWST on 4 Dec 2026 -> '4 Dec'
    expect(formatActivityDay('2026-12-04T04:00:00.000Z', now)).toBe('4 Dec');
  });

  it('groups entries by Perth day preserving newest-first order', () => {
    const now = new Date('2026-12-06T12:00:00.000Z');
    const entries = buildActivity(
      {
        products: [],
        dailyRows: [],
        finds: [
          {
            id: 'a',
            series: 'S',
            title: 'Item A',
            retailer: 'Kmart',
            url: null,
            price: 5,
            createdAt: '2026-12-06T03:00:00.000Z'
          },
          {
            id: 'b',
            series: 'S',
            title: 'Item B',
            retailer: 'Kmart',
            url: null,
            price: 5,
            createdAt: '2026-12-05T17:00:00.000Z' // 01:00 AWST on 6 Dec
          },
          {
            id: 'c',
            series: 'S',
            title: 'Item C',
            retailer: 'Kmart',
            url: null,
            price: 5,
            createdAt: '2026-12-05T03:00:00.000Z' // 11:00 AWST on 5 Dec
          },
          {
            id: 'd',
            series: 'S',
            title: 'Item D',
            retailer: 'Kmart',
            url: null,
            price: 5,
            createdAt: '2026-11-29T03:00:00.000Z' // 11:00 AWST on 29 Nov
          }
        ]
      },
      now
    );

    const groups = groupActivityByDay(entries, now);
    expect(groups.map((g) => g.label)).toEqual(['Today', 'Yesterday', '29 Nov']);
    expect(groups[0].entries.map((e) => e.id)).toEqual(['find:a', 'find:b']);
  });

  it('parses ?kind= safely and counts/filters entries', () => {
    expect(parseActivityKind(undefined)).toBe('all');
    expect(parseActivityKind('drop')).toBe('drop');
    expect(parseActivityKind(['goal', 'drop'])).toBe('goal');
    expect(parseActivityKind('bogus')).toBe('all');

    const entries = [
      { id: '1', kind: 'drop' as const, at: '2026-12-06T01:00:00Z', title: 'A', detail: '' },
      { id: '2', kind: 'goal' as const, at: '2026-12-06T01:00:00Z', title: 'B', detail: '' },
      { id: '3', kind: 'drop' as const, at: '2026-12-05T01:00:00Z', title: 'C', detail: '' }
    ];
    expect(countActivityByKind(entries)).toEqual({
      all: 3,
      drop: 2,
      goal: 1,
      find: 0,
      restock: 0
    });
    expect(filterActivity(entries, 'drop')).toHaveLength(2);
    expect(filterActivity(entries, 'all')).toHaveLength(3);
  });
});

describe('titleImpliesSeries and shouldShowFindSeries', () => {
  it('omits series when all words appear in the product name regardless of punctuation, order, or spacing', () => {
    expect(
      titleImpliesSeries('Hot Wheels - Car Culture Premium Porsche 911', 'Hot Wheels Premium')
    ).toBe(true);
    expect(titleImpliesSeries('Hot Wheels® Premium Boulevard', 'Hot Wheels Premium')).toBe(true);
    expect(titleImpliesSeries('HotWheels Premium Fast & Furious', 'Hot Wheels Premium')).toBe(true);
    expect(titleImpliesSeries('Hot Wheels - Twin Mill', 'Hot Wheels')).toBe(true);
    expect(titleImpliesSeries('PlayDoh 4-Pack', 'Play-Doh')).toBe(true);
    expect(titleImpliesSeries('Matchbox Collector Edition Land Rover', 'Matchbox Collectors')).toBe(
      true
    );
    expect(titleImpliesSeries('Arnotts Tim Tam Original 200g', "Arnott's Tim Tam")).toBe(true);
    expect(titleImpliesSeries('Pokemon TCG Scarlet & Violet', 'Pokémon')).toBe(true);
    expect(titleImpliesSeries('Nissan Skyline GT-R', 'Followed')).toBe(true);
  });

  it('keeps series when it adds information not already in the product name', () => {
    expect(titleImpliesSeries('Nissan Skyline GT-R', 'Hot Wheels Premium')).toBe(false);
    expect(titleImpliesSeries('Hot Wheels - Boulevard Porsche', 'Hot Wheels Premium')).toBe(false);
    expect(titleImpliesSeries('Scary Movie', 'Car')).toBe(false);
    expect(shouldShowFindSeries('Nissan Skyline GT-R', 'Hot Wheels Premium', 'Toyworld')).toBe(true);
  });

  it('omits series when empty or matching the shop name', () => {
    expect(shouldShowFindSeries('Porsche 911', '', 'Toyworld')).toBe(false);
    expect(shouldShowFindSeries('Porsche 911', '   ', 'Toyworld')).toBe(false);
    expect(shouldShowFindSeries('Porsche 911', 'Toyworld', 'Toyworld')).toBe(false);
    expect(shouldShowFindSeries('Porsche 911', 'toyworld', 'Toyworld')).toBe(false);
    expect(
      shouldShowFindSeries('Hot Wheels - Car Culture Premium 2026', 'Hot Wheels Premium', 'Toyworld')
    ).toBe(false);
  });
});
