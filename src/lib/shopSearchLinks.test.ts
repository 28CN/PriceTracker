import { describe, expect, it } from 'vitest';

import {
  areShopHitsMostlyUntrackable,
  buildDirectShopSearchLinks,
  parsePastedTrackUrl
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

  it('includes The Reject Shop and Priceline in directShopSearchLinks', () => {
    const links = buildDirectShopSearchLinks('panadol');
    const byKey = new Map(links.map((entry) => [entry.key, entry]));
    expect(byKey.get('therejectshop')?.href).toBe('https://www.rejectshop.com.au/search?q=panadol');
    expect(byKey.get('priceline')?.href).toBe('https://www.priceline.com.au/search?text=panadol');
  });
});
