import { describe, expect, it } from 'vitest';

import { SHOP_GROUPS, summariseGroup } from './basket';
import type { CollectionMark } from './collection';
import type { Suggestion } from './restock';
import {
  assembleTripRuns,
  buildSharedTrips,
  buildWantedCollection,
  filterSummaryForTrip,
  isRowBelowGoal,
  MAX_TRIP_ITEMS,
  parsePartnerTab,
  parseShopGroupParam,
  parseTripRunInput,
  resolveTripItemShops,
  suggestTripProductIds,
  type TripRun
} from './tripRun';
import type { LinkView, ProductView } from './types';

const ID_1 = '11111111-1111-4111-8111-111111111111';
const ID_2 = '22222222-2222-4222-8222-222222222222';
const ID_3 = '33333333-3333-4333-8333-333333333333';
const ID_4 = '44444444-4444-4444-8444-444444444444';
const TRIP_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const TRIP_2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const SUPERMARKETS = SHOP_GROUPS.find((g) => g.key === 'supermarkets')!;

function makeLink(overrides: Partial<LinkView>): LinkView {
  return {
    id: 'link-1',
    retailer: 'Coles',
    url: 'https://www.coles.com.au/product/test-1',
    isActive: true,
    latestPrice: 5,
    latestAt: '2026-12-06T00:00:00Z',
    priceStale: false,
    stockStatus: 'in_stock',
    imageUrl: null,
    imageCandidates: [],
    createdAt: '2026-12-01T00:00:00Z',
    packSize: null,
    ...overrides
  };
}

function makeProduct(overrides: Partial<ProductView>): ProductView {
  return {
    id: ID_1,
    name: 'Dishwasher Tablets 40 Pack',
    categoryId: null,
    categoryName: 'Groceries',
    targetPrice: 12,
    imageUrl: null,
    lowestPrice: 10,
    lowestRetailer: 'Coles',
    links: [
      makeLink({ id: 'l-coles', retailer: 'Coles', url: 'https://www.coles.com.au/p/1', latestPrice: 10 }),
      makeLink({ id: 'l-ww', retailer: 'Woolworths', url: 'https://www.woolworths.com.au/p/1', latestPrice: 12 })
    ],
    ...overrides
  };
}

describe('parseTripRunInput', () => {
  it('accepts valid shop group and deduplicated UUID product IDs', () => {
    const res = parseTripRunInput({
      shopGroup: 'supermarkets',
      productIds: [ID_1, ID_2, ID_1]
    });
    expect(res).toEqual({
      ok: true,
      value: { shopGroup: 'supermarkets', productIds: [ID_1, ID_2] }
    });
  });

  it('rejects unknown shop groups, empty lists, non-UUIDs, and oversized lists', () => {
    expect(parseTripRunInput(null).ok).toBe(false);
    expect(parseTripRunInput({ shopGroup: 'unknown', productIds: [ID_1] }).ok).toBe(false);
    expect(parseTripRunInput({ shopGroup: 'supermarkets', productIds: [] }).ok).toBe(false);
    expect(parseTripRunInput({ shopGroup: 'supermarkets', productIds: ['not-a-uuid'] }).ok).toBe(false);

    const tooMany = Array.from({ length: MAX_TRIP_ITEMS + 1 }, (_, i) =>
      `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`
    );
    expect(parseTripRunInput({ shopGroup: 'supermarkets', productIds: tooMany }).ok).toBe(false);
  });
});

describe('parseShopGroupParam & parsePartnerTab', () => {
  it('validates shop group params safely', () => {
    expect(parseShopGroupParam('supermarkets')).toBe('supermarkets');
    expect(parseShopGroupParam(['variety', 'supermarkets'])).toBe('variety');
    expect(parseShopGroupParam('bogus')).toBeNull();
    expect(parseShopGroupParam(undefined)).toBeNull();
  });

  it('defaults unknown partner tabs to list', () => {
    expect(parsePartnerTab(undefined)).toBe('list');
    expect(parsePartnerTab('list')).toBe('list');
    expect(parsePartnerTab('trip')).toBe('trip');
    expect(parsePartnerTab('wanted')).toBe('wanted');
    expect(parsePartnerTab(['trip'])).toBe('trip');
    expect(parsePartnerTab('edit')).toBe('list');
  });
});

describe('filterSummaryForTrip & resolveTripItemShops', () => {
  const p1 = makeProduct({
    id: ID_1,
    name: 'Dishwasher Tablets',
    links: [
      makeLink({ id: '1c', retailer: 'Coles', url: 'https://www.coles.com.au/p/1', latestPrice: 10 }),
      makeLink({ id: '1w', retailer: 'Woolworths', url: 'https://www.woolworths.com.au/p/1', latestPrice: 14 })
    ]
  });
  const p2 = makeProduct({
    id: ID_2,
    name: 'Olive Oil 1L',
    links: [
      makeLink({ id: '2c', retailer: 'Coles', url: 'https://www.coles.com.au/p/2', latestPrice: 15 }),
      makeLink({ id: '2w', retailer: 'Woolworths', url: 'https://www.woolworths.com.au/p/2', latestPrice: 11 })
    ]
  });
  const p3Stale = makeProduct({
    id: ID_3,
    name: 'Coffee Beans 1kg',
    links: [
      makeLink({
        id: '3c',
        retailer: 'Coles',
        url: 'https://www.coles.com.au/p/3',
        latestPrice: 22,
        priceStale: true,
        latestAt: '2026-11-20T00:00:00Z'
      })
    ]
  });
  const p4OtherGroup = makeProduct({
    id: ID_4,
    name: 'Hot Wheels 5-Pack',
    links: [
      makeLink({ id: '4k', retailer: 'Kmart', url: 'https://www.kmart.com.au/p/4', latestPrice: 9 })
    ]
  });

  it('recomputes group summary for only picked items', () => {
    const full = summariseGroup([p1, p2, p3Stale], SUPERMARKETS, 'price');
    expect(full.rows).toHaveLength(3);

    const filtered = filterSummaryForTrip(full, [ID_2]);
    expect(filtered.rows.map((r) => r.product.id)).toEqual([ID_2]);
    expect(filtered.best).toBe('woolworths');
  });

  it('resolves planned shops and drops products outside the shop group', () => {
    const resolved = resolveTripItemShops([p1, p2, p3Stale, p4OtherGroup], 'supermarkets', [
      ID_1,
      ID_2,
      ID_3,
      ID_4
    ]);
    expect(resolved).toEqual([
      { productId: ID_1, shopKey: 'coles' },
      { productId: ID_2, shopKey: 'woolworths' },
      { productId: ID_3, shopKey: 'coles' }
    ]);
  });
});

describe('suggestTripProductIds & isRowBelowGoal', () => {
  const p1 = makeProduct({ id: ID_1, name: 'Milk 2L', targetPrice: 4 });
  const p2 = makeProduct({ id: ID_2, name: 'Coffee Beans 1kg', targetPrice: 25 });
  const p3 = makeProduct({ id: ID_3, name: 'Pasta Sauce', targetPrice: 2 });
  const summary = summariseGroup([p1, p2, p3], SUPERMARKETS, 'price');

  it('combines buy now and restock due suggestions without duplicates', () => {
    const restock: Suggestion[] = [
      {
        key: `id:${ID_2}`,
        productId: ID_2,
        name: 'Coffee Beans 1kg',
        everyDays: 14,
        lastBoughtOn: '2026-11-20',
        dueOn: '2026-12-04',
        daysOverdue: 2,
        buys: 4
      },
      {
        key: 'name:pasta sauce',
        productId: null,
        name: 'Pasta Sauce',
        everyDays: 10,
        lastBoughtOn: '2026-11-26',
        dueOn: '2026-12-06',
        daysOverdue: 0,
        buys: 3
      }
    ];

    const res = suggestTripProductIds({
      rows: summary.rows,
      buyNowProductIds: new Set([ID_1, ID_2]),
      restockSuggestions: restock
    });
    expect(res.buyNowIds).toEqual([ID_1, ID_2]);
    expect(res.restockDueIds).toEqual([ID_2, ID_3]);
    expect(res.recommendedIds).toEqual([ID_1, ID_2, ID_3]);
  });

  it('detects rows at or below goal price', () => {
    const cheap = makeProduct({
      id: ID_1,
      targetPrice: 10,
      links: [makeLink({ retailer: 'Coles', url: 'https://www.coles.com.au/p/1', latestPrice: 10 })]
    });
    const pricey = makeProduct({
      id: ID_2,
      targetPrice: 8,
      links: [makeLink({ retailer: 'Coles', url: 'https://www.coles.com.au/p/2', latestPrice: 10 })]
    });
    const s = summariseGroup([cheap, pricey], SUPERMARKETS, 'price');
    expect(isRowBelowGoal(s.rows.find((r) => r.product.id === ID_1)!)).toBe(true);
    expect(isRowBelowGoal(s.rows.find((r) => r.product.id === ID_2)!)).toBe(false);
  });
});

describe('assembleTripRuns & buildSharedTrips', () => {
  it('assembles runs ordered by updatedAt desc and builds active partner trip plans', () => {
    const runs = assembleTripRuns(
      [
        {
          id: TRIP_1,
          shop_group: 'supermarkets',
          status: 'active',
          created_at: '2026-12-06T01:00:00Z',
          updated_at: '2026-12-06T02:00:00Z'
        },
        {
          id: TRIP_2,
          shop_group: 'variety',
          status: 'done',
          created_at: '2026-12-05T01:00:00Z',
          updated_at: '2026-12-05T02:00:00Z'
        }
      ],
      [
        {
          trip_id: TRIP_1,
          product_id: ID_1,
          shop_key: 'coles',
          checked_at: '2026-12-06T03:00:00Z',
          checked_by_label: 'Partner'
        }
      ]
    );

    expect(runs).toHaveLength(2);
    expect(runs[0].id).toBe(TRIP_1);
    expect(runs[0].items).toHaveLength(1);

    const products = [makeProduct({ id: ID_1 })];
    const shared = buildSharedTrips(runs, products);
    expect(shared).toHaveLength(1);
    expect(shared[0].group.key).toBe('supermarkets');
    expect(shared[0].plan.total).toBe(10);
    expect(shared[0].checkedByProduct[ID_1]).toEqual({
      checkedAt: '2026-12-06T03:00:00Z',
      checkedByLabel: 'Partner'
    });
  });

  it('omits active runs whose items no longer exist in products', () => {
    const ghostRun: TripRun = {
      id: TRIP_1,
      shopGroup: 'supermarkets',
      status: 'active',
      createdAt: '2026-12-06T01:00:00Z',
      updatedAt: '2026-12-06T02:00:00Z',
      items: [{ productId: ID_4, shopKey: 'coles', checkedAt: null, checkedByLabel: null }]
    };
    expect(buildSharedTrips([ghostRun], [makeProduct({ id: ID_1 })])).toEqual([]);
  });
});

describe('buildWantedCollection', () => {
  it('returns only wanted marks grouped by brand with per-car price and stale preservation', () => {
    const hwPack = makeProduct({
      id: ID_1,
      name: 'Hot Wheels 5-Pack',
      targetPrice: 10,
      links: [makeLink({ retailer: 'Kmart', url: 'https://www.kmart.com.au/p/hw', latestPrice: 9 })]
    });
    const mbStale = makeProduct({
      id: ID_2,
      name: 'Matchbox Moving Parts',
      targetPrice: 5,
      links: [
        makeLink({
          retailer: 'Big W',
          url: 'https://www.bigw.com.au/p/mb',
          latestPrice: 6,
          priceStale: true,
          latestAt: '2026-11-10T00:00:00Z'
        })
      ]
    });
    const ownedCar = makeProduct({
      id: ID_3,
      name: 'Hot Wheels Porsche 911',
      links: [makeLink({ retailer: 'Target', url: 'https://www.target.com.au/p/hw2', latestPrice: 2 })]
    });

    const marks: CollectionMark[] = [
      { productId: ID_1, status: 'wanted', quantity: 1, note: '2026 Case B', updatedAt: '2026-12-06T00:00:00Z' },
      { productId: ID_2, status: 'wanted', quantity: 1, note: null, updatedAt: '2026-12-06T00:00:00Z' },
      { productId: ID_3, status: 'owned', quantity: 2, note: 'Got it', updatedAt: '2026-12-06T00:00:00Z' }
    ];

    const view = buildWantedCollection([hwPack, mbStale, ownedCar], marks);
    expect(view.entries).toHaveLength(2);
    expect(view.groups.map((g) => g.brand)).toEqual(['Hot Wheels', 'Matchbox']);
    expect(view.summary.wanted).toBe(2);
    expect(view.summary.costToComplete).toBe(9);

    const hwEntry = view.groups[0].items[0];
    expect(hwEntry.belowGoal).toBe(true);
    expect(hwEntry.perCar).toBe(1.8);

    const mbEntry = view.groups[1].items[0];
    expect(mbEntry.isStale).toBe(true);
    expect(mbEntry.displayPrice).toBe(6);
    expect(mbEntry.staleAt).toBe('2026-11-10T00:00:00Z');
  });
});
