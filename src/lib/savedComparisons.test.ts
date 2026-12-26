import { describe, expect, it } from 'vitest';

import {
  evaluateSavedComparison,
  MAX_SAVED_COMPARISONS,
  parseSavedComparisons,
  parseSavedComparisonsBody,
  suggestQuickComparisonDrafts,
  type ComparisonWatchSnapshot,
  type SavedComparison
} from './savedComparisons';
import type { LinkView, ProductView } from './types';

function makeLink(partial: {
  id: string;
  retailer: string;
  url: string;
  price?: number | null;
  stale?: boolean;
  at?: string | null;
  stock?: LinkView['stockStatus'];
  packSize?: string | null;
  active?: boolean;
}): LinkView {
  return {
    id: partial.id,
    retailer: partial.retailer,
    url: partial.url,
    isActive: partial.active ?? true,
    stockStatus: partial.stock ?? 'in_stock',
    latestPrice: partial.price ?? null,
    priceStale: partial.stale ?? false,
    latestAt: partial.at ?? '2026-12-25T02:00:00.000Z',
    packSize: partial.packSize ?? null,
    imageUrl: null,
    imageCandidates: [],
    createdAt: '2026-09-01T00:00:00.000Z'
  };
}

function makeProduct(partial: {
  id: string;
  name: string;
  categoryName?: string | null;
  targetPrice?: number | null;
  links: LinkView[];
}): ProductView {
  return {
    id: partial.id,
    name: partial.name,
    categoryId: partial.categoryName ? `cat-${partial.categoryName.toLowerCase()}` : null,
    categoryName: partial.categoryName ?? null,
    targetPrice: partial.targetPrice ?? null,
    imageUrl: null,
    lowestPrice: null,
    lowestRetailer: null,
    links: partial.links
  };
}

describe('savedComparisons parsing and validation', () => {
  it('parses valid stored comparisons and ignores malformed rows', () => {
    const parsed = parseSavedComparisons({
      comparisons: [
        {
          id: 'cmp-coffee',
          name: '  Coffee   per 100g ',
          compareBy: 'unit',
          productIds: ['p-1', 'p-2', 'p-1'],
          updatedAt: '2026-12-25T05:00:00.000Z'
        },
        {
          id: 'cmp-too-few',
          name: 'Only one',
          compareBy: 'price',
          productIds: ['p-1']
        },
        {
          id: 'bad id with spaces',
          name: 'Invalid id',
          compareBy: 'price',
          productIds: ['p-1', 'p-2']
        },
        {
          id: 'cmp-coffee',
          name: 'Duplicate id',
          compareBy: 'price',
          productIds: ['p-2', 'p-3']
        }
      ]
    });

    expect(parsed).toEqual([
      {
        id: 'cmp-coffee',
        name: 'Coffee per 100g',
        compareBy: 'unit',
        productIds: ['p-1', 'p-2'],
        updatedAt: '2026-12-25T05:00:00.000Z'
      }
    ]);
  });

  it('strictly validates PUT payloads', () => {
    const valid = parseSavedComparisonsBody(
      {
        comparisons: [
          {
            id: 'cmp-1',
            name: 'Coffee',
            compareBy: 'unit',
            productIds: ['p-1', 'p-2']
          }
        ]
      },
      '2026-12-26T00:00:00.000Z'
    );
    expect(valid).toEqual([
      {
        id: 'cmp-1',
        name: 'Coffee',
        compareBy: 'unit',
        productIds: ['p-1', 'p-2'],
        updatedAt: '2026-12-26T00:00:00.000Z'
      }
    ]);

    expect(parseSavedComparisonsBody(null)).toBeNull();
    expect(parseSavedComparisonsBody({ comparisons: 'bad' })).toBeNull();
    expect(
      parseSavedComparisonsBody({
        comparisons: [{ id: 'cmp-1', name: ' ', compareBy: 'price', productIds: ['p-1', 'p-2'] }]
      })
    ).toBeNull();
    expect(
      parseSavedComparisonsBody({
        comparisons: [{ id: 'cmp-1', name: 'One item', compareBy: 'price', productIds: ['p-1'] }]
      })
    ).toBeNull();
    expect(
      parseSavedComparisonsBody({
        comparisons: [
          { id: 'cmp-1', name: 'Bad mode', compareBy: 'weight', productIds: ['p-1', 'p-2'] }
        ]
      })
    ).toBeNull();
    expect(
      parseSavedComparisonsBody({
        comparisons: [
          { id: 'cmp-1', name: 'A', compareBy: 'price', productIds: ['p-1', 'p-2'] },
          { id: 'cmp-1', name: 'B', compareBy: 'price', productIds: ['p-1', 'p-2'] }
        ]
      })
    ).toBeNull();

    const tooMany = Array.from({ length: MAX_SAVED_COMPARISONS + 1 }, (_, i) => ({
      id: `cmp-${i}`,
      name: `Set ${i}`,
      compareBy: 'price' as const,
      productIds: ['p-1', 'p-2']
    }));
    expect(parseSavedComparisonsBody({ comparisons: tooMany })).toBeNull();
  });
});

describe('evaluateSavedComparison', () => {
  const moccona = makeProduct({
    id: 'p-moccona',
    name: 'Moccona Classic Medium Roast 400g',
    categoryName: 'Pantry',
    targetPrice: 24,
    links: [
      makeLink({
        id: 'l-moc-coles',
        retailer: 'Coles',
        url: 'https://www.coles.com.au/product/moccona-400g',
        price: 22
      })
    ]
  });

  const nescafe = makeProduct({
    id: 'p-nescafe',
    name: 'Nescafe Gold Smooth 200g',
    categoryName: 'Pantry',
    targetPrice: 12,
    links: [
      makeLink({
        id: 'l-nes-kmart',
        retailer: 'Kmart',
        url: 'https://www.kmart.com.au/product/nescafe-gold-200g',
        price: 14
      })
    ]
  });

  const pausedCoffee = makeProduct({
    id: 'p-ww-coffee',
    name: 'Lavazza Oro Ground Coffee 250g',
    categoryName: 'Pantry',
    links: [
      makeLink({
        id: 'l-lav-ww',
        retailer: 'Woolworths',
        url: 'https://www.woolworths.com.au/shop/productdetails/lavazza-250g',
        price: 6,
        stale: false,
        at: '2026-12-07T02:00:00.000Z'
      })
    ]
  });

  const staleCoffee = makeProduct({
    id: 'p-stale',
    name: 'Vittoria Espresso 500g',
    categoryName: 'Pantry',
    links: [
      makeLink({
        id: 'l-vit-coles',
        retailer: 'Coles',
        url: 'https://www.coles.com.au/product/vittoria-500g',
        price: 9,
        stale: true,
        at: '2026-12-10T02:00:00.000Z'
      })
    ]
  });

  it('ranks different pack sizes by unit price and keeps paused/stale prices honest without winning', () => {
    const comparison: SavedComparison = {
      id: 'cmp-coffee',
      name: 'Coffee per 100g',
      compareBy: 'unit',
      productIds: ['p-nescafe', 'p-moccona', 'p-ww-coffee', 'p-stale', 'p-deleted'],
      updatedAt: '2026-12-26T00:00:00.000Z'
    };

    const watch = new Map<string, ComparisonWatchSnapshot>([
      [
        'p-moccona',
        {
          id: 'p-moccona',
          usual: 28,
          saving: 0.21,
          verdict: 'real_discount',
          allTimeLow: { price: 20, at: '2026-10-12' },
          position: { level: 'low', days: 40, cheaperThanPct: 90 }
        }
      ]
    ]);

    const evaluated = evaluateSavedComparison(
      comparison,
      [moccona, nescafe, pausedCoffee, staleCoffee],
      watch
    );

    expect(evaluated.effectiveBy).toBe('unit');
    expect(evaluated.unitPer).toBe('100g');
    expect(evaluated.unitFallbackReason).toBeNull();
    expect(evaluated.comparedCount).toBe(2);
    expect(evaluated.missingProductCount).toBe(1);
    // Moccona is $22 / 400g = $5.50/100g vs Nescafe $14 / 200g = $7.00/100g.
    expect(evaluated.winner?.product.id).toBe('p-moccona');
    expect(evaluated.rows.map((r) => r.product.id)).toEqual([
      'p-moccona',
      'p-nescafe',
      'p-stale',
      'p-ww-coffee'
    ]);

    const mocRow = evaluated.rows[0];
    expect(mocRow.isWinner).toBe(true);
    expect(mocRow.belowGoal).toBe(true);
    expect(mocRow.realSale).toBe(true);
    expect(mocRow.usual).toBe(28);

    const nesRow = evaluated.rows[1];
    expect(nesRow.isWinner).toBe(false);
    expect(nesRow.unitExtraAmount).toBe(1.5);
    expect(nesRow.extraPct).toBe(27);

    // Stale and paused prices stay visible but never win Cheapest.
    expect(evaluated.rows[2].state).toBe('stale');
    expect(evaluated.rows[2].price).toBe(9);
    expect(evaluated.rows[2].isWinner).toBe(false);

    expect(evaluated.rows[3].state).toBe('paused');
    expect(evaluated.rows[3].isPaused).toBe(true);
    expect(evaluated.rows[3].price).toBe(6);
    expect(evaluated.rows[3].isWinner).toBe(false);
  });

  it('falls back transparently to sticker price when units are mixed or missing', () => {
    const pods = makeProduct({
      id: 'p-pods',
      name: 'LOr Espresso Capsules 20 Pack',
      links: [
        makeLink({
          id: 'l-pods',
          retailer: 'Coles',
          url: 'https://www.coles.com.au/product/lor-20pk',
          price: 11
        })
      ]
    });

    const mixedEval = evaluateSavedComparison(
      {
        id: 'cmp-mixed',
        name: 'Coffee options',
        compareBy: 'unit',
        productIds: ['p-moccona', 'p-pods'],
        updatedAt: '2026-12-26T00:00:00.000Z'
      },
      [moccona, pods]
    );
    expect(mixedEval.effectiveBy).toBe('price');
    expect(mixedEval.unitFallbackReason).toBe('mixed_units');
    expect(mixedEval.winner?.product.id).toBe('p-pods');
    expect(mixedEval.rows[1].extraAmount).toBe(11);

    const unsized = makeProduct({
      id: 'p-kettle',
      name: 'Anko Glass Kettle',
      links: [
        makeLink({
          id: 'l-kettle',
          retailer: 'Kmart',
          url: 'https://www.kmart.com.au/product/anko-kettle',
          price: 29
        })
      ]
    });

    const missingEval = evaluateSavedComparison(
      {
        id: 'cmp-missing',
        name: 'Unsized',
        compareBy: 'unit',
        productIds: ['p-moccona', 'p-kettle'],
        updatedAt: '2026-12-26T00:00:00.000Z'
      },
      [moccona, unsized]
    );
    expect(missingEval.effectiveBy).toBe('price');
    expect(missingEval.unitFallbackReason).toBe('missing_units');
  });

  it('detects ties without naming an arbitrary winner', () => {
    const alt = makeProduct({
      id: 'p-alt',
      name: 'Alt Coffee 400g',
      links: [
        makeLink({
          id: 'l-alt',
          retailer: 'Target',
          url: 'https://www.target.com.au/p/alt-coffee',
          price: 22
        })
      ]
    });

    const evaluated = evaluateSavedComparison(
      {
        id: 'cmp-tie',
        name: 'Tie check',
        compareBy: 'price',
        productIds: ['p-moccona', 'p-alt'],
        updatedAt: '2026-12-26T00:00:00.000Z'
      },
      [moccona, alt]
    );
    expect(evaluated.isTie).toBe(true);
    expect(evaluated.winner).toBeNull();
    expect(evaluated.rows.every((r) => !r.isWinner)).toBe(true);
  });

  it('suggests quick drafts from existing tracked categories', () => {
    const drafts = suggestQuickComparisonDrafts([moccona, nescafe]);
    expect(drafts).toEqual([
      {
        key: 'pantry',
        name: 'Pantry',
        compareBy: 'unit',
        productIds: ['p-moccona', 'p-nescafe']
      }
    ]);
  });
});
