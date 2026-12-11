import { describe, expect, it } from 'vitest';

import {
  extractTrackUrl,
  findExisting,
  parseTrackFrom,
  parseTrackImage,
  parseTrackPrice,
  rankProductsForLink,
  sameShopLink,
  nameFromUrlSlug,
  suggestedName,
  trackPathFor,
  type TrackCandidate
} from './trackLink';

describe('extractTrackUrl', () => {
  it('prefers url param and strips tracking params', () => {
    expect(
      extractTrackUrl({
        url: 'https://www.kmart.com.au/product/bluey-plush-43000001/?utm_source=ig&fbclid=abc#details',
        text: 'https://www.target.com.au/p/other/1'
      })
    ).toBe('https://www.kmart.com.au/product/bluey-plush-43000001');
  });

  it('extracts Android share URL embedded in text and strips trailing punctuation', () => {
    expect(
      extractTrackUrl({
        text: 'Bluey plush https://www.kmart.com.au/product/x-123/ via Chrome'
      })
    ).toBe('https://www.kmart.com.au/product/x-123');

    expect(
      extractTrackUrl({
        text: 'Check this out (https://www.target.com.au/p/lego-set/68123456?utm_medium=share).'
      })
    ).toBe('https://www.target.com.au/p/lego-set/68123456');

    expect(
      extractTrackUrl({
        text: 'Look here: https://www.coles.com.au/product/milk-2l-123456,'
      })
    ).toBe('https://www.coles.com.au/product/milk-2l-123456');
  });

  it('falls back to title when url and text have no valid link', () => {
    expect(
      extractTrackUrl({
        title: 'See https://www.bunnings.com.au/ryobi-drill_p0123456)'
      })
    ).toBe('https://www.bunnings.com.au/ryobi-drill_p0123456');
  });

  it('rejects non-http(s) schemes', () => {
    expect(extractTrackUrl({ url: 'javascript:alert(1)' })).toBeNull();
    expect(extractTrackUrl({ url: 'data:text/html,hi' })).toBeNull();
    expect(extractTrackUrl({ url: 'chrome://extensions' })).toBeNull();
    expect(extractTrackUrl({ text: 'open javascript:void(0) now' })).toBeNull();
    expect(extractTrackUrl({})).toBeNull();
  });

  it('does not enforce listing-vs-product here (listing pages still return cleaned URL)', () => {
    expect(extractTrackUrl({ url: 'https://www.kmart.com.au/category/toys/?utm_source=x' })).toBe(
      'https://www.kmart.com.au/category/toys'
    );
  });

  it('caps input length at 2000 characters', () => {
    const longFiller = 'a'.repeat(2050);
    expect(
      extractTrackUrl({
        text: `${longFiller} https://www.kmart.com.au/product/too-far-123`
      })
    ).toBeNull();
  });
});

describe('suggestedName', () => {
  it('cleans shop suffixes and leading Buy from title', () => {
    expect(suggestedName({ title: 'Buy Bluey Plush | Kmart Australia' })).toBe('Bluey Plush');
    expect(suggestedName({ title: 'LEGO Classic Bricks - Target' })).toBe('LEGO Classic Bricks');
  });

  it('falls back to text without the URL', () => {
    expect(
      suggestedName({
        text: 'Bluey plush https://www.kmart.com.au/product/x-123/ via Chrome'
      })
    ).toBe('Bluey plush');
  });

  it('ignores a title that is only a URL', () => {
    expect(
      suggestedName({
        title: 'https://www.kmart.com.au/product/x-123/',
        text: 'Bluey plush https://www.kmart.com.au/product/x-123/'
      })
    ).toBe('Bluey plush');
  });
});

describe('parseTrackImage & parseTrackPrice & trackPathFor', () => {
  it('accepts only valid public https images', () => {
    expect(parseTrackImage('https://cdn.kmart.com.au/img/1.jpg')).toBe(
      'https://cdn.kmart.com.au/img/1.jpg'
    );
    expect(parseTrackImage('http://cdn.kmart.com.au/img/1.jpg')).toBeNull();
    expect(parseTrackImage('javascript:alert(1)')).toBeNull();
    expect(parseTrackImage('https://127.0.0.1/a.png')).toBeNull();
  });

  it('parses positive price values safely', () => {
    expect(parseTrackPrice('29.95')).toBe(29.95);
    expect(parseTrackPrice('$1,249.00')).toBe(1249);
    expect(parseTrackPrice('-5')).toBeNull();
    expect(parseTrackPrice('0')).toBeNull();
    expect(parseTrackPrice('free')).toBeNull();
  });

  it('preserves only allowed track params and caps values', () => {
    const path = trackPathFor({
      url: 'https://www.kmart.com.au/product/x-123/',
      title: 'Bluey Plush',
      image: 'https://cdn.kmart.com.au/img/1.jpg',
      price: '19.00',
      from: 'ext'
    });
    expect(path).toContain('/track?');
    const parsed = new URL(path, 'https://pt.invalid');
    expect(parsed.searchParams.get('url')).toBe('https://www.kmart.com.au/product/x-123/');
    expect(parsed.searchParams.get('title')).toBe('Bluey Plush');
    expect(parsed.searchParams.get('image')).toBe('https://cdn.kmart.com.au/img/1.jpg');
    expect(parsed.searchParams.get('price')).toBe('19.00');
    expect(parsed.searchParams.get('from')).toBe('ext');
    expect(trackPathFor({})).toBe('/track');
  });

  it('keeps from only when equal to ext and drops all other values', () => {
    expect(parseTrackFrom('ext')).toBe('ext');
    expect(parseTrackFrom(['ext', 'other'])).toBe('ext');
    expect(parseTrackFrom('EXT')).toBeNull();
    expect(parseTrackFrom('web')).toBeNull();
    expect(parseTrackFrom('')).toBeNull();
    expect(parseTrackFrom(null)).toBeNull();
    expect(parseTrackFrom(undefined)).toBeNull();

    const withExt = new URL(
      trackPathFor({ url: 'https://www.kmart.com.au/product/x-123/', from: 'ext' }),
      'https://pt.invalid'
    );
    expect(withExt.searchParams.get('from')).toBe('ext');

    for (const bad of ['web', 'popup', 'EXT', 'javascript:alert(1)', '']) {
      const parsed = new URL(
        trackPathFor({ url: 'https://www.kmart.com.au/product/x-123/', from: bad }),
        'https://pt.invalid'
      );
      expect(parsed.searchParams.has('from')).toBe(false);
    }

    expect(trackPathFor({ from: 'ext' })).toBe('/track?from=ext');
    expect(trackPathFor({ from: 'other' })).toBe('/track');
  });
});

describe('rankProductsForLink', () => {
  const products: TrackCandidate[] = [
    {
      id: 'p1',
      name: 'Hot Wheels 5 Pack',
      imageUrl: null,
      createdAt: '2026-11-01T00:00:00Z',
      links: [{ url: 'https://www.target.com.au/p/hw-5/1', retailer: 'Target' }]
    },
    {
      id: 'p2',
      name: 'Bluey Heeler Family Plush',
      imageUrl: null,
      createdAt: '2026-11-05T00:00:00Z',
      links: [{ url: 'https://www.bigw.com.au/product/bluey/p/1', retailer: 'Big W' }]
    },
    {
      id: 'p3',
      name: 'Espresso Coffee Beans 1kg',
      imageUrl: null,
      createdAt: '2026-12-01T00:00:00Z',
      links: [{ url: 'https://www.coles.com.au/product/beans-1kg', retailer: 'Coles' }]
    }
  ];

  it('returns empty list for empty products', () => {
    expect(rankProductsForLink([], { query: '', name: 'Bluey Plush' })).toEqual([]);
    expect(rankProductsForLink([], { query: 'bluey', name: 'Bluey Plush' })).toEqual([]);
  });

  it('orders by recency when query is empty, putting suggested close name matches first', () => {
    const ranked = rankProductsForLink(products, {
      query: '',
      name: 'Bluey Heeler Plush - Kmart Australia'
    });
    expect(ranked.map((r) => ({ id: r.product.id, suggested: r.suggested }))).toEqual([
      { id: 'p2', suggested: true },
      { id: 'p3', suggested: false },
      { id: 'p1', suggested: false }
    ]);
  });

  it('keeps input order when timestamps are omitted', () => {
    const noDates: TrackCandidate[] = [
      { id: 'a', name: 'Kettle', imageUrl: null, links: [] },
      { id: 'b', name: 'Toaster', imageUrl: null, links: [] },
      { id: 'c', name: 'Blender', imageUrl: null, links: [] }
    ];
    const ranked = rankProductsForLink(noDates, { query: '', name: 'Something Else' });
    expect(ranked.map((r) => r.product.id)).toEqual(['a', 'b', 'c']);
    expect(ranked.every((r) => !r.suggested)).toBe(true);
  });

  it('does not flag single-token or shop-word-only overlap as suggested', () => {
    const ranked = rankProductsForLink(products, {
      query: '',
      name: 'Bluey Kmart Australia'
    });
    expect(ranked.every((r) => !r.suggested)).toBe(true);
  });

  it('matches fuzzy typos and retailer names when query is non-empty', () => {
    const typo = rankProductsForLink(products, { query: 'espreso', name: '' });
    expect(typo.map((r) => r.product.id)).toEqual(['p3']);

    const byShop = rankProductsForLink(products, { query: 'target', name: '' });
    expect(byShop.map((r) => r.product.id)).toEqual(['p1']);

    const byAlias = rankProductsForLink(products, { query: 'bigw', name: '' });
    expect(byAlias.map((r) => r.product.id)).toEqual(['p2']);
  });

  it('caps results at 30', () => {
    const many: TrackCandidate[] = Array.from({ length: 45 }, (_, i) => ({
      id: `p-${i}`,
      name: `Item ${i}`,
      imageUrl: null,
      links: []
    }));
    expect(rankProductsForLink(many, { query: '', name: '' })).toHaveLength(30);
    expect(rankProductsForLink(many, { query: 'Item', name: '' })).toHaveLength(30);
  });
});

describe('findExisting & sameShopLink', () => {
  const products: TrackCandidate[] = [
    {
      id: 'p1',
      name: 'Bluey Plush',
      imageUrl: null,
      links: [
        {
          url: 'https://www.kmart.com.au/product/bluey-plush-43000001/?utm_source=old',
          retailer: 'Kmart'
        },
        {
          url: 'https://www.target.com.au/p/bluey-plush/12345',
          retailer: 'Target'
        }
      ]
    }
  ];

  it('finds existing product comparing cleaned URLs', () => {
    expect(
      findExisting(products, 'https://www.kmart.com.au/product/bluey-plush-43000001/')?.id
    ).toBe('p1');
    expect(
      findExisting(products, 'https://www.kmart.com.au/product/other-product-999')
    ).toBeNull();
  });

  it('detects existing link from the same shop using retailerKey', () => {
    const hit = sameShopLink(products[0], 'https://www.kmart.com.au/product/another-bluey-999');
    expect(hit?.retailer).toBe('Kmart');
    expect(
      sameShopLink(products[0], 'https://www.bigw.com.au/product/bluey-plush/p/123')
    ).toBeNull();
  });
});

describe('suggestedName fallbacks', () => {
  const kmart = 'https://www.kmart.com.au/product/hot-wheels-speedway-hauler-42978220/';

  it('builds a name from the URL slug when there is no title', () => {
    expect(suggestedName({ url: kmart })).toBe('Hot Wheels Speedway Hauler');
  });

  it('ignores a bot-check title and uses the slug', () => {
    expect(suggestedName({ url: kmart, title: 'Just a moment...' })).toBe('Hot Wheels Speedway Hauler');
    expect(suggestedName({ url: kmart, title: 'Attention Required! | Cloudflare' })).toBe(
      'Hot Wheels Speedway Hauler'
    );
  });

  it('ignores a title that is only the shop host', () => {
    expect(suggestedName({ url: kmart, title: 'kmart.com.au' })).toBe('Hot Wheels Speedway Hauler');
  });

  it('keeps a real title over the slug', () => {
    expect(suggestedName({ url: kmart, title: 'Hot Wheels Speedway Hauler - Kmart' })).toBe(
      'Hot Wheels Speedway Hauler'
    );
    expect(suggestedName({ url: kmart, title: 'My own name' })).toBe('My own name');
  });

  it('reads slugs from other shops and drops trailing product numbers', () => {
    expect(nameFromUrlSlug('https://www.jbhifi.com.au/products/hot-wheels-fast-and-furious-premium')).toBe(
      'Hot Wheels Fast and Furious Premium'
    );
    expect(nameFromUrlSlug('https://www.bunnings.com.au/kaboodle-450mm-cabinet_p0812345')).toBe(
      'Kaboodle 450mm Cabinet'
    );
    expect(nameFromUrlSlug('https://www.target.com.au/p/bluey-heeler-plush/68123456')).toBe(
      'Bluey Heeler Plush'
    );
  });

  it('returns nothing when the address has no words', () => {
    expect(nameFromUrlSlug('https://www.kmart.com.au/')).toBe('');
    expect(nameFromUrlSlug('https://www.amazon.com.au/dp/B09L898DCY')).toBe('');
    expect(suggestedName({ url: 'https://www.amazon.com.au/dp/B09L898DCY' })).toBe('');
  });
});
