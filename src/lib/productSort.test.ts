import { describe, expect, it } from 'vitest';

import {
  categoryTone,
  groupProductsByCategory,
  hitsTarget,
  metricsFromOverview,
  moveItem,
  parseProductSortMode,
  productDiscountVsUsual,
  productDropPct,
  sortCategoryGroups,
  sortProducts,
  syncOrderList,
  type ProductPriceMetricsMap
} from './productSort';
import type { OverviewResponse } from './overview';
import type { ProductView } from './types';

function makeProduct(partial: Partial<ProductView> & { id: string; name: string }): ProductView {
  return {
    categoryId: null,
    categoryName: null,
    targetPrice: null,
    imageUrl: null,
    lowestPrice: null,
    lowestRetailer: null,
    links: [],
    ...partial
  };
}

describe('categoryTone', () => {
  it('returns a deterministic tone class for a category name', () => {
    const first = categoryTone('Toys');
    expect(first).toMatch(/^tone-(mint|sky|peach|lilac|sand|rose|teal)$/);
    expect(categoryTone('Toys')).toBe(first);
    expect(categoryTone('')).toBe('tone-mint');
  });
});

describe('groupProductsByCategory', () => {
  it('groups products by category name, defaulting missing names to Uncategorised, and sorts items within each group', () => {
    const products = [
      makeProduct({ id: '1', name: 'Zebra', categoryName: 'Toys', targetPrice: 10, lowestPrice: 12 }),
      makeProduct({ id: '2', name: 'Apple', categoryName: 'Toys', targetPrice: 10, lowestPrice: 12 }),
      makeProduct({ id: '3', name: 'Deal Car', categoryName: 'Toys', targetPrice: 10, lowestPrice: 8 }),
      makeProduct({ id: '4', name: 'Soap', categoryName: null })
    ];

    const groups = groupProductsByCategory(products);
    expect(groups.map((g) => g.category)).toEqual(['Toys', 'Uncategorised']);
    expect(groups[0].products.map((p) => p.id)).toEqual(['3', '2', '1']);
    expect(groups[1].products.map((p) => p.id)).toEqual(['4']);
  });
});

describe('productSort helpers', () => {
  it('detects products at or below goal price', () => {
    expect(hitsTarget(makeProduct({ id: '1', name: 'A', targetPrice: 10, lowestPrice: 10 }))).toBe(true);
    expect(hitsTarget(makeProduct({ id: '2', name: 'B', targetPrice: 10, lowestPrice: 9.5 }))).toBe(true);
    expect(hitsTarget(makeProduct({ id: '3', name: 'C', targetPrice: 10, lowestPrice: 10.5 }))).toBe(false);
    expect(hitsTarget(makeProduct({ id: '4', name: 'D', targetPrice: null, lowestPrice: 5 }))).toBe(false);
  });

  it('sorts products with deals first then alphabetically', () => {
    const sorted = sortProducts([
      makeProduct({ id: '1', name: 'Beta', targetPrice: 10, lowestPrice: 12 }),
      makeProduct({ id: '2', name: 'Alpha', targetPrice: 10, lowestPrice: 12 }),
      makeProduct({ id: '3', name: 'Gamma', targetPrice: 10, lowestPrice: 9 })
    ]);
    expect(sorted.map((p) => p.id)).toEqual(['3', '2', '1']);
  });

  it('orders pinned, otherOrder, deals, alphabetical, and Uncategorised last', () => {
    const groups = [
      { category: 'Uncategorised', products: [makeProduct({ id: '1', name: 'U' })] },
      { category: 'Pantry', products: [makeProduct({ id: '2', name: 'P' })] },
      { category: 'Toys', products: [makeProduct({ id: '3', name: 'T' })] }
    ];
    expect(sortCategoryGroups(groups, ['Pantry'], []).map((g) => g.category)).toEqual([
      'Pantry',
      'Toys',
      'Uncategorised'
    ]);
  });

  it('moves items and syncs order lists without mutating inputs', () => {
    const list = ['a', 'b', 'c'];
    expect(moveItem(list, 0, 2)).toEqual(['b', 'c', 'a']);
    expect(list).toEqual(['a', 'b', 'c']);
    expect(syncOrderList(['c', 'missing', 'a'], ['a', 'b', 'c'])).toEqual(['c', 'a', 'b']);
  });
});

describe('dashboard price-drop and vs-usual sorting', () => {
  it('parses stored sort modes safely and defaults unknown values', () => {
    expect(parseProductSortMode('default')).toBe('default');
    expect(parseProductSortMode('biggest-drop')).toBe('biggest-drop');
    expect(parseProductSortMode('vs-usual')).toBe('vs-usual');
    expect(parseProductSortMode('')).toBe('default');
    expect(parseProductSortMode('price-asc')).toBe('default');
    expect(parseProductSortMode(null)).toBe('default');
    expect(parseProductSortMode(undefined)).toBe('default');
  });

  it('orders by biggest drop descending, keeps stale/missing data visible at the end, and does not mutate input', () => {
    const items = [
      makeProduct({ id: 'missing', name: 'Apple (no history)', lowestPrice: 12 }),
      makeProduct({ id: 'small-drop', name: 'Coffee', lowestPrice: 18 }),
      makeProduct({
        id: 'stale',
        name: 'Batteries (stale)',
        lowestPrice: null,
        links: [
          {
            id: 'l-stale',
            retailer: 'Target',
            url: 'https://www.target.com.au/p/bat',
            isActive: true,
            stockStatus: 'in_stock',
            latestPrice: 15,
            priceStale: true,
            latestAt: '2026-10-20T00:00:00.000Z',
            imageUrl: null,
            imageCandidates: [],
            createdAt: null
          }
        ]
      }),
      makeProduct({ id: 'rise', name: 'Milk', lowestPrice: 5.5 }),
      makeProduct({ id: 'big-drop', name: 'Dishwasher tabs', lowestPrice: 20 }),
      makeProduct({ id: 'flat', name: 'Toaster', lowestPrice: 29 })
    ];
    const metrics: ProductPriceMetricsMap = {
      'small-drop': { dropPct: 0.1 },
      'big-drop': { dropPct: 0.35 },
      flat: { dropPct: 0 },
      rise: { dropPct: -0.1 },
      // Even if a stale entry had cached metrics, null lowestPrice keeps it last.
      stale: { dropPct: 0.9 }
    };

    const originalIds = items.map((p) => p.id);
    const sorted = sortProducts(items, 'biggest-drop', metrics);
    expect(items.map((p) => p.id)).toEqual(originalIds);
    expect(sorted.map((p) => p.id)).toEqual([
      'big-drop',
      'small-drop',
      'flat',
      'rise',
      'missing',
      'stale'
    ]);
    // Stale item remains present in the list.
    expect(sorted.some((p) => p.id === 'stale')).toBe(true);
  });

  it('orders by lowest price vs usual descending with missing data last', () => {
    const items = [
      makeProduct({ id: 'no-usual', name: 'Alpha', lowestPrice: 10 }),
      makeProduct({ id: 'above-usual', name: 'Beta', lowestPrice: 11 }),
      makeProduct({ id: 'half-off', name: 'Gamma', lowestPrice: 10 }),
      makeProduct({ id: 'small-off', name: 'Delta', lowestPrice: 18 }),
      makeProduct({ id: 'at-usual', name: 'Epsilon', lowestPrice: 20 })
    ];
    const metrics: ProductPriceMetricsMap = {
      'above-usual': { usualPrice: 10 },
      'half-off': { usualPrice: 20 },
      'small-off': { discountVsUsual: 0.1 },
      'at-usual': { discountVsUsual: 0 },
      'no-usual': { usualPrice: null, discountVsUsual: null }
    };

    const sorted = sortProducts(items, 'vs-usual', metrics);
    expect(sorted.map((p) => p.id)).toEqual([
      'half-off',
      'small-off',
      'at-usual',
      'above-usual',
      'no-usual'
    ]);
  });

  it('breaks ties by goal hit, then name, and stays stable for identical keys', () => {
    const items = [
      makeProduct({ id: 'tie-z', name: 'Zebra', targetPrice: 5, lowestPrice: 10 }),
      makeProduct({ id: 'tie-a-2', name: 'Same', targetPrice: 5, lowestPrice: 10 }),
      makeProduct({ id: 'tie-a-1', name: 'Same', targetPrice: 5, lowestPrice: 10 }),
      makeProduct({ id: 'tie-goal', name: 'Yellow', targetPrice: 12, lowestPrice: 10 }),
      makeProduct({ id: 'missing-2', name: 'Dup', lowestPrice: 10 }),
      makeProduct({ id: 'missing-1', name: 'Dup', lowestPrice: 10 })
    ];
    const metrics: ProductPriceMetricsMap = {
      'tie-z': { dropPct: 0.25 },
      'tie-a-2': { dropPct: 0.25 },
      'tie-a-1': { dropPct: 0.25 },
      'tie-goal': { dropPct: 0.25 }
    };

    const sorted = sortProducts(items, 'biggest-drop', metrics);
    // Goal hit first, then alphabetical, preserving input order for identical names.
    expect(sorted.map((p) => p.id)).toEqual([
      'tie-goal',
      'tie-a-2',
      'tie-a-1',
      'tie-z',
      'missing-2',
      'missing-1'
    ]);
  });

  it('computes ratios from previousPrice / usualPrice and guards invalid values', () => {
    const p = makeProduct({ id: 'p1', name: 'Kettle', lowestPrice: 15 });
    expect(productDropPct(p, { p1: { previousPrice: 20 } })).toBe(0.25);
    expect(productDiscountVsUsual(p, { p1: { usualPrice: 30 } })).toBe(0.5);
    expect(productDropPct(p, { p1: { previousPrice: 0 } })).toBeNull();
    expect(productDropPct(p, { p1: { dropPct: Number.NaN } })).toBeNull();
    expect(productDiscountVsUsual(p, { p1: { usualPrice: -5 } })).toBeNull();
    expect(productDiscountVsUsual(makeProduct({ id: 'p2', name: 'Stale', lowestPrice: null }), { p2: { usualPrice: 20 } })).toBeNull();
  });

  it('falls back to overview biggestDrops when productMetrics is absent', () => {
    const overview: OverviewResponse = {
      trackedCount: 1,
      belowGoalCount: 0,
      droppedThisWeekCount: 1,
      sparklines: { tracked: [], belowGoal: [], dropped: [] },
      biggestDrops: [
        { productId: 'p1', linkId: 'l1', name: 'Tea', retailer: 'Coles', oldPrice: 10, newPrice: 7.5 }
      ],
      newlyBelowGoal: [],
      usualPriceRises: []
    };
    expect(metricsFromOverview(overview)).toEqual({
      p1: { previousPrice: 10, dropPct: 0.25 }
    });
    expect(metricsFromOverview(null)).toEqual({});
  });

  it('orders unordered category groups by active sort metric while respecting pinned and otherOrder', () => {
    const groups = [
      { category: 'Pantry', products: [makeProduct({ id: 'p1', name: 'Coffee', lowestPrice: 20 })] },
      { category: 'Household', products: [makeProduct({ id: 'p2', name: 'Tabs', lowestPrice: 20 })] },
      { category: 'Toys', products: [makeProduct({ id: 'p3', name: 'Car', lowestPrice: 10 })] },
      { category: 'Electronics', products: [makeProduct({ id: 'p4', name: 'Cable', lowestPrice: 10 })] }
    ];
    const metrics: ProductPriceMetricsMap = {
      p1: { dropPct: 0.1 },
      p2: { dropPct: 0.4 },
      p3: { dropPct: 0.05 }
    };

    expect(
      sortCategoryGroups(groups, ['Toys'], [], 'biggest-drop', metrics).map((g) => g.category)
    ).toEqual(['Toys', 'Household', 'Pantry', 'Electronics']);

    // Explicit otherOrder still wins over sort metric.
    expect(
      sortCategoryGroups(groups, ['Toys'], ['Pantry', 'Household'], 'biggest-drop', metrics).map(
        (g) => g.category
      )
    ).toEqual(['Toys', 'Pantry', 'Household', 'Electronics']);
  });
});
