import { describe, expect, it } from 'vitest';

import { browserCanLoadImage, productThumb } from './productImage';
import type { ProductView } from './types';

function makeProduct(overrides: Partial<ProductView> = {}): ProductView {
  return {
    id: 'prod-1',
    name: 'Test Milk 2L',
    categoryId: null,
    categoryName: 'Dairy',
    imageUrl: 'https://cdn.example.com/milk.png',
    targetPrice: 5,
    lowestPrice: 4.5,
    lowestRetailer: 'Coles',
    links: [
      {
        id: 'link-1',
        retailer: 'Coles',
        url: 'https://www.coles.com.au/product/milk-1',
        imageUrl: 'https://cdn.coles.com.au/milk.png',
        imageCandidates: [],
        packSize: '2 L',
        isActive: true,
        stockStatus: 'in_stock',
        latestPrice: 4.5,
        priceStale: false,
        latestAt: '2026-12-06T00:00:00Z',
        createdAt: '2026-12-01T00:00:00Z'
      }
    ],
    ...overrides
  };
}

describe('productThumb', () => {
  it('uses /api/thumb by default', () => {
    const thumb = productThumb(makeProduct());
    expect(thumb?.proxied).toMatch(/^\/api\/thumb\?product=prod-1&v=/);
    expect(thumb?.raw).toBe('https://cdn.example.com/milk.png');
  });

  it('uses the raw image URL directly when direct is true', () => {
    const thumb = productThumb(makeProduct(), null, { direct: true });
    expect(thumb).toEqual({
      proxied: 'https://cdn.example.com/milk.png',
      raw: 'https://cdn.example.com/milk.png'
    });
  });

  it('uses the link raw image URL directly when product imageUrl is absent', () => {
    const thumb = productThumb(makeProduct({ imageUrl: null }), 'link-1', { direct: true });
    expect(thumb).toEqual({
      proxied: 'https://cdn.coles.com.au/milk.png',
      raw: 'https://cdn.coles.com.au/milk.png'
    });
  });

  it('returns null when neither product nor links have an image', () => {
    const thumb = productThumb(
      makeProduct({
        imageUrl: null,
        links: [{ ...makeProduct().links[0], imageUrl: null }]
      }),
      null,
      { direct: true }
    );
    expect(thumb).toBeNull();
  });
});

describe('browserCanLoadImage', () => {
  it('allows normal https shop image hosts', () => {
    expect(browserCanLoadImage('https://cdn.coles.com.au/milk.png')).toBe(true);
  });

  it('rejects blocked hosts and non-http protocols', () => {
    expect(browserCanLoadImage('https://cdn0.woolworths.media/content/1.jpg')).toBe(false);
    expect(browserCanLoadImage('https://www.bigw.com.au/medias/1.jpg')).toBe(false);
    expect(browserCanLoadImage('javascript:alert(1)')).toBe(false);
    expect(browserCanLoadImage('not-a-url')).toBe(false);
  });
});
