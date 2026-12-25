import { describe, expect, it } from 'vitest';

import {
  areShopHitsMostlyUntrackable,
  buildDirectShopSearchLinks,
  buildShopSearchLinkForShop,
  parsePastedTrackUrl,
  partitionShopHits
} from './shopSearchLinks';

describe('buildDirectShopSearchLinks', () => {
  it('builds encoded search URLs for active supported shops and skips paused shops', () => {
    const links = buildDirectShopSearchLinks('coca cola 24 pack');
    const keys = links.map((link) => link.key);
    expect(keys).toContain('coles');
    expect(keys).toContain('kmart');
    expect(keys).toContain('target');
    expect(keys).toContain('chemistwarehouse');
    expect(keys).not.toContain('woolworths');
    expect(keys).not.toContain('bigw');

    const coles = links.find((link) => link.key === 'coles')!;
    expect(coles.href).toBe('https://www.coles.com.au/search/products?q=coca%20cola%2024%20pack');
  });

  it('includes Woolworths and Big W when no shops are paused and returns empty for blank query', () => {
    expect(buildDirectShopSearchLinks('   ')).toEqual([]);
    const all = buildDirectShopSearchLinks('milk', []);
    expect(all.map((l) => l.key)).toContain('woolworths');
    expect(all.map((l) => l.key)).toContain('bigw');
  });
});

describe('parsePastedTrackUrl', () => {
  it('detects a pasted supported shop URL and builds a /track link', () => {
    const parsed = parsePastedTrackUrl(
      'https://www.coles.com.au/product/coca-cola-classic-1.25l-12345?utm_source=test'
    );
    expect(parsed).toEqual({
      url: 'https://www.coles.com.au/product/coca-cola-classic-1.25l-12345',
      retailer: 'Coles',
      supported: true,
      paused: false,
      trackHref:
        '/track?url=https%3A%2F%2Fwww.coles.com.au%2Fproduct%2Fcoca-cola-classic-1.25l-12345'
    });
  });

  it('flags paused shop URLs and ignores regular text queries', () => {
    const paused = parsePastedTrackUrl(
      'https://www.woolworths.com.au/shop/productdetails/36066'
    );
    expect(paused).toMatchObject({ retailer: 'Woolworths', paused: true });
    expect(parsePastedTrackUrl('coles cola')).toBeNull();
    expect(parsePastedTrackUrl('https://coles.com.au/a extra words')).toBeNull();
  });
});

describe('areShopHitsMostlyUntrackable', () => {
  it('returns true when all or most hits are unsupported or paused shops', () => {
    expect(areShopHitsMostlyUntrackable([])).toBe(false);
    expect(
      areShopHitsMostlyUntrackable([
        { shop: 'Kent Street Cellars', supported: false },
        { shop: 'FoodWorks', supported: false }
      ])
    ).toBe(true);
    expect(
      areShopHitsMostlyUntrackable([
        { shop: 'Coles', supported: true },
        { shop: 'Amazon AU', supported: false },
        { shop: 'eBay', supported: false }
      ])
    ).toBe(true);
    expect(
      areShopHitsMostlyUntrackable([
        { shop: 'Woolworths', supported: true },
        { shop: 'Big W', supported: true }
      ])
    ).toBe(true);
    expect(
      areShopHitsMostlyUntrackable([
        { shop: 'Coles', supported: true },
        { shop: 'Kmart', supported: true },
        { shop: 'Amazon AU', supported: false }
      ])
    ).toBe(false);
  });

  it('includes The Reject Shop, Priceline and Toyworld in directShopSearchLinks and prioritises relevant shops', () => {
    const pharmacy = buildDirectShopSearchLinks('panadol');
    const byKey = new Map(pharmacy.map((entry) => [entry.key, entry]));
    expect(byKey.get('therejectshop')?.href).toBe('https://www.rejectshop.com.au/search?q=panadol');
    expect(byKey.get('priceline')?.href).toBe('https://www.priceline.com.au/search?text=panadol');
    expect(pharmacy.slice(0, 3).map((l) => l.key)).toEqual(['coles', 'chemistwarehouse', 'priceline']);

    const toys = buildDirectShopSearchLinks('hot wheels');
    expect(toys.slice(0, 3).map((l) => l.key)).toEqual(['kmart', 'target', 'toyworld']);
    expect(toys.find((l) => l.key === 'toyworld')?.href).toBe(
      'https://www.toyworld.com.au/search?q=hot%20wheels'
    );

    const grocery = buildDirectShopSearchLinks('spinach');
    expect(grocery[0].key).toBe('coles');
  });
});

describe('partitionShopHits', () => {
  it('separates active supported shops, paused supported shops, and other shops', () => {
    const partitioned = partitionShopHits([
      { id: '1', shop: 'Coles Supermarkets', supported: true },
      { id: '2', shop: 'Kmart', supported: true },
      { id: '3', shop: 'Chemist Warehouse', supported: true },
      { id: '4', shop: 'Woolworths', supported: true },
      { id: '5', shop: 'BIG W', supported: true },
      { id: '6', shop: 'Harris Farm Markets', supported: false },
      { id: '7', shop: 'Amazon AU', supported: false }
    ]);

    expect(partitioned.supported.map((h) => h.id)).toEqual(['1', '2', '3']);
    expect(partitioned.paused.map((h) => h.id)).toEqual(['4', '5']);
    expect(partitioned.other.map((h) => h.id)).toEqual(['6', '7']);
  });
});

describe('buildShopSearchLinkForShop', () => {
  it('builds a direct search URL for a specific shop including paused shops', () => {
    expect(buildShopSearchLinkForShop('Woolworths', 'bulla vanilla ice cream')).toMatchObject({
      key: 'woolworths',
      shop: 'Woolworths',
      href: 'https://www.woolworths.com.au/shop/search/products?searchTerm=bulla%20vanilla%20ice%20cream'
    });
    expect(buildShopSearchLinkForShop('BIG W', 'hot wheels')).toMatchObject({
      key: 'bigw',
      shop: 'Big W',
      href: 'https://www.bigw.com.au/search?text=hot%20wheels'
    });
    expect(buildShopSearchLinkForShop('Unknown Corner Shop', 'milk')).toBeNull();
    expect(buildShopSearchLinkForShop('coles', '   ')).toBeNull();
  });
});
