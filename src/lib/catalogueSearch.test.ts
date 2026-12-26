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

  it('ranks exact-word and prefix matches before fuzzy matches and rejects 4-letter fuzzy noise', () => {
    const custom: CatalogueItem[] = [
      {
        id: 'fuzzy-item',
        name: 'Salted Buter 250g',
        packIds: [],
        image: null,
        links: [{ retailer: 'Coles', url: 'https://www.coles.com.au/product/buter-1', price: 3, size: '250g' }]
      },
      {
        id: 'prefix-item',
        name: 'Buttermilk Pancakes',
        packIds: [],
        image: null,
        links: [{ retailer: 'Coles', url: 'https://www.coles.com.au/product/pancakes-2', price: 2, size: null }]
      },
      {
        id: 'exact-item',
        name: 'Western Star Butter 250g',
        packIds: [],
        image: null,
        links: [{ retailer: 'Coles', url: 'https://www.coles.com.au/product/butter-3', price: 4, size: '250g' }]
      },
      {
        id: 'four-letter-noise',
        name: 'Mild Salsa 300g',
        packIds: [],
        image: null,
        links: [{ retailer: 'Coles', url: 'https://www.coles.com.au/product/salsa-4', price: 4, size: '300g' }]
      }
    ];

    const results = searchCatalogue('butter', custom);
    expect(results.map((item) => item.id)).toEqual(['exact-item', 'prefix-item', 'fuzzy-item']);
    expect(searchCatalogue('milk', custom)).toEqual([]);
  });

  it('supports shop+product queries and everyday synonyms', () => {
    const kmartWipes = searchCatalogue('kmart wipes', allItems);
    expect(kmartWipes.length).toBeGreaterThan(0);
    expect(kmartWipes.every((item) => item.links.some((l) => l.retailer === 'Kmart'))).toBe(true);

    const wipes = searchCatalogue('wipes', allItems, 20);
    expect(wipes.length).toBeGreaterThan(0);
    expect(wipes.some((item) => item.id === 'bosch-wiper-blade-20')).toBe(false);
    expect(wipes.some((item) => item.name.toLowerCase().includes('wipe'))).toBe(true);

    const diapers = searchCatalogue('diapers', allItems);
    expect(diapers.some((item) => item.name.toLowerCase().includes('nappies'))).toBe(true);
  });

  it('does not return unrelated catalogue items for plural queries', () => {
    const brushes = searchCatalogue('brushes', allItems, 20);
    expect(brushes.some((item) => item.name.toLowerCase().includes('brush head'))).toBe(true);
    expect(brushes.some((item) => item.name.toLowerCase().includes('brushless'))).toBe(false);

    const tables = searchCatalogue('tables', allItems, 20);
    expect(tables.some((item) => item.name.toLowerCase().includes('tablet'))).toBe(false);

    const quilts = searchCatalogue('quilts', allItems, 20);
    expect(quilts.some((item) => item.name.toLowerCase().includes('quilton'))).toBe(false);

    const wipers = searchCatalogue('wipers', allItems, 20);
    expect(wipers.some((item) => item.id === 'bosch-wiper-blade-20')).toBe(true);
    expect(wipers.some((item) => /\bwipes?\b/i.test(item.name))).toBe(false);

    const breads = searchCatalogue('breads', allItems, 20);
    expect(breads.some((item) => item.name.toLowerCase().includes('b-ready'))).toBe(false);

    // Singular queries keep their prefix behaviour.
    expect(searchCatalogue('brush', allItems, 20).some((item) => item.name.toLowerCase().includes('brushless'))).toBe(true);
    expect(searchCatalogue('table', allItems, 20).some((item) => item.name.toLowerCase().includes('tablet'))).toBe(true);

    // Plural/singular equivalence keeps working.
    expect(searchCatalogue('batteries', allItems, 20).some((item) => item.id === 'dewalt-18v-5ah-battery')).toBe(true);
    expect(searchCatalogue('battery', allItems, 20).length).toBeGreaterThan(0);
    expect(searchCatalogue('wheels', allItems, 20).some((item) => item.name.toLowerCase().includes('hot wheels'))).toBe(true);
    expect(searchCatalogue('hotwheels', allItems, 20).some((item) => item.name.toLowerCase().includes('hot wheels'))).toBe(true);
  });

  it('does not fuzzy-match different sizes, units, or pack counts in the catalogue', () => {
    const ml500 = searchCatalogue('500ml', allItems, 50);
    expect(ml500.some((item) => item.name === 'Vanish Oxi Action Spray 500mL')).toBe(true);
    expect(ml500.some((item) => item.name === 'Morning Fresh Dishwashing Liquid 900mL')).toBe(false);
    expect(ml500.some((item) => item.name === 'Panadol 500mg Tablets 16 Pack')).toBe(false);

    const pack320 = searchCatalogue('320 pack', allItems, 50);
    expect(pack320.some((item) => item.name === 'Huggies Baby Wipes Unscented 320 Pack')).toBe(true);
    expect(pack320.some((item) => item.name === 'Quilton 3 Ply Toilet Tissue 30 Pack')).toBe(false);

    const pack12 = searchCatalogue('12 pack', allItems, 50);
    expect(pack12.some((item) => item.name === 'Multix Drawstring Bin Liners 10 Pack')).toBe(false);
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
    // Toyworld ($3.49) is cheaper than paused Woolworths ($4) and is active.
    expect(lowestCataloguePrice(item!)).toEqual({
      price: 3.49,
      retailer: 'Toyworld',
      paused: false
    });

    // When a paused shop is cheaper than an active shop, the active shop still wins.
    const pausedCheaper: CatalogueItem = {
      id: 'paused-cheaper-test',
      name: 'Test Item',
      packIds: ['diecast'],
      image: null,
      links: [
        {
          retailer: 'Woolworths',
          url: 'https://www.woolworths.com.au/shop/productdetails/123',
          price: 4,
          size: 'each'
        },
        {
          retailer: 'Toyworld',
          url: 'https://www.toyworld.com.au/products/test-item',
          price: 5,
          size: null
        }
      ]
    };
    expect(lowestCataloguePrice(pausedCheaper)).toEqual({
      price: 5,
      retailer: 'Toyworld',
      paused: false
    });
    expect(lowestCataloguePrice(pausedCheaper, [])).toEqual({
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
