import { describe, expect, it } from 'vitest';

import {
  buildExtensionTrackedSummary,
  buildOpenProductUrl,
  compactDailyHistory,
  matchTrackedLink,
  stripQueryAndHash
} from './extensionLookup';

describe('extensionLookup URL matching', () => {
  const links = [
    { id: 'l1', product_id: 'p1', url: 'https://www.kmart.com.au/product/bluey-plush-43000000/?utm_source=x' },
    { id: 'l2', product_id: 'p2', url: 'https://www.coles.com.au/product/coles-milk-2l-12345?foo=bar' },
    { id: 'l3', product_id: 'p3', url: 'https://www.target.com.au/p/lego-classic/654321/' }
  ];

  it('matches exact cleaned URLs ignoring utm params and trailing slashes', () => {
    expect(
      matchTrackedLink(links, 'https://www.kmart.com.au/product/bluey-plush-43000000/')?.id
    ).toBe('l1');
    expect(
      matchTrackedLink(links, 'https://www.target.com.au/p/lego-classic/654321#reviews')?.id
    ).toBe('l3');
  });

  it('falls back to matching after stripping query parameters', () => {
    expect(
      matchTrackedLink(links, 'https://www.coles.com.au/product/coles-milk-2l-12345?variant=2')?.id
    ).toBe('l2');
    expect(
      matchTrackedLink(links, 'https://www.coles.com.au/product/coles-milk-2l-12345')?.id
    ).toBe('l2');
  });

  it('prefers exact cleaned query match over query-stripped fallback', () => {
    const variants = [
      { id: 'v1', url: 'https://www.kmart.com.au/product/shirt-123?size=S' },
      { id: 'v2', url: 'https://www.kmart.com.au/product/shirt-123?size=M' }
    ];
    expect(matchTrackedLink(variants, 'https://www.kmart.com.au/product/shirt-123?size=M')?.id).toBe('v2');
  });

  it('returns null for invalid URLs or non-matches', () => {
    expect(matchTrackedLink(links, 'javascript:alert(1)')).toBeNull();
    expect(matchTrackedLink(links, 'https://www.kmart.com.au/product/other-999')).toBeNull();
    expect(stripQueryAndHash('https://WWW.KMART.COM.AU/product/x/?a=1#b')).toBe(
      'https://www.kmart.com.au/product/x'
    );
  });
});

describe('compactDailyHistory', () => {
  it('picks lowest price across links per day and sorts ascending', () => {
    const out = compactDailyHistory([
      { day: '2026-11-05', min_price: '24.00' },
      { day: '2026-11-01', min_price: '25.00' },
      { day: '2026-11-01', min_price: '19.50' },
      { day: '2026-11-05', min_price: '22.00' },
      { day: 'bad', min_price: '10.00' },
      { day: '2026-11-06', min_price: '0' }
    ]);
    expect(out).toEqual([
      { d: '2026-11-01', p: 19.5 },
      { d: '2026-11-05', p: 22 }
    ]);
  });

  it('caps output at 60 points while preserving first and last dates', () => {
    const rows = Array.from({ length: 120 }, (_, i) => {
      const date = new Date(Date.UTC(2026, 6, 1 + i)).toISOString().slice(0, 10);
      return { day: date, min_price: 20 + (i % 5) };
    });
    const out = compactDailyHistory(rows, 60);
    expect(out).toHaveLength(60);
    expect(out[0].d).toBe(rows[0].day);
    expect(out[out.length - 1].d).toBe(rows[rows.length - 1].day);
  });
});

describe('buildExtensionTrackedSummary', () => {
  it('computes current, lowest, usual, history and openUrl cleanly', () => {
    const now = new Date('2026-12-14T00:00:00Z');
    const summary = buildExtensionTrackedSummary({
      product: { id: 'prod-1', name: 'Bluey Plush', target_price: 15 },
      categoryName: 'Toys',
      matchedLink: { id: 'l1', url: 'https://www.kmart.com.au/product/bluey-123', retailer: 'Kmart' },
      productLinks: [
        { id: 'l1', product_id: 'prod-1', url: 'https://www.kmart.com.au/product/bluey-123', retailer: 'Kmart', is_active: true, stock_status: 'in_stock' }
      ],
      statsRows: [
        { link_id: 'l1', current_price: '19.00', last_seen_at: '2026-12-13T01:00:00Z', all_time_low: '14.50' }
      ],
      dailyRows: [
        { link_id: 'l1', day: '2026-11-01', min_price: '25.00', last_at: '2026-11-01T01:00:00Z' },
        { link_id: 'l1', day: '2026-11-15', min_price: '25.00', last_at: '2026-11-15T01:00:00Z' },
        { link_id: 'l1', day: '2026-11-29', min_price: '25.00', last_at: '2026-11-29T01:00:00Z' },
        { link_id: 'l1', day: '2026-12-13', min_price: '19.00', last_at: '2026-12-13T01:00:00Z' }
      ],
      siteUrl: 'https://pricetracker-au.vercel.app',
      now
    });

    expect(summary).toMatchObject({
      productId: 'prod-1',
      name: 'Bluey Plush',
      categoryName: 'Toys',
      goal: 15,
      current: 19,
      lowest: 14.5,
      usual: 25,
      currency: 'AUD',
      linkId: 'l1',
      retailer: 'Kmart',
      openUrl: 'https://pricetracker-au.vercel.app/#p-prod-1'
    });
    expect(summary.history).toHaveLength(4);
    expect(buildOpenProductUrl('https://pricetracker-au.vercel.app/', 'abc')).toBe(
      'https://pricetracker-au.vercel.app/#p-abc'
    );
  });
});
