import { describe, expect, it } from 'vitest';

import type { DealRow } from '@/lib/deals';
import { buildDealsWorthALook } from '@/lib/dealsWorthALook';
import type { LinkView, ProductView } from '@/lib/types';

const NOW = Date.parse('2026-12-26T04:00:00.000Z');
const HOURS_AGO = (hours: number) => new Date(NOW - hours * 3_600_000).toISOString();
const HOURS_FROM_NOW = (hours: number) => new Date(NOW + hours * 3_600_000).toISOString();

function makeDeal(partial: Partial<DealRow> & { node_id: number; title: string; shop: string }): DealRow {
  return {
    node_id: partial.node_id,
    title: partial.title,
    deal_url: partial.deal_url ?? `https://www.ozbargain.com.au/node/${partial.node_id}`,
    shop: partial.shop,
    tab: partial.tab ?? 'shops',
    votes_pos: partial.votes_pos ?? 20,
    votes_neg: partial.votes_neg ?? 0,
    posted_at: partial.posted_at ?? HOURS_AGO(5),
    starts_at: partial.starts_at ?? null,
    expires_at: partial.expires_at ?? null,
    first_seen_at: partial.first_seen_at ?? HOURS_AGO(4),
    image_url: partial.image_url ?? null
  };
}

function makeLink(partial: {
  id: string;
  retailer: string;
  url: string;
  price: number;
  stale?: boolean;
}): LinkView {
  return {
    id: partial.id,
    retailer: partial.retailer,
    url: partial.url,
    isActive: true,
    stockStatus: 'in_stock',
    latestPrice: partial.price,
    priceStale: partial.stale ?? false,
    latestAt: HOURS_AGO(12),
    imageUrl: null,
    imageCandidates: [],
    createdAt: '2026-09-01T00:00:00.000Z'
  };
}

function makeProduct(partial: {
  id: string;
  name: string;
  targetPrice?: number | null;
  links?: LinkView[];
}): ProductView {
  return {
    id: partial.id,
    name: partial.name,
    categoryId: 'cat-1',
    categoryName: 'Pantry',
    targetPrice: partial.targetPrice ?? null,
    imageUrl: null,
    lowestPrice: null,
    lowestRetailer: null,
    links: partial.links ?? []
  };
}

describe('buildDealsWorthALook', () => {
  it('prioritises tracked item matches below Goal, skips paused shops honestly, and filters muted/noisy deals', () => {
    const products: ProductView[] = [
      makeProduct({
        id: 'p-moccona',
        name: 'Moccona Classic Medium Roast Coffee 400g',
        targetPrice: 24,
        links: [
          makeLink({
            id: 'l-moc-kmart',
            retailer: 'Kmart',
            url: 'https://www.kmart.com.au/product/moccona-400g',
            price: 25
          })
        ]
      })
    ];

    const deals: DealRow[] = [
      // Exact tracked match at Coles below Goal + below usual
      makeDeal({
        node_id: 101,
        title: 'Moccona Classic Medium Roast Coffee 400g $21 (Was $30) @ Coles',
        shop: 'coles',
        votes_pos: 28
      }),
      // Paused shop Woolworths: must be skipped from active picks and counted honestly
      makeDeal({
        node_id: 102,
        title: 'Moccona Classic Medium Roast Coffee 400g $19 Half Price @ Woolworths',
        shop: 'woolworths',
        votes_pos: 95
      }),
      // Paused shop Big W: also skipped and counted
      makeDeal({
        node_id: 103,
        title: 'Hot Wheels 5-Pack $7 (Was $12) @ Big W',
        shop: 'bigw',
        votes_pos: 50
      }),
      // Muted brand: must be excluded everywhere
      makeDeal({
        node_id: 104,
        title: 'Red Bull Energy Drink 4 Pack $6 (50% off) @ Coles',
        shop: 'coles',
        votes_pos: 80
      }),
      // Active shop standout (Chemist Warehouse)
      makeDeal({
        node_id: 105,
        title: 'Cetaphil Gentle Skin Cleanser 1L $14.99 (Was $27.99) @ Chemist Warehouse',
        shop: 'chemistwarehouse',
        votes_pos: 42
      }),
      // Noisy points promo with no price or saving: must be dropped
      makeDeal({
        node_id: 106,
        title: 'Earn 2000 Bonus Flybuys Points when you spend $50 @ Coles',
        shop: 'coles',
        votes_pos: 60
      }),
      // Low-vote non-matching item: must be dropped
      makeDeal({
        node_id: 107,
        title: 'Generic Plastic Tub $9 (Was $10) @ Kmart',
        shop: 'kmart',
        votes_pos: 3
      }),
      // Ending soon high-signal deal (not in standout due to 25% saving and 14 votes)
      makeDeal({
        node_id: 108,
        title: 'Bosch Cordless Drill Kit $119 (Was $159) @ Bunnings',
        shop: 'bunnings',
        votes_pos: 14,
        expires_at: HOURS_FROM_NOW(18)
      }),
      // Online standout
      makeDeal({
        node_id: 109,
        title: 'Sony WH-1000XM5 Headphones $349 (Was $549) @ Amazon AU',
        shop: 'amazon',
        tab: 'online',
        votes_pos: 75
      })
    ];

    const result = buildDealsWorthALook({
      deals,
      products,
      prefs: [{ key: 'red bull', label: 'Red Bull', state: 'mute' }],
      usualByProductId: new Map([['p-moccona', 29]]),
      now: NOW
    });

    expect(result.pausedSkippedCount).toBe(2);
    expect(result.pausedShopNames).toEqual(['Big W', 'Woolworths']);

    expect(result.forYourList).toHaveLength(1);
    expect(result.forYourList[0]).toMatchObject({
      id: 101,
      shop: 'coles',
      belowGoal: true,
      usualPrice: 29,
      savingVsUsualPct: 28,
      elsewhere: { shop: 'Kmart', price: 25 }
    });
    expect(result.forYourList[0].reasons.map((r) => r.kind)).toContain('below_goal');

    expect(result.standoutShops.map((d) => d.id)).toEqual([105]);
    expect(result.standoutOnline.map((d) => d.id)).toEqual([109]);
    expect(result.endingSoon.map((d) => d.id)).toEqual([108]);
  });

  it('caps standout specials round-robin across shops so one busy shop does not dominate', () => {
    const deals: DealRow[] = [
      makeDeal({ node_id: 1, title: 'Coles Item A $5 (Was $10)', shop: 'coles', votes_pos: 90 }),
      makeDeal({ node_id: 2, title: 'Coles Item B $5 (Was $10)', shop: 'coles', votes_pos: 85 }),
      makeDeal({ node_id: 3, title: 'Coles Item C $5 (Was $10)', shop: 'coles', votes_pos: 80 }),
      makeDeal({ node_id: 4, title: 'Coles Item D $5 (Was $10)', shop: 'coles', votes_pos: 75 }),
      makeDeal({ node_id: 5, title: 'Kmart Item A $10 (Was $20)', shop: 'kmart', votes_pos: 40 }),
      makeDeal({ node_id: 6, title: 'Bunnings Item A $20 (Was $40)', shop: 'bunnings', votes_pos: 35 })
    ];

    const result = buildDealsWorthALook({
      deals,
      products: [],
      now: NOW
    });

    // At most 3 from Coles, and Kmart + Bunnings both appear right after the first Coles item.
    expect(result.standoutShops.filter((d) => d.shop === 'coles')).toHaveLength(3);
    expect(result.standoutShops.slice(0, 3).map((d) => d.shop)).toEqual([
      'coles',
      'kmart',
      'bunnings'
    ]);
  });

  it('excludes expired deals and deals older than the window', () => {
    const deals: DealRow[] = [
      makeDeal({
        node_id: 201,
        title: 'Expired Half Price Deal $5 (Was $10)',
        shop: 'coles',
        votes_pos: 100,
        expires_at: HOURS_AGO(1)
      }),
      makeDeal({
        node_id: 202,
        title: 'Old Deal $5 (Was $10)',
        shop: 'kmart',
        votes_pos: 100,
        posted_at: HOURS_AGO(24 * 12)
      })
    ];

    const result = buildDealsWorthALook({ deals, products: [], now: NOW });
    expect(result.forYourList).toEqual([]);
    expect(result.standoutShops).toEqual([]);
    expect(result.endingSoon).toEqual([]);
    expect(result.totalLiveActiveConsidered).toBe(0);
  });
});
