import { describe, expect, it } from 'vitest';

import {
  activeCatalogueLinks,
  getItems,
  getPack,
  getPackDisplayItems,
  getPacks,
  isCatalogueItemPausedOnly,
  planPackAdd,
  type CatalogueItem
} from './catalogue';

const sampleItems: CatalogueItem[] = [
  {
    id: 'milk-2l',
    name: 'Dairy Farmers Full Cream Milk 2L',
    packIds: ['dairy'],
    image: 'https://cdn.productimages.coles.com.au/productimages/1.jpg',
    links: [
      { retailer: 'Woolworths', url: 'https://www.woolworths.com.au/shop/productdetails/88436/dairy-farmers', price: 4.7, size: '2L' },
      { retailer: 'Coles', url: 'https://www.coles.com.au/product/dairy-farmers-2l-1234', price: 4.7, size: '2L' }
    ]
  },
  {
    id: 'coles-milk-3l',
    name: 'Coles Full Cream Milk 3L',
    packIds: ['dairy'],
    image: null,
    links: [
      { retailer: 'Coles', url: 'https://www.coles.com.au/product/coles-milk-3l-5678/', price: 4.5, size: '3L' }
    ]
  },
  {
    id: 'butter-250g',
    name: 'Western Star Butter 250g',
    packIds: ['dairy'],
    image: null,
    links: [
      { retailer: 'Woolworths', url: 'https://www.woolworths.com.au/shop/productdetails/999/western-star', price: 5.0, size: '250g' }
    ]
  }
];

describe('planPackAdd', () => {
  it('plans all items when nothing is tracked and no retailer filter is given', () => {
    const plan = planPackAdd({ items: sampleItems, existingUrls: [] });
    expect(plan.toInsert.map((p) => p.item.id)).toEqual(['milk-2l', 'coles-milk-3l', 'butter-250g']);
    expect(plan.toInsert[0].links).toHaveLength(2);
    expect(plan.skipped).toEqual([]);
  });

  it('skips items whose URL is already tracked after cleanHttpUrl normalisation', () => {
    const plan = planPackAdd({
      items: sampleItems,
      existingUrls: [
        'https://www.coles.com.au/product/coles-milk-3l-5678?utm_source=test',
        'https://www.woolworths.com.au/shop/productdetails/88436/dairy-farmers/'
      ]
    });
    expect(plan.toInsert.map((p) => p.item.id)).toEqual(['butter-250g']);
    expect(plan.skipped).toEqual([
      { itemId: 'milk-2l', reason: 'tracked' },
      { itemId: 'coles-milk-3l', reason: 'tracked' }
    ]);
  });

  it('filters links to chosen retailers and skips items with no link at those shops', () => {
    const plan = planPackAdd({
      items: sampleItems,
      retailers: ['Woolworths'],
      existingUrls: []
    });
    expect(plan.toInsert.map((p) => p.item.id)).toEqual(['milk-2l', 'butter-250g']);
    expect(plan.toInsert[0].links.map((l) => l.retailer)).toEqual(['Woolworths']);
    expect(plan.skipped).toEqual([{ itemId: 'coles-milk-3l', reason: 'no_shop' }]);
  });

  it('skips all items as no_shop when retailers is an empty array', () => {
    const plan = planPackAdd({
      items: sampleItems,
      retailers: [],
      existingUrls: []
    });
    expect(plan.toInsert).toEqual([]);
    expect(plan.skipped).toEqual([
      { itemId: 'milk-2l', reason: 'no_shop' },
      { itemId: 'coles-milk-3l', reason: 'no_shop' },
      { itemId: 'butter-250g', reason: 'no_shop' }
    ]);
  });

  it('prefers perItemRetailers over retailers for matching items', () => {
    const plan = planPackAdd({
      items: sampleItems,
      retailers: ['Woolworths', 'Coles'],
      perItemRetailers: {
        'milk-2l': ['Coles'],
        'butter-250g': []
      },
      existingUrls: []
    });
    expect(plan.toInsert.map((p) => p.item.id)).toEqual(['milk-2l', 'coles-milk-3l']);
    expect(plan.toInsert[0].links.map((l) => l.retailer)).toEqual(['Coles']);
    expect(plan.toInsert[1].links.map((l) => l.retailer)).toEqual(['Coles']);
    expect(plan.skipped).toEqual([{ itemId: 'butter-250g', reason: 'no_shop' }]);
  });
});

describe('catalogue helpers', () => {
  it('loads packs and resolves known items while ignoring unknown ids', () => {
    const packs = getPacks();
    expect(packs.length).toBeGreaterThanOrEqual(10);
    const dairy = getPack('dairy');
    expect(dairy).toBeDefined();
    expect(dairy!.itemIds.length).toBeGreaterThanOrEqual(6);

    const firstId = dairy!.itemIds[0];
    const items = getItems([firstId, 'does-not-exist', firstId]);
    expect(items).toHaveLength(1);
    expect(items[0].id).toBe(firstId);
  });

  it('hides paused-only items in mixed packs and flags all-paused packs', () => {
    expect(isCatalogueItemPausedOnly(sampleItems[2])).toBe(true);
    expect(isCatalogueItemPausedOnly(sampleItems[0])).toBe(false);
    expect(activeCatalogueLinks(sampleItems[0]).map((l) => l.retailer)).toEqual(['Coles']);

    // All everyday packs now carry active non-paused links alongside paused supermarket links.
    for (const packId of ['household', 'paper', 'dairy', 'drinks', 'snacks', 'pantry', 'health', 'baby', 'pet']) {
      const display = getPackDisplayItems(packId);
      expect(display.allPaused).toBe(false);
      expect(display.activeCount).toBeGreaterThan(0);
      expect(display.items.length).toBe(display.activeCount);
    }

    // When all retailers in a pack are paused, allPaused is flagged so the UI can explain why.
    const allRetailersPaused = ['Woolworths', 'Big W', 'Coles', 'Kmart', 'Target', 'The Reject Shop'].map(
      (shop) => ({ shop, reason: 'Paused' })
    );
    const snacksAllPaused = getPackDisplayItems('snacks', allRetailersPaused);
    expect(snacksAllPaused.allPaused).toBe(true);
    expect(snacksAllPaused.activeCount).toBe(0);
    expect(snacksAllPaused.items.length).toBeGreaterThan(0);

    // When no shops are paused, every item is active.
    const snacksUnpaused = getPackDisplayItems('snacks', []);
    expect(snacksUnpaused.allPaused).toBe(false);
    expect(snacksUnpaused.activeCount).toBe(snacksUnpaused.items.length);
  });

  it('leaves out starter-pack items that have no shop links', () => {
    for (const packId of ['pet', 'garden', 'dewalt', 'diecast']) {
      const display = getPackDisplayItems(packId);
      expect(display.items.every((item) => item.links.length > 0)).toBe(true);
      expect(display.items.some((item) => item.links.length === 0)).toBe(false);
    }
    const pet = getPackDisplayItems('pet');
    expect(pet.items.some((item) => item.id === 'my-dog-shredded-kangaroo-12pk')).toBe(false);
    expect(pet.activeCount).toBe(pet.items.length);
  });
});
