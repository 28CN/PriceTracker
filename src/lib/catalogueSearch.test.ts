import { describe, expect, it } from 'vitest';

import { getCatalogue, type CatalogueItem } from './catalogue';
import { lowestCataloguePrice, searchCatalogue } from './catalogueSearch';

const allItems = getCatalogue().items;

describe('searchCatalogue', () => {
  it('returns empty for empty, whitespace, or 1-letter queries', () => {
    expect(searchCatalogue('', allItems)).toEqual([]);
    expect(searchCatalogue('   ', allItems)).toEqual([]);
    expect(searchCatalogue('m', allItems)).toEqual([]);
    expect(searchCatalogue(' a ', allItems)).toEqual([]);
    expect(searchCatalogue('!', allItems)).toEqual([]);
  });

  it('finds milk items and respects default limit of 8', () => {
    const results = searchCatalogue('milk', allItems);
    expect(results.length).toBeGreaterThan(0);
    expect(results.length).toBeLessThanOrEqual(8);
    expect(results.some((item) => item.id === 'dairy-farmers-full-cream-2l')).toBe(true);
    expect(results.some((item) => item.id === 'a2-full-cream-milk-2l')).toBe(true);
    // Exact name matches for "milk" rank before pack-only dairy matches.
    expect(results[0].name.toLowerCase()).toContain('milk');
  });

  it('matches compact queries like "hotwheels" against "Hot Wheels"', () => {
    const results = searchCatalogue('hotwheels', allItems);
    expect(results.length).toBeGreaterThan(0);
    expect(results[0].name.toLowerCase()).toContain('hot wheels');
    expect(results.some((item) => item.id === 'hot-wheels-basic-car')).toBe(true);
  });

  it('finds "makita drill"', () => {
    const results = searchCatalogue('makita drill', allItems);
    expect(results.length).toBeGreaterThan(0);
    expect(results[0].id).toBe('makita-18v-brushless-drill-skin');
  });

  it('matches across item name and pack name for "toilet paper"', () => {
    const results = searchCatalogue('toilet paper', allItems);
    expect(results.length).toBeGreaterThan(0);
    expect(results.some((item) => item.id === 'quilton-3-ply-toilet-tissue-24pk')).toBe(true);
    expect(results.every((item) => item.packIds.includes('paper'))).toBe(true);
  });

  it('finds "dewalt battery"', () => {
    const results = searchCatalogue('dewalt battery', allItems);
    expect(results.length).toBeGreaterThan(0);
    expect(results.some((item) => item.id === 'dewalt-18v-5ah-battery')).toBe(true);
  });

  it('ranks exact-word and prefix matches before fuzzy matches', () => {
    const custom: CatalogueItem[] = [
      {
        id: 'fuzzy-item',
        name: 'Malk Drink 1L',
        packIds: [],
        image: null,
        links: [{ retailer: 'Woolworths', url: 'https://example.com/1', price: 3, size: '1L' }]
      },
      {
        id: 'prefix-item',
        name: 'Milky Way Bar',
        packIds: [],
        image: null,
        links: [{ retailer: 'Woolworths', url: 'https://example.com/2', price: 2, size: null }]
      },
      {
        id: 'exact-item',
        name: 'Full Cream Milk 2L',
        packIds: [],
        image: null,
        links: [{ retailer: 'Woolworths', url: 'https://example.com/3', price: 4, size: '2L' }]
      }
    ];

    const results = searchCatalogue('milk', custom);
    expect(results.map((item) => item.id)).toEqual(['exact-item', 'prefix-item', 'fuzzy-item']);
  });

  it('respects custom limit', () => {
    const results = searchCatalogue('milk', allItems, 3);
    expect(results).toHaveLength(3);
    expect(searchCatalogue('milk', allItems, 0)).toEqual([]);
  });
});

describe('lowestCataloguePrice', () => {
  it('prefers an active shop price over a paused shop price', () => {
    const item = allItems.find((entry) => entry.id === 'hot-wheels-basic-car');
    expect(item).toBeDefined();
    // Woolworths ($4) is paused, so Toyworld ($14.99) is preferred when active.
    expect(lowestCataloguePrice(item!)).toEqual({
      price: 14.99,
      retailer: 'Toyworld',
      paused: false
    });
    // When no shops are paused, Woolworths ($4) wins as the cheapest.
    expect(lowestCataloguePrice(item!, [])).toEqual({
      price: 4,
      retailer: 'Woolworths',
      paused: false
    });
  });

  it('marks paused when only paused shops have a price', () => {
    const pausedOnly: CatalogueItem = {
      id: 'smiths-test',
      name: "Smith's Chips 170g",
      packIds: ['snacks'],
      image: null,
      links: [
        {
          retailer: 'Woolworths',
          url: 'https://www.woolworths.com.au/shop/productdetails/123',
          price: 5,
          size: '170g'
        }
      ]
    };
    expect(lowestCataloguePrice(pausedOnly)).toEqual({
      price: 5,
      retailer: 'Woolworths',
      paused: true
    });
  });

  it('returns null when no link has a price', () => {
    const item = allItems.find((entry) => entry.id === 'hot-wheels-super-rigs');
    expect(item).toBeDefined();
    expect(lowestCataloguePrice(item!)).toBeNull();
  });
});
