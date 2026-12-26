import { describe, expect, it } from 'vitest';

import {
  availableSuggestions,
  groupFindsByFollow,
  isFindTracked,
  isNewFind,
  normaliseTrackedUrlSet,
  resolveFindThumb,
  selectHomeDigestFinds,
  shopifyThumbUrl,
  type FollowPref,
  type SeriesFindView
} from './follows';

function makeFind(overrides: Partial<SeriesFindView> = {}): SeriesFindView {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    followKey: 'hot wheels premium',
    retailer: 'Target',
    url: 'https://www.target.com.au/p/hw-premium/100',
    name: 'Hot Wheels Premium Car Culture',
    imageUrl: null,
    price: 8,
    firstSeenAt: '2026-11-28T10:00:00.000Z',
    lastSeenAt: '2026-11-29T10:00:00.000Z',
    tracked: false,
    ...overrides
  };
}

describe('follows helpers', () => {
  it('compares tracked URLs ignoring tracking params and trailing slashes', () => {
    const set = normaliseTrackedUrlSet([
      'https://www.Target.com.au/p/hw-premium/100/?utm_source=test'
    ]);
    expect(isFindTracked('https://www.target.com.au/p/hw-premium/100', set)).toBe(true);
    expect(isFindTracked('https://www.target.com.au/p/hw-premium/200', set)).toBe(false);
  });

  it('flags finds first seen within 7 days as new', () => {
    const nowMs = Date.parse('2026-11-29T12:00:00.000Z');
    expect(isNewFind('2026-11-24T12:00:00.000Z', nowMs)).toBe(true);
    expect(isNewFind('2026-11-20T12:00:00.000Z', nowMs)).toBe(false);
  });

  it('selects up to 3 newest untracked finds from the last 14 days for the home card', () => {
    const nowMs = Date.parse('2026-11-29T12:00:00.000Z');
    const finds = [
      makeFind({ id: '1', firstSeenAt: '2026-11-25T10:00:00.000Z' }),
      makeFind({ id: '2', firstSeenAt: '2026-11-29T10:00:00.000Z' }),
      makeFind({ id: '3', firstSeenAt: '2026-11-28T10:00:00.000Z', tracked: true }),
      makeFind({ id: '4', firstSeenAt: '2026-11-27T10:00:00.000Z' }),
      makeFind({ id: '5', firstSeenAt: '2026-11-26T10:00:00.000Z' }),
      makeFind({ id: '6', firstSeenAt: '2026-11-10T10:00:00.000Z' })
    ];

    const digest = selectHomeDigestFinds(finds, nowMs);
    expect(digest.total).toBe(4);
    expect(digest.items.map((item) => item.id)).toEqual(['2', '4', '5']);
  });

  it('filters out already followed suggestions and groups finds by follow', () => {
    const follows: FollowPref[] = [
      { key: 'hot wheels premium', label: 'Hot Wheels Premium', autoAdd: true },
      { key: 'car culture', label: 'Car Culture', autoAdd: false }
    ];
    const suggestions = availableSuggestions(follows);
    expect(suggestions).not.toContain('Hot Wheels Premium');
    expect(suggestions).not.toContain('Car Culture');
    expect(suggestions).toContain('Team Transport');

    const grouped = groupFindsByFollow(follows, [
      makeFind({ id: 'a', followKey: 'hot wheels premium', firstSeenAt: '2026-11-27T10:00:00.000Z' }),
      makeFind({ id: 'b', followKey: 'hot wheels premium', firstSeenAt: '2026-11-29T10:00:00.000Z' })
    ]);
    expect(grouped).toHaveLength(1);
    expect(grouped[0].follow.key).toBe('hot wheels premium');
    expect(grouped[0].finds.map((f) => f.id)).toEqual(['b', 'a']);
  });

  it('resolves series-find thumbnails to photo, shop logo tile, or placeholder', () => {
    expect(
      resolveFindThumb(
        makeFind({
          retailer: 'Target',
          url: 'https://www.target.com.au/p/hw-premium/100',
          imageUrl: 'https://www.target.com.au/medias/hw.jpg'
        })
      )
    ).toEqual({ kind: 'image', src: 'https://www.target.com.au/medias/hw.jpg' });

    expect(
      resolveFindThumb(
        makeFind({
          retailer: 'Woolworths',
          url: 'https://www.woolworths.com.au/shop/productdetails/123',
          imageUrl: 'https://cdn0.woolworths.media/content/123.jpg'
        })
      )
    ).toEqual({
      kind: 'shop',
      retailer: 'Woolworths',
      url: 'https://www.woolworths.com.au/shop/productdetails/123',
      slug: 'woolworths'
    });

    expect(
      resolveFindThumb(
        makeFind({
          retailer: 'Big W',
          url: 'https://www.bigw.com.au/product/123',
          imageUrl: 'https://www.bigw.com.au/medias/123.jpg'
        })
      )
    ).toEqual({
      kind: 'shop',
      retailer: 'Big W',
      url: 'https://www.bigw.com.au/product/123',
      slug: 'bigw'
    });

    expect(
      resolveFindThumb(
        makeFind({
          retailer: 'Target',
          url: 'https://www.target.com.au/p/hw-premium/100',
          imageUrl: 'https://www.target.com.au/medias/hw.jpg'
        }),
        true
      )
    ).toEqual({
      kind: 'shop',
      retailer: 'Target',
      url: 'https://www.target.com.au/p/hw-premium/100',
      slug: 'target'
    });

    expect(resolveFindThumb(makeFind({ retailer: '   ', url: '', imageUrl: null }))).toEqual({
      kind: 'placeholder'
    });
  });

  it('adds width=96 only to cdn.shopify.com URLs without an existing width param', () => {
    expect(
      shopifyThumbUrl('https://cdn.shopify.com/s/files/1/0001/products/car.jpg?v=123')
    ).toBe('https://cdn.shopify.com/s/files/1/0001/products/car.jpg?v=123&width=96');

    expect(
      shopifyThumbUrl('https://CDN.SHOPIFY.COM/s/files/1/0001/products/car.jpg')
    ).toBe('https://cdn.shopify.com/s/files/1/0001/products/car.jpg?width=96');

    expect(
      shopifyThumbUrl('https://cdn.shopify.com/s/files/1/0001/products/car.jpg?v=123&width=400')
    ).toBe('https://cdn.shopify.com/s/files/1/0001/products/car.jpg?v=123&width=400');

    expect(
      shopifyThumbUrl('https://sub.cdn.shopify.com/s/files/1/0001/products/car.jpg')
    ).toBe('https://sub.cdn.shopify.com/s/files/1/0001/products/car.jpg');

    expect(
      shopifyThumbUrl('https://www.target.com.au/medias/hw.jpg')
    ).toBe('https://www.target.com.au/medias/hw.jpg');

    expect(shopifyThumbUrl('not a url')).toBe('not a url');
  });
});
