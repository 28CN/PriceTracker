import { describe, expect, it } from 'vitest';

import {
  buildCatalogueHighlights,
  CATALOGUE_HIGHLIGHT_RULES,
  isCatalogueShop,
  isThisWeekCatalogueDeal,
  parseDealAmount,
  startsInLabel
} from './catalogueHighlights';
import type { BrandPref } from './dealMatch';
import type { DealRow } from './deals';
import type { ProductView } from './types';

const NOW = Date.parse('2026-12-06T06:00:00Z'); // Sun 6 Dec 2026 2:00pm AWST

const makeProduct = (overrides: Partial<ProductView> & { id: string; name: string }): ProductView => ({
  categoryId: null,
  categoryName: null,
  targetPrice: null,
  imageUrl: null,
  links: [],
  lowestPrice: null,
  lowestRetailer: null,
  ...overrides
});

const makeDeal = (overrides: Partial<DealRow> & { node_id: number; title: string; shop: string }): DealRow => ({
  deal_url: `https://www.ozbargain.com.au/node/${overrides.node_id}`,
  tab: 'shops',
  votes_pos: 15,
  votes_neg: 0,
  posted_at: '2026-12-05T02:00:00Z',
  starts_at: null,
  expires_at: '2026-12-09T13:59:59Z',
  first_seen_at: '2026-12-05T02:05:00Z',
  image_url: null,
  ...overrides
});

describe('isCatalogueShop', () => {
  it('accepts only Woolworths, Kmart, Target and Big W', () => {
    expect(isCatalogueShop('woolworths')).toBe(true);
    expect(isCatalogueShop('kmart')).toBe(true);
    expect(isCatalogueShop('target')).toBe(true);
    expect(isCatalogueShop('bigw')).toBe(true);
    expect(isCatalogueShop('coles')).toBe(false);
    expect(isCatalogueShop('bunnings')).toBe(false);
    expect(isCatalogueShop('amazon')).toBe(false);
  });
});

describe('isThisWeekCatalogueDeal', () => {
  it('keeps deals posted within the last 7 days at catalogue shops', () => {
    const deal = makeDeal({
      node_id: 1,
      shop: 'woolworths',
      title: 'Arnott’s Tim Tam 200g $3 @ Woolworths',
      posted_at: '2026-12-03T01:00:00Z',
      expires_at: null
    });
    expect(isThisWeekCatalogueDeal(deal, NOW)).toBe(true);
  });

  it('drops deals from non-catalogue shops and expired deals', () => {
    const coles = makeDeal({ node_id: 1, shop: 'coles', title: 'Hot Wheels $2 @ Coles' });
    const expired = makeDeal({
      node_id: 2,
      shop: 'kmart',
      title: 'Hot Wheels $2 @ Kmart',
      expires_at: '2026-12-05T00:00:00Z'
    });
    expect(isThisWeekCatalogueDeal(coles, NOW)).toBe(false);
    expect(isThisWeekCatalogueDeal(expired, NOW)).toBe(false);
  });

  it('keeps older posts whose catalogue started or ends this week, and drops stale evergreen posts', () => {
    const startedThisWeek = makeDeal({
      node_id: 1,
      shop: 'woolworths',
      title: 'Half Price OMO 2kg',
      posted_at: '2026-11-26T00:00:00Z',
      starts_at: '2026-12-02T00:00:00Z',
      expires_at: null
    });
    const endingThisWeek = makeDeal({
      node_id: 2,
      shop: 'bigw',
      title: '20% off LEGO',
      posted_at: '2026-11-20T00:00:00Z',
      starts_at: '2026-11-20T00:00:00Z',
      expires_at: '2026-12-09T00:00:00Z'
    });
    const staleOpenEnded = makeDeal({
      node_id: 3,
      shop: 'kmart',
      title: 'Hot Wheels Basic Car $2',
      posted_at: '2026-11-15T00:00:00Z',
      starts_at: null,
      expires_at: null
    });
    const farFuture = makeDeal({
      node_id: 4,
      shop: 'target',
      title: 'Boxing Day Toy Sale',
      posted_at: '2026-12-05T00:00:00Z',
      starts_at: '2026-12-26T00:00:00Z',
      expires_at: '2026-12-30T00:00:00Z'
    });
    expect(isThisWeekCatalogueDeal(startedThisWeek, NOW)).toBe(true);
    expect(isThisWeekCatalogueDeal(endingThisWeek, NOW)).toBe(true);
    expect(isThisWeekCatalogueDeal(staleOpenEnded, NOW)).toBe(false);
    expect(isThisWeekCatalogueDeal(farFuture, NOW)).toBe(false);
  });
});

describe('startsInLabel', () => {
  it('formats upcoming starts in Perth time and returns null once started', () => {
    expect(startsInLabel(null, NOW)).toBeNull();
    expect(startsInLabel('2026-12-05T00:00:00Z', NOW)).toBeNull();
    expect(startsInLabel('2026-12-06T12:00:00Z', NOW)).toBe('Starts today');
    expect(startsInLabel('2026-12-07T00:00:00Z', NOW)).toBe('Starts tomorrow');
    expect(startsInLabel('2026-12-09T00:00:00Z', NOW)).toBe('Starts 9 Dec');
  });
});

describe('parseDealAmount', () => {
  it('parses dollar strings cleanly', () => {
    expect(parseDealAmount('$5.50')).toBe(5.5);
    expect(parseDealAmount('$1,299')).toBe(1299);
    expect(parseDealAmount(null)).toBeNull();
    expect(parseDealAmount('$0')).toBeNull();
  });
});

describe('buildCatalogueHighlights', () => {
  const products: ProductView[] = [
    makeProduct({
      id: 'hw-basic',
      name: 'Hot Wheels Basic Car',
      targetPrice: 2.0,
      links: [
        {
          id: 'l1',
          retailer: 'Kmart',
          url: 'https://www.kmart.com.au/product/hot-wheels-basic-car-5621682/',
          isActive: true,
          latestPrice: 2.5,
          latestAt: '2026-12-05T00:00:00Z',
          priceStale: false,
          stockStatus: 'in_stock',
          imageUrl: null,
          imageCandidates: [],
          createdAt: '2026-11-01T00:00:00Z'
        }
      ]
    }),
    makeProduct({ id: 'tim-tam', name: "Arnott's Tim Tam Original 200g", targetPrice: 3.5 }),
    makeProduct({ id: 'quilton', name: 'Quilton 3 Ply Toilet Tissue 24 Pack', targetPrice: 12.0 }),
    makeProduct({ id: 'bosch', name: 'Bosch 18V Brushless Drill', targetPrice: 150 })
  ];

  it('groups matching this-week specials by Woolworths, Kmart, Target and Big W', () => {
    const deals: DealRow[] = [
      makeDeal({
        node_id: 101,
        shop: 'woolworths',
        title: "Arnott's Tim Tam Original 200g $3 (Was $6) @ Woolworths",
        votes_pos: 42
      }),
      makeDeal({
        node_id: 102,
        shop: 'kmart',
        title: 'Hot Wheels Basic Car 5-Pack $10 @ Kmart',
        votes_pos: 20
      }),
      makeDeal({
        node_id: 103,
        shop: 'target',
        title: 'Hot Wheels Monster Trucks $12 (Save 25% off) @ Target',
        votes_pos: 30
      }),
      makeDeal({
        node_id: 104,
        shop: 'bigw',
        title: 'Quilton Toilet Paper 24 Pack $11 @ Big W',
        votes_pos: 25
      }),
      makeDeal({
        node_id: 105,
        shop: 'coles',
        title: 'Hot Wheels Basic Car $1.50 @ Coles',
        votes_pos: 99
      }),
      makeDeal({
        node_id: 106,
        shop: 'woolworths',
        title: 'Random Unrelated Blender $49 @ Woolworths',
        votes_pos: 60
      })
    ];

    const result = buildCatalogueHighlights({
      deals,
      products,
      watchItems: [{ id: 'tim-tam', usual: 6.0 }],
      now: NOW
    });

    expect(result.groups.map((g) => g.shop)).toEqual(['woolworths', 'kmart', 'target', 'bigw']);
    expect(result.shownCount).toBe(4);
    expect(result.totalMatched).toBe(4);
    expect(result.hiddenCount).toBe(0);

    const woolies = result.groups[0].items[0];
    expect(woolies.match).toEqual({ kind: 'item', productId: 'tim-tam', label: "Arnott's Tim Tam Original 200g" });
    expect(woolies.belowGoal).toBe(true);
    expect(woolies.savingPct).toBe(50);
    expect(woolies.usualPrice).toBe(6);
  });

  it('uses tracked usual price for savingPct when the title has no was-price and sizes agree', () => {
    const deals: DealRow[] = [
      makeDeal({
        node_id: 201,
        shop: 'woolworths',
        title: "Arnott's Tim Tam Original 200g $3.00 @ Woolworths"
      }),
      // Different size: must NOT compare against 200g usual or Goal.
      makeDeal({
        node_id: 202,
        shop: 'bigw',
        title: "Arnott's Tim Tam Original 330g $3.00 @ Big W"
      })
    ];

    const result = buildCatalogueHighlights({
      deals,
      products,
      watchItems: [{ id: 'tim-tam', usual: 6.0 }],
      now: NOW
    });

    const woolies = result.groups.find((g) => g.shop === 'woolworths')!.items[0];
    expect(woolies.usualPrice).toBe(6);
    expect(woolies.savingPct).toBe(50);
    expect(woolies.belowGoal).toBe(true);

    const bigw = result.groups.find((g) => g.shop === 'bigw')!.items[0];
    expect(bigw.usualPrice).toBeNull();
    expect(bigw.savingPct).toBeNull();
    expect(bigw.belowGoal).toBe(false);
  });

  it('respects muted brands and includes followed brands even with an empty product list', () => {
    const deals: DealRow[] = [
      makeDeal({ node_id: 301, shop: 'target', title: 'Hot Wheels Track Set $25 @ Target' }),
      makeDeal({ node_id: 302, shop: 'bigw', title: 'Matchbox 5-Pack $8 @ Big W' }),
      makeDeal({ node_id: 303, shop: 'kmart', title: 'Bosch Screwdriver Set $19 @ Kmart' })
    ];
    const prefs: BrandPref[] = [
      { key: 'hot wheels', label: 'Hot Wheels', state: 'mute' },
      { key: 'matchbox', label: 'Matchbox', state: 'follow' }
    ];

    const result = buildCatalogueHighlights({ deals, products, prefs, now: NOW });
    const ids = result.groups.flatMap((g) => g.items.map((item) => item.id));
    expect(ids).toEqual([303, 302]); // Hot Wheels muted; Bosch tracked; Matchbox followed

    const followedOnly = buildCatalogueHighlights({ deals, products: [], prefs, now: NOW });
    expect(followedOnly.groups.flatMap((g) => g.items.map((item) => item.id))).toEqual([302]);
  });

  it('shows upcoming start label instead of timeLeft when a weekly catalogue starts soon', () => {
    const deals: DealRow[] = [
      makeDeal({
        node_id: 401,
        shop: 'woolworths',
        title: "Arnott's Shapes 175g Half Price $2 @ Woolworths",
        posted_at: '2026-12-06T01:00:00Z',
        starts_at: '2026-12-09T00:00:00Z',
        expires_at: '2026-12-15T13:59:59Z'
      })
    ];
    const result = buildCatalogueHighlights({
      deals,
      products: [makeProduct({ id: 'a', name: "Arnott's Shapes" })],
      now: NOW
    });
    expect(result.groups[0].items[0].startsLabel).toBe('Starts 9 Dec');
    expect(result.groups[0].items[0].timeLeft).toBeNull();
  });

  it('balances capped highlights across shops so one busy shop cannot crowd out the others', () => {
    const deals: DealRow[] = [];
    let id = 500;
    for (const shop of ['woolworths', 'kmart', 'target', 'bigw'] as const) {
      for (let i = 0; i < 6; i++) {
        deals.push(
          makeDeal({
            node_id: id++,
            shop,
            title: `Hot Wheels Deal ${shop} ${i} $5 @ ${shop}`,
            votes_pos: 20 - i
          })
        );
      }
    }

    const result = buildCatalogueHighlights({
      deals,
      products,
      now: NOW,
      rules: { ...CATALOGUE_HIGHLIGHT_RULES, maxPerShop: 5, maxTotal: 8 }
    });

    expect(result.totalMatched).toBe(24);
    expect(result.shownCount).toBe(8);
    expect(result.hiddenCount).toBe(16);
    expect(result.groups.map((g) => [g.shop, g.items.length])).toEqual([
      ['woolworths', 2],
      ['kmart', 2],
      ['target', 2],
      ['bigw', 2]
    ]);
  });

  it('deduplicates repeated deal rows and skips non-http deal URLs', () => {
    const deals: DealRow[] = [
      makeDeal({ node_id: 601, shop: 'kmart', title: 'Hot Wheels Pack $9 @ Kmart' }),
      makeDeal({ node_id: 601, shop: 'kmart', title: 'Hot Wheels Pack $9 @ Kmart' }),
      makeDeal({
        node_id: 602,
        shop: 'kmart',
        title: 'Hot Wheels Bad Link $9 @ Kmart',
        deal_url: 'javascript:alert(1)'
      })
    ];
    const result = buildCatalogueHighlights({ deals, products, now: NOW });
    expect(result.shownCount).toBe(1);
    expect(result.groups[0].items[0].id).toBe(601);
  });
});
