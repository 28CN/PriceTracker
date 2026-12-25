import { describe, expect, it } from 'vitest';

import {
  cacheKeyForQuery,
  isSupportedShopName,
  matchCachedShopHits,
  normalizeQuery,
  parseShoppingResults,
  parseStores,
  type CacheSearchRow
} from './productSearch';

describe('normalizeQuery & cacheKeyForQuery', () => {
  it('lowercases and collapses punctuation', () => {
    expect(normalizeQuery('  Hot   Wheels!! 10-Pack ')).toBe('hot wheels 10-pack');
  });

  it('normalises cache keys so spacing and punctuation variants share one entry', () => {
    expect(cacheKeyForQuery('hot wheels')).toBe('q:hotwheels');
    expect(cacheKeyForQuery('hotwheels')).toBe('q:hotwheels');
    expect(cacheKeyForQuery('Hot-Wheels!')).toBe('q:hotwheels');
  });
});

describe('isSupportedShopName', () => {
  it('matches Google shop names to crawled shops', () => {
    expect(isSupportedShopName('BIG W')).toBe(true);
    expect(isSupportedShopName('Coles Supermarkets')).toBe(true);
    expect(isSupportedShopName('Kogan.com')).toBe(false);
    expect(isSupportedShopName('Mr Toys Toyworld')).toBe(true);
    expect(isSupportedShopName('Cash Converters')).toBe(false);
  });
});

describe('parseShoppingResults', () => {
  it('keeps the fields we need and puts supported shops first', () => {
    const hits = parseShoppingResults({
      shopping_results: [
        { product_id: '11', title: 'Car A', source: 'Kogan.com', extracted_price: 9, thumbnail: 'https://x/a.jpg', immersive_product_page_token: 'ta' },
        { product_id: '22', title: 'Car B', source: 'Kmart', extracted_price: 15, thumbnail: 'http://x/b.jpg', immersive_product_page_token: 'tb' },
        { product_id: '22', title: 'Dup', source: 'Kmart' },
        { title: 'No id', source: 'Kmart' }
      ]
    });
    expect(hits.map((h) => [h.id, h.shop, h.supported])).toEqual([
      ['22', 'Kmart', true],
      ['11', 'Kogan.com', false]
    ]);
    expect(hits[0].imageUrl).toBeNull();
    expect(hits[1]).toMatchObject({ price: 9, imageUrl: 'https://x/a.jpg', token: 'ta' });
  });

  it('surfaces active supported shops beyond the first max rows and ranks them ahead of paused and other shops', () => {
    const filler = Array.from({ length: 14 }, (_, idx) => ({
      product_id: String(100 + idx),
      title: `Cola ${idx}`,
      source: 'FoodWorks',
      extracted_price: 4
    }));
    const hits = parseShoppingResults(
      {
        shopping_results: [
          ...filler,
          { product_id: '201', title: 'Cola WW', source: 'Woolworths', extracted_price: 3.5 },
          { product_id: '202', title: 'Cola Coles', source: 'Coles Supermarkets', extracted_price: 3.6 }
        ]
      },
      12
    );
    expect(hits).toHaveLength(12);
    expect(hits[0]).toMatchObject({ id: '202', shop: 'Coles Supermarkets', supported: true });
    expect(hits[1]).toMatchObject({ id: '201', shop: 'Woolworths', supported: true });
  });
});

describe('parseStores', () => {
  it('cleans retailer links and flags the ones we can track', () => {
    const offers = parseStores({
      product_results: {
        stores: [
          { name: 'Amazon AU', link: 'https://www.amazon.com.au/x/dp/B000', extracted_price: 15 },
          {
            name: 'Kmart',
            link: 'https://www.kmart.com.au/product/hot-wheels-10-pack-87995756/?utm_source=google&srsltid=abc',
            extracted_price: 15
          }
        ]
      }
    });
    expect(offers[0]).toEqual({
      shop: 'Kmart',
      url: 'https://www.kmart.com.au/product/hot-wheels-10-pack-87995756',
      price: 15,
      trackable: true
    });
    expect(offers[1]).toMatchObject({ shop: 'Amazon AU', trackable: false });
  });
});

describe('matchCachedShopHits', () => {
  const now = new Date('2026-11-23T08:00:00Z').getTime();
  const rows: CacheSearchRow[] = [
    {
      query_key: 'q:hot wheels',
      fetched_at: '2026-11-05T04:00:00Z', // stale (>24h)
      results: [
        { id: '1', name: 'Hot Wheels 5-Pack Cars', price: 12, imageUrl: null, shop: 'Kmart', token: 't1', supported: true },
        { id: '2', name: 'Hot Wheels Track Builder', price: 29, imageUrl: null, shop: 'Big W', token: 't2', supported: true }
      ]
    },
    {
      query_key: 'q:hotwheels',
      fetched_at: '2026-11-23T06:00:00Z', // fresh (2h ago)
      results: [
        { id: '1', name: 'Hot Wheels 5-Pack Cars', price: 10, imageUrl: null, shop: 'Kmart', token: 't1', supported: true }
      ]
    }
  ];

  it('matches fuzzily across spacing/plurals, deduplicates keeping newest, and flags stale rows', () => {
    const hits = matchCachedShopHits('hotwheels', rows, now);
    expect(hits).toHaveLength(2);
    const pack = hits.find((h) => h.id === '1');
    const track = hits.find((h) => h.id === '2');
    expect(pack).toMatchObject({ price: 10, stale: false, fetchedAt: '2026-11-23T06:00:00Z' });
    expect(track).toMatchObject({ price: 29, stale: true, fetchedAt: '2026-11-05T04:00:00Z' });
  });

  it('matches plural/singular queries against stale cache rows', () => {
    const hits = matchCachedShopHits('car', rows, now);
    expect(hits.map((h) => h.id)).toEqual(['1']);
  });

  it('does not surface unrelated cached Coca Cola when searching "wipes" or unsupported shop words', () => {
    const noisyRows: CacheSearchRow[] = [
      {
        query_key: 'q:cola',
        fetched_at: '2026-12-15T00:00:00Z',
        results: [
          {
            id: 'coke-wine',
            name: 'Coca Cola 330ml Cans',
            price: 32,
            imageUrl: null,
            shop: 'The Loose Dozen - Fine Wine & Spirits',
            token: 'tw',
            supported: false
          },
          {
            id: 'coke-coles',
            name: 'Coca-Cola Classic 1.25L',
            price: 3.65,
            imageUrl: null,
            shop: 'Coles Supermarkets',
            token: 'tc',
            supported: false // stale flag should self-heal to true
          }
        ]
      }
    ];
    expect(matchCachedShopHits('wipes', noisyRows, now)).toEqual([]);
    expect(matchCachedShopHits('wine', noisyRows, now)).toEqual([]);
    const colaHits = matchCachedShopHits('cola', noisyRows, now);
    expect(colaHits.map((h) => [h.id, h.supported])).toEqual([
      ['coke-coles', true],
      ['coke-wine', false]
    ]);
  });
});

describe('parseKmartConstructorResults & mergeShopHits', () => {
  it('parses direct and partner Kmart hits, filters Marketplace-only and invalid rows, and cleans URLs', async () => {
    const { parseKmartConstructorResults } = await import('./productSearch');
    const hits = parseKmartConstructorResults({
      response: {
        results: [
          {
            value: 'Marketplace Blender',
            data: {
              id: 'MK1',
              url: '/product/marketplace-blender-mk1/',
              price: 49,
              Seller: ['Marketplace']
            }
          },
          {
            value: 'Officeworks Partner Wipes',
            data: {
              id: 'P_110035614',
              url: '/product/huggies-baby-wipes-unscented-320-pack-110035614/?utm_source=test',
              price: 18,
              image_url: 'https://assets.kmart.com.au/transform/wipes.jpg',
              Seller: ['Officeworks']
            }
          },
          {
            value: 'Glen 20 Disinfectant Spray 300g',
            data: {
              id: 'P_110037505',
              url: '/product/glen-20-disinfectant-spray-300g-110037505/',
              price: 10,
              image_url: 'http://insecure.example/img.jpg',
              Seller: ['Kmart']
            }
          },
          {
            value: 'Missing Price Item',
            data: {
              id: 'P_999',
              url: '/product/missing-price-999/',
              Seller: ['Kmart']
            }
          }
        ]
      }
    });

    expect(hits).toEqual([
      {
        id: 'kmart:P_110037505',
        name: 'Glen 20 Disinfectant Spray 300g',
        price: 10,
        imageUrl: null,
        shop: 'Kmart',
        token: null,
        supported: true,
        url: 'https://www.kmart.com.au/product/glen-20-disinfectant-spray-300g-110037505'
      },
      {
        id: 'kmart:P_110035614',
        name: 'Officeworks Partner Wipes',
        price: 18,
        imageUrl: 'https://assets.kmart.com.au/transform/wipes.jpg',
        shop: 'Kmart',
        token: null,
        supported: true,
        url: 'https://www.kmart.com.au/product/huggies-baby-wipes-unscented-320-pack-110035614'
      }
    ]);
  });

  it('merges primary and extra hits deduplicating by URL and ranking active supported first', async () => {
    const { mergeShopHits } = await import('./productSearch');
    const merged = mergeShopHits(
      [
        { id: 'u1', name: 'Soap Bag', price: 9, imageUrl: null, shop: 'Amazon AU', token: 't1', supported: false },
        {
          id: 'k1',
          name: 'Glen 20 Spray',
          price: 10,
          imageUrl: null,
          shop: 'Kmart',
          token: 'tk',
          supported: true,
          url: 'https://www.kmart.com.au/product/glen-20-disinfectant-spray-300g-110037505'
        }
      ],
      [
        {
          id: 'kmart:dup',
          name: 'Glen 20 Disinfectant Spray 300g',
          price: 10,
          imageUrl: null,
          shop: 'Kmart',
          token: null,
          supported: true,
          url: 'https://www.kmart.com.au/product/glen-20-disinfectant-spray-300g-110037505/'
        },
        {
          id: 'kmart:2',
          name: 'Dettol Wipes 15 Pack',
          price: 3.5,
          imageUrl: null,
          shop: 'Kmart',
          token: null,
          supported: true,
          url: 'https://www.kmart.com.au/product/dettol-wipes-42538981'
        }
      ]
    );

    expect(merged.map((h) => h.id)).toEqual(['k1', 'kmart:2', 'u1']);
  });

  it('filters out unrelated Kmart Constructor zero-hit semantic noise when query is given', async () => {
    const { parseKmartConstructorResults } = await import('./productSearch');
    const spinachNoise = parseKmartConstructorResults(
      {
        response: {
          results: [
            {
              value: 'Squishy Happy! Butter',
              data: { id: '43810246', url: '/product/squishy-happy-butter-43810246/', price: 5, Seller: ['Kmart'] }
            },
            {
              value: 'Trend Hub Jumbo Squishy - Big Cucumber',
              data: { id: '43841745', url: '/product/trend-hub-jumbo-squishy-big-cucumber-43841745/', price: 10, Seller: ['Kmart'] }
            },
            {
              value: '2 Compartment Fridge Storage',
              data: { id: '43475643', url: '/product/2-compartment-fridge-storage-43475643/', price: 14, Seller: ['Kmart', 'Target'] }
            }
          ]
        }
      },
      8,
      'spinach'
    );
    expect(spinachNoise).toEqual([]);

    const nappiesHits = parseKmartConstructorResults(
      {
        response: {
          results: [
            {
              value: '12 Pack Cotton Terry Nappies',
              data: { id: '42257622', url: '/product/12-pack-cotton-terry-nappies-42257622/', price: 20, Seller: ['Kmart'] }
            },
            {
              value: '200 Pack Nappy Bags',
              data: { id: '43675340', url: '/product/200-pack-nappy-bags-43675340/', price: 3, Seller: ['Kmart'] }
            },
            {
              value: 'Baby Bib 3 Pack',
              data: { id: '99999999', url: '/product/baby-bib-3-pack-99999999/', price: 5, Seller: ['Kmart'] }
            }
          ]
        }
      },
      8,
      'nappies'
    );
    expect(nappiesHits.map((h) => h.id)).toEqual(['kmart:42257622', 'kmart:43675340']);
  });
});
