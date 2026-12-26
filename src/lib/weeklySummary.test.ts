import { describe, expect, it } from 'vitest';

import type { OverviewResponse } from '@/lib/overview';
import type { LinkView, ProductView } from '@/lib/types';
import { buildWeeklySummary } from '@/lib/weeklySummary';

const NOW_MS = Date.parse('2026-12-26T01:00:00.000Z');
const FRESH_AT = '2026-12-25T02:00:00.000Z';

function makeLink(partial: Partial<LinkView> & { id: string; retailer: string; url: string }): LinkView {
  return {
    isActive: true,
    stockStatus: 'in_stock',
    latestPrice: 10,
    priceStale: false,
    latestAt: FRESH_AT,
    imageUrl: null,
    imageCandidates: [],
    createdAt: '2026-10-01T00:00:00.000Z',
    ...partial
  };
}

function makeProduct(partial: Partial<ProductView> & { id: string; name: string }): ProductView {
  return {
    categoryId: null,
    categoryName: null,
    targetPrice: null,
    imageUrl: null,
    lowestPrice: 10,
    lowestRetailer: 'Kmart',
    links: [makeLink({ id: `lnk-${partial.id}`, retailer: 'Kmart', url: `https://www.kmart.com.au/p/${partial.id}` })],
    ...partial
  };
}

function makeOverview(partial: Partial<OverviewResponse> = {}): OverviewResponse {
  return {
    trackedCount: 3,
    belowGoalCount: 0,
    droppedThisWeekCount: 0,
    sparklines: {
      tracked: [100, 100, 100, 100, 100, 100, 100, 100],
      belowGoal: [0, 0, 0, 0, 0, 0, 0, 0],
      dropped: [0, 0, 0, 0, 0, 0, 0, 0]
    },
    biggestDrops: [],
    newlyBelowGoal: [],
    usualPriceRises: [],
    ...partial
  };
}

describe('buildWeeklySummary', () => {
  it('returns null when there are no tracked products', () => {
    expect(
      buildWeeklySummary({
        overview: makeOverview({ trackedCount: 0 }),
        status: 'ready',
        products: []
      })
    ).toBeNull();
  });

  it('returns loading state while overview is fetching', () => {
    expect(
      buildWeeklySummary({
        overview: null,
        status: 'loading',
        products: [makeProduct({ id: 'p1', name: 'Kettle' })]
      })
    ).toEqual({ kind: 'loading' });
  });

  it('returns null on error with no overview', () => {
    expect(
      buildWeeklySummary({
        overview: null,
        status: 'error',
        products: [makeProduct({ id: 'p1', name: 'Kettle' })]
      })
    ).toBeNull();
  });

  it('summarises drops, newly below goal, new series finds, usual rises, and top drop', () => {
    const products = [
      makeProduct({
        id: 'p1',
        name: 'Hot Wheels 5-Pack Cars',
        targetPrice: 10,
        links: [makeLink({ id: 'l1', retailer: 'Kmart', url: 'https://www.kmart.com.au/p/1', latestPrice: 8 })]
      }),
      makeProduct({
        id: 'p2',
        name: 'Coffee Beans',
        targetPrice: 20,
        links: [makeLink({ id: 'l2', retailer: 'Coles', url: 'https://www.coles.com.au/p/2', latestPrice: 24 })]
      })
    ];

    const overview = makeOverview({
      trackedCount: 2,
      belowGoalCount: 1,
      droppedThisWeekCount: 2,
      newFindsThisWeekCount: 3,
      biggestDrops: [
        {
          productId: 'p1',
          linkId: 'l1',
          name: 'Hot Wheels 5-Pack Cars',
          retailer: 'Kmart',
          oldPrice: 11,
          newPrice: 8
        }
      ],
      newlyBelowGoal: [
        {
          productId: 'p1',
          linkId: 'l1',
          name: 'Hot Wheels 5-Pack Cars',
          retailer: 'Kmart',
          oldPrice: 11,
          newPrice: 8
        }
      ],
      usualPriceRises: [
        {
          productId: 'p2',
          linkId: 'l2',
          name: 'Coffee Beans',
          retailer: 'Coles',
          oldPrice: 20,
          newPrice: 24,
          at: '2026-12-20T02:00:00.000Z'
        }
      ]
    });

    const summary = buildWeeklySummary({ overview, status: 'ready', products, nowMs: NOW_MS });
    expect(summary?.kind).toBe('ready');
    if (summary?.kind !== 'ready') return;

    expect(summary.hasChanges).toBe(true);
    expect(summary.facts.map((f) => f.label)).toEqual([
      '2 price drops',
      '1 newly below goal',
      '3 new series finds',
      '1 usual price up'
    ]);
    expect(summary.topDrop).toEqual({
      productId: 'p1',
      name: 'Hot Wheels 5-Pack Cars',
      retailer: 'Kmart',
      oldPrice: 11,
      newPrice: 8,
      savedAmount: 3,
      pctDrop: 27
    });
    expect(summary.latestCheckedLabel).toBe('25 Dec');
  });

  it('shows steady below-goal count and ignores paused shops for latest checked date', () => {
    const products = [
      makeProduct({
        id: 'p1',
        name: 'Dish Tabs',
        targetPrice: 25,
        links: [
          makeLink({
            id: 'l-kmart',
            retailer: 'Kmart',
            url: 'https://www.kmart.com.au/p/tabs',
            latestPrice: 22,
            latestAt: '2026-12-22T02:00:00.000Z'
          }),
          makeLink({
            id: 'l-woolies',
            retailer: 'Woolworths',
            url: 'https://www.woolworths.com.au/shop/productdetails/tabs',
            latestPrice: 21,
            latestAt: '2026-12-25T05:00:00.000Z'
          })
        ]
      })
    ];

    const summary = buildWeeklySummary({
      overview: makeOverview({ trackedCount: 1, belowGoalCount: 1 }),
      status: 'ready',
      products,
      nowMs: NOW_MS
    });

    expect(summary?.kind).toBe('ready');
    if (summary?.kind !== 'ready') return;

    expect(summary.hasChanges).toBe(false);
    expect(summary.facts.map((f) => f.label)).toEqual(['1 below goal']);
    expect(summary.topDrop).toBeNull();
    expect(summary.latestCheckedLabel).toBe('22 Dec');
  });

  it('handles singular counts cleanly', () => {
    const products = [makeProduct({ id: 'p1', name: 'Kettle' })];
    const summary = buildWeeklySummary({
      overview: makeOverview({
        trackedCount: 1,
        droppedThisWeekCount: 1,
        newFindsThisWeekCount: 1
      }),
      status: 'ready',
      products,
      nowMs: NOW_MS
    });

    expect(summary?.kind).toBe('ready');
    if (summary?.kind !== 'ready') return;

    expect(summary.facts.map((f) => f.label)).toEqual(['1 price drop', '1 new series find']);
  });
});
