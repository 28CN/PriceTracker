import { describe, expect, it } from 'vitest';

import { suggestProductsForExtension } from './extensionProducts';
import type { TrackCandidate } from './trackLink';

function product(id: string, name: string, urls: Array<[string, string]> = []): TrackCandidate {
  return {
    id,
    name,
    imageUrl: null,
    createdAt: '2026-12-01T00:00:00Z',
    links: urls.map(([retailer, url]) => ({ retailer, url }))
  };
}

const LIST = [
  product('1', 'Bluey Plush Toy', [['Kmart', 'https://www.kmart.com.au/product/bluey-plush-1']]),
  product('2', 'Wooden Train Set', [
    ['Target', 'https://www.target.com.au/p/train/1'],
    ['Target', 'https://www.target.com.au/p/train/2'],
    ['Big W', 'https://www.bigw.com.au/product/train/p/9']
  ]),
  product('3', 'Laundry Powder 4kg')
];

describe('suggestProductsForExtension', () => {
  it('lists close name matches first when the query is empty', () => {
    const out = suggestProductsForExtension(LIST, {
      url: 'https://www.bigw.com.au/product/bluey/p/1',
      name: 'Bluey plush'
    });
    expect(out[0]).toMatchObject({ id: '1', suggested: true });
  });

  it('searches by name and by shop', () => {
    expect(suggestProductsForExtension(LIST, { query: 'train' }).map((p) => p.id)).toEqual(['2']);
    expect(suggestProductsForExtension(LIST, { query: 'laundry' }).map((p) => p.id)).toEqual(['3']);
  });

  it('shows each shop once and flags a product that already has this shop', () => {
    const out = suggestProductsForExtension(LIST, {
      query: 'train',
      url: 'https://www.target.com.au/p/train/3'
    });
    expect(out[0].shops).toEqual(['Target', 'Big W']);
    expect(out[0].sameShop).toBe(true);
    const other = suggestProductsForExtension(LIST, {
      query: 'train',
      url: 'https://www.kmart.com.au/product/train-3'
    });
    expect(other[0].sameShop).toBe(false);
  });

  it('keeps the list short and handles no products', () => {
    const many = Array.from({ length: 20 }, (_, i) => product(String(i), `Item ${i}`));
    expect(suggestProductsForExtension(many, {}).length).toBe(6);
    expect(suggestProductsForExtension([], { query: 'x' })).toEqual([]);
  });
});
