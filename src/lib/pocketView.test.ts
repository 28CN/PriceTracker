import { describe, expect, it } from 'vitest';

import type { CollectionMark } from '@/lib/collection';
import type { Suggestion } from '@/lib/restock';
import type { LinkView, ProductView } from '@/lib/types';
import { formatMoney } from '@/lib/format';
import { formatDisplayMoney } from '@/lib/fx';
import { formatUnitPrice } from '@/lib/unitPrice';
import type { WatchItem } from '@/lib/watch';

import { buildPocketFacts, buildPocketView, ninetyDayLow, resolveShopIdentity } from './pocketView';

const NOW = new Date('2026-12-06T04:00:00Z');

function makeLink(overrides: Partial<LinkView> = {}): LinkView {
  return {
    id: 'link-1',
    retailer: 'Woolworths',
    url: 'https://www.woolworths.com.au/shop/productdetails/123',
    isActive: true,
    stockStatus: 'in_stock',
    latestPrice: 10,
    priceStale: false,
    latestAt: '2026-12-06T01:00:00Z',
    imageUrl: null,
    imageCandidates: [],
    createdAt: '2026-10-01T00:00:00Z',
    packSize: null,
    ...overrides
  };
}

function makeProduct(overrides: Partial<ProductView> = {}): ProductView {
  return {
    id: 'prod-1',
    name: 'Milo 1kg',
    categoryId: null,
    categoryName: 'Groceries',
    targetPrice: null,
    imageUrl: null,
    links: [makeLink()],
    lowestPrice: 10,
    lowestRetailer: 'Woolworths',
    ...overrides
  };
}

function makeWatchItem(overrides: Partial<WatchItem> = {}): WatchItem {
  return {
    id: 'prod-1',
    name: 'Milo 1kg',
    shop: 'Woolworths',
    url: 'https://www.woolworths.com.au/shop/productdetails/123',
    price: 10,
    points: [
      { at: '2026-10-15T00:00:00Z', price: 14 },
      { at: '2026-11-10T00:00:00Z', price: 9.5 },
      { at: '2026-12-06T01:00:00Z', price: 10 }
    ],
    allTimeLow: { price: 9.5, at: '2026-11-10T00:00:00Z' },
    backInStock: null,
    smallerPack: null,
    verdict: 'no_discount',
    usual: 14,
    saving: 0.2857,
    raise: null,
    isLow: false,
    nearLow: false,
    cycle: null,
    earlyCycle: null,
    week: null,
    position: null,
    ...overrides
  };
}

describe('resolveShopIdentity', () => {
  it('resolves known Australian shops by URL or name to canonical slugs', () => {
    expect(
      resolveShopIdentity({
        retailer: 'Woolies',
        url: 'https://www.woolworths.com.au/shop/product/1'
      })
    ).toEqual({ key: 'woolworths', knownShopKey: 'woolworths', name: 'Woolworths' });

    expect(
      resolveShopIdentity({
        retailer: 'Supercheap Auto',
        url: 'https://example.com/item'
      })
    ).toEqual({
      key: 'supercheapauto',
      knownShopKey: 'supercheapauto',
      name: 'Supercheap Auto'
    });
  });

  it('produces a deterministic fallback key for custom shops', () => {
    expect(
      resolveShopIdentity({
        retailer: 'Corner Hardware',
        url: 'https://corner-hardware.example/item'
      })
    ).toEqual({
      key: 'other:corner-hardware',
      knownShopKey: null,
      name: 'Corner Hardware'
    });
  });
});

describe('ninetyDayLow', () => {
  it('returns the lowest price inside the last 90 days and ignores older points', () => {
    const points = [
      { at: '2026-07-01T00:00:00Z', price: 5 }, // > 90 days before 2026-12-06
      { at: '2026-10-01T00:00:00Z', price: 9.5 },
      { at: '2026-11-20T00:00:00Z', price: 8.75 },
      { at: '2026-12-06T00:00:00Z', price: 11 }
    ];
    expect(ninetyDayLow(points, 11, NOW)).toBe(8.75);
  });

  it('returns null when only a single day matching the current price exists', () => {
    const points = [{ at: '2026-12-06T01:00:00Z', price: 10 }];
    expect(ninetyDayLow(points, 10, NOW)).toBeNull();
  });

  it('returns null when there are no points in the window', () => {
    expect(ninetyDayLow([], 10, NOW)).toBeNull();
  });
});

describe('buildPocketView', () => {
  it('excludes non-actionable items and includes Below goal, Buy now, Restock due, and Wanted', () => {
    const products: ProductView[] = [
      makeProduct({
        id: 'p-idle',
        name: 'Plain Pasta 500g',
        targetPrice: 1,
        links: [makeLink({ id: 'l-idle', latestPrice: 3 })]
      }),
      makeProduct({
        id: 'p-goal',
        name: 'Milo 1kg',
        targetPrice: 12,
        links: [makeLink({ id: 'l-goal', latestPrice: 11, packSize: '1kg' })]
      }),
      makeProduct({
        id: 'p-buy',
        name: 'Makita 18V Battery 5Ah',
        links: [
          makeLink({
            id: 'l-buy',
            retailer: 'Bunnings',
            url: 'https://www.bunnings.com.au/makita-5ah_p0123',
            latestPrice: 119
          })
        ]
      }),
      makeProduct({
        id: 'p-restock',
        name: 'Dishwasher Tablets 40pk',
        links: [
          makeLink({
            id: 'l-restock',
            retailer: 'Coles',
            url: 'https://www.coles.com.au/product/tabs-1',
            latestPrice: 18
          })
        ]
      }),
      makeProduct({
        id: 'p-wanted',
        name: 'Hot Wheels Car Culture Nissan GT-R',
        links: [
          makeLink({
            id: 'l-wanted',
            retailer: 'Kmart',
            url: 'https://www.kmart.com.au/product/hw-gtr',
            latestPrice: 8
          })
        ]
      })
    ];

    const watchItems: WatchItem[] = [
      makeWatchItem({ id: 'p-goal', name: 'Milo 1kg', price: 11 }),
      makeWatchItem({
        id: 'p-buy',
        name: 'Makita 18V Battery 5Ah',
        shop: 'Bunnings',
        url: 'https://www.bunnings.com.au/makita-5ah_p0123',
        price: 119,
        verdict: 'real_discount',
        usual: 169,
        saving: 0.295,
        points: [
          { at: '2026-10-10T00:00:00Z', price: 169 },
          { at: '2026-12-06T01:00:00Z', price: 119 }
        ]
      })
    ];

    const restockSuggestions: Suggestion[] = [
      {
        key: 'id:p-restock',
        productId: 'p-restock',
        name: 'Dishwasher Tablets 40pk',
        everyDays: 30,
        lastBoughtOn: '2026-11-04',
        dueOn: '2026-12-04',
        daysOverdue: 2,
        buys: 4
      }
    ];

    const collectionMarks: CollectionMark[] = [
      {
        productId: 'p-wanted',
        status: 'wanted',
        quantity: 1,
        note: '2026 Case J',
        updatedAt: '2026-12-01T00:00:00Z'
      }
    ];

    const view = buildPocketView({
      products,
      watchItems,
      restockSuggestions,
      collectionMarks,
      now: NOW
    });

    expect(view.totalCount).toBe(4);
    expect(view.allItems.map((row) => row.productId)).toEqual([
      'p-goal',
      'p-buy',
      'p-restock',
      'p-wanted'
    ]);

    const goalRow = view.allItems[0];
    expect(goalRow.reasons).toEqual(['below_goal']);
    expect(goalRow.unitPrice?.per).toBe('100g');
    expect(goalRow.unitPrice?.value).toBeCloseTo(1.1, 5);
    expect(goalRow.usual).toBe(14);
    expect(goalRow.low90).toBe(9.5);
    expect(goalRow.goal).toBe(12);

    const wantedRow = view.allItems[3];
    expect(wantedRow.reasons).toEqual(['wanted']);
    expect(wantedRow.collectionNote).toBe('2026 Case J');
    expect(wantedRow.showOwnedAction).toBe(true);
  });

  it('orders shop groups by how many products the user tracks at each shop, then AU shop priority', () => {
    const products: ProductView[] = [
      // 3 products tracked at Kmart (only 1 actionable)
      makeProduct({
        id: 'k1',
        name: 'Hot Wheels Civic',
        targetPrice: 3,
        links: [makeLink({ id: 'lk1', retailer: 'Kmart', url: 'https://www.kmart.com.au/1', latestPrice: 2 })]
      }),
      makeProduct({
        id: 'k2',
        name: 'Kmart Lamp',
        links: [makeLink({ id: 'lk2', retailer: 'Kmart', url: 'https://www.kmart.com.au/2', latestPrice: 20 })]
      }),
      makeProduct({
        id: 'k3',
        name: 'Kmart Towel',
        links: [makeLink({ id: 'lk3', retailer: 'Kmart', url: 'https://www.kmart.com.au/3', latestPrice: 12 })]
      }),
      // 1 product tracked at Bunnings (actionable)
      makeProduct({
        id: 'b1',
        name: 'Garden Hose',
        targetPrice: 35,
        links: [
          makeLink({ id: 'lb1', retailer: 'Bunnings', url: 'https://www.bunnings.com.au/1', latestPrice: 29 })
        ]
      }),
      // 1 product tracked at Woolworths (actionable) — ties with Bunnings on trackedCount (1), wins priority tie-break
      makeProduct({
        id: 'w1',
        name: 'Olive Oil 1L',
        targetPrice: 15,
        links: [
          makeLink({ id: 'lw1', retailer: 'Woolworths', url: 'https://www.woolworths.com.au/1', latestPrice: 12 })
        ]
      })
    ];

    const view = buildPocketView({
      products,
      watchItems: [],
      restockSuggestions: [],
      collectionMarks: [],
      now: NOW
    });

    expect(view.shops.map((shop) => shop.key)).toEqual(['kmart', 'woolworths', 'bunnings']);
    expect(view.shops[0].trackedCount).toBe(3);
  });

  it('places multi-shop Wanted/Restock items under each shop without duplicating in allItems, and keeps stale prices visible', () => {
    const products: ProductView[] = [
      makeProduct({
        id: 'hw-1',
        name: 'Hot Wheels 5-Pack',
        links: [
          makeLink({
            id: 'l-kmart',
            retailer: 'Kmart',
            url: 'https://www.kmart.com.au/hw5',
            latestPrice: 10,
            priceStale: false
          }),
          makeLink({
            id: 'l-target',
            retailer: 'Target',
            url: 'https://www.target.com.au/hw5',
            latestPrice: 9,
            priceStale: true,
            latestAt: '2026-11-15T00:00:00Z'
          })
        ]
      })
    ];

    const collectionMarks: CollectionMark[] = [
      {
        productId: 'hw-1',
        status: 'wanted',
        quantity: 1,
        note: null,
        updatedAt: '2026-12-01T00:00:00Z'
      }
    ];

    const view = buildPocketView({
      products,
      watchItems: [],
      restockSuggestions: [],
      collectionMarks,
      now: NOW
    });

    // Deduplicated in All view, preferring fresh Kmart over stale Target.
    expect(view.totalCount).toBe(1);
    expect(view.allItems[0].shopKey).toBe('kmart');
    expect(view.allItems[0].freshPrice).toBe(10);

    // Appears in both Kmart and Target pills, with Target showing muted stale Last seen info.
    const kmart = view.shops.find((s) => s.key === 'kmart');
    const target = view.shops.find((s) => s.key === 'target');
    expect(kmart?.items).toHaveLength(1);
    expect(target?.items).toHaveLength(1);
    expect(target?.items[0].isStale).toBe(true);
    expect(target?.items[0].displayPrice).toBe(9);
    expect(target?.items[0].staleAt).toBe('2026-11-15T00:00:00Z');
  });

  it('never marks a stale price as Below goal', () => {
    const products: ProductView[] = [
      makeProduct({
        id: 'stale-goal',
        name: 'Coffee Beans 1kg',
        targetPrice: 20,
        links: [
          makeLink({
            latestPrice: 15,
            priceStale: true,
            latestAt: '2026-11-01T00:00:00Z'
          })
        ]
      })
    ];

    const view = buildPocketView({
      products,
      watchItems: [],
      restockSuggestions: [],
      collectionMarks: [],
      now: NOW
    });

    expect(view.totalCount).toBe(0);
    expect(view.shops).toEqual([]);
  });

  it('combines multiple reasons on one shop row without duplicating the row', () => {
    const products: ProductView[] = [
      makeProduct({
        id: 'combo',
        name: 'Matchbox Moving Parts Porsche',
        targetPrice: 5,
        links: [
          makeLink({
            retailer: 'Target',
            url: 'https://www.target.com.au/p/mbx',
            latestPrice: 4
          })
        ]
      })
    ];

    const watchItems: WatchItem[] = [
      makeWatchItem({
        id: 'combo',
        name: 'Matchbox Moving Parts Porsche',
        shop: 'Target',
        url: 'https://www.target.com.au/p/mbx',
        price: 4,
        verdict: 'real_discount',
        usual: 6,
        saving: 0.33
      })
    ];

    const collectionMarks: CollectionMark[] = [
      {
        productId: 'combo',
        status: 'wanted',
        quantity: 1,
        note: 'Mix 3',
        updatedAt: '2026-12-01T00:00:00Z'
      }
    ];

    const view = buildPocketView({
      products,
      watchItems,
      restockSuggestions: [],
      collectionMarks,
      now: NOW
    });

    expect(view.totalCount).toBe(1);
    expect(view.shops).toHaveLength(1);
    expect(view.shops[0].items[0].reasons).toEqual(['below_goal', 'buy_now', 'wanted']);
  });
});

describe('buildPocketFacts', () => {
  it('omits Usual and 90d low when they match the current price, and shows them when they differ', () => {
    const base = {
      freshPrice: 7.3,
      displayPrice: 7.3,
      isStale: false,
      unitPrice: { value: 3.65, per: 'L' as const },
      usual: 7.3,
      low90: 7.3,
      goal: 7.5
    };

    expect(buildPocketFacts(base, formatMoney, formatUnitPrice)).toEqual([
      '$3.65 / L',
      'Goal $7.50'
    ]);

    expect(
      buildPocketFacts({ ...base, usual: 9.0, low90: 6.5 }, formatMoney, formatUnitPrice)
    ).toEqual(['$3.65 / L', 'Usual $9.00', '90d low $6.50', 'Goal $7.50']);

    expect(
      buildPocketFacts({ ...base, usual: 9.0, low90: 7.3000001 }, formatMoney, formatUnitPrice)
    ).toEqual(['$3.65 / L', 'Usual $9.00', 'Goal $7.50']);
  });

  it('uses the selected RMB formatter for unit price, Usual, and 90d low while keeping Goal in AUD', () => {
    const rmbPrice = (v: number) => formatDisplayMoney(v, 'RMB', 4.65);
    const rmbUnit = (u: { value: number; per: '100g' | 'L' | 'each' }) =>
      formatUnitPrice(u, 'RMB', 4.65);

    expect(
      buildPocketFacts(
        {
          freshPrice: 7.3,
          displayPrice: 7.3,
          isStale: false,
          unitPrice: { value: 3.65, per: 'L' },
          usual: 10,
          low90: 7.3,
          goal: 7.5
        },
        rmbPrice,
        rmbUnit
      )
    ).toEqual(['≈ ¥17 / L', 'Usual ≈ ¥47', 'Goal $7.50']);
  });

  it('keeps Usual and 90d low when no current price is shown', () => {
    expect(
      buildPocketFacts(
        {
          freshPrice: null,
          displayPrice: null,
          isStale: false,
          unitPrice: null,
          usual: 7.3,
          low90: 6.5,
          goal: null
        },
        formatMoney,
        formatUnitPrice
      )
    ).toEqual(['Usual $7.30', '90d low $6.50']);
  });
});
