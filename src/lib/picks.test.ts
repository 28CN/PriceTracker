import { describe, expect, it } from 'vitest';

import { getCatalogue, type CatalogueItem, type CataloguePack } from './catalogue';
import { isLinkPaused } from './pausedShops';
import {
  clampReason,
  extractBrand,
  MAX_REASON_LENGTH,
  relatedListingScore,
  rulePicks
} from './picks';

const catalogue = getCatalogue();

describe('extractBrand', () => {
  it('extracts single-word and multi-word brands while normalising spacing and apostrophes', () => {
    expect(extractBrand('Makita 18V LXT Brushless Drill Driver (Skin)')).toEqual({
      key: 'makita',
      label: 'Makita'
    });
    expect(extractBrand('Hot Wheels Basic Car (Assorted)')).toEqual({
      key: 'hotwheels',
      label: 'Hot Wheels'
    });
    expect(extractBrand('HotWheels Nissan Skyline')).toEqual({
      key: 'hotwheels',
      label: 'Hot Wheels'
    });
    expect(extractBrand("Arnott's Tim Tam Original")).toEqual({
      key: 'arnotts',
      label: "Arnott's"
    });
    expect(extractBrand('Arnotts Shapes BBQ')).toEqual({
      key: 'arnotts',
      label: "Arnott's"
    });
  });

  it('skips shop house brands and generic leading words', () => {
    expect(extractBrand('Woolworths Full Cream Milk 3L')).toBeNull();
    expect(extractBrand('Coles Original Chips 170g')).toBeNull();
  });
});

describe('clampReason', () => {
  it('keeps short reasons untouched and trims long reasons within 40 characters', () => {
    expect(clampReason('You track Makita')).toBe('You track Makita');
    const long = clampReason('More from Super Extra Long Australian Catalogue Pack Name');
    expect(long.length).toBeLessThanOrEqual(MAX_REASON_LENGTH);
  });
});

describe('relatedListingScore', () => {
  it('matches similar product names across stores even when wording or spelling differs slightly', () => {
    expect(relatedListingScore('Hot Wheels 5-Pack Cars', 'Hot Wheels 5-Pack')).toBeGreaterThan(0);
    expect(
      relatedListingScore('Hot Wheels Basic Car', 'Hot Wheels Basic Car (Assorted)')
    ).toBeGreaterThan(0);
    expect(
      relatedListingScore(
        'Moccona Classic Medium Roast Coffee 400g',
        'Moccona Medium Roast 400g'
      )
    ).toBeGreaterThan(0);
    expect(
      relatedListingScore('Chobani Greek Yoghrt 907g', 'Chobani Greek Yoghurt 907g')
    ).toBeGreaterThan(0);
  });

  it('does not falsely match different pack sizes, different brands, or unrelated products of the same brand', () => {
    expect(relatedListingScore('Hot Wheels 5-Pack Cars', 'Hot Wheels 20-Car Gift Pack')).toBe(0);
    expect(
      relatedListingScore('Hot Wheels Track Builder Pack', 'Hot Wheels Basic Car (Assorted)')
    ).toBe(0);
    expect(
      relatedListingScore(
        'Makita 18V LXT Brushless Drill Driver (Skin)',
        'Makita 18V 5.0Ah Battery'
      )
    ).toBe(0);
    expect(relatedListingScore('DeWalt 18V Drill', 'Makita 18V Drill')).toBe(0);
  });
});

describe('rulePicks', () => {
  it('skips items already tracked after cleanHttpUrl normalisation', () => {
    const dairyItem = catalogue.items.find((i) => i.id === 'dairy-farmers-full-cream-2l')!;
    const trackedUrl = `${dairyItem.links[0].url}/?utm_source=promo&fbclid=123#top`;

    const picks = rulePicks({
      products: [{ name: 'My Milk', urls: [trackedUrl] }],
      items: catalogue.items,
      limit: 8,
      pausedShops: []
    });

    expect(picks.map((p) => p.itemId)).not.toContain('dairy-farmers-full-cream-2l');
    expect(picks.length).toBe(8);
    expect(picks[0].reason).toBe('More from Milk & dairy');
  });

  it('scores shared brand words higher than pack-only matches', () => {
    const drill = catalogue.items.find((i) => i.id === 'makita-18v-brushless-drill-skin')!;
    const milk = catalogue.items.find((i) => i.id === 'dairy-farmers-full-cream-2l')!;

    const picks = rulePicks({
      products: [
        { name: milk.name, urls: [milk.links[0].url] },
        { name: drill.name, urls: [drill.links[0].url] }
      ],
      items: catalogue.items,
      limit: 12,
      pausedShops: []
    });

    const firstMakitaIdx = picks.findIndex((p) => p.itemId.startsWith('makita-'));
    const firstDairyIdx = picks.findIndex((p) => p.reason === 'More from Milk & dairy');
    expect(firstMakitaIdx).toBe(0);
    expect(picks[0].reason).toBe('You track Makita');
    expect(firstDairyIdx).toBeGreaterThan(firstMakitaIdx);
  });

  it('matches multi-word brands and apostrophe brands by name similarity without a catalogue URL', () => {
    const hwPicks = rulePicks({
      products: [{ name: 'HotWheels Track Builder Pack', urls: [] }],
      items: catalogue.items,
      limit: 8,
      pausedShops: []
    });
    expect(hwPicks[0].reason).toBe('You track Hot Wheels');
    expect(hwPicks.some((p) => p.itemId === 'hot-wheels-basic-car')).toBe(true);
    expect(hwPicks.some((p) => p.reason === 'More from Hot Wheels & Matchbox')).toBe(true);

    const arnottPicks = rulePicks({
      products: [{ name: 'Arnotts Monte Carlo 250g', urls: [] }],
      items: catalogue.items,
      limit: 8,
      pausedShops: []
    });
    expect(arnottPicks[0].reason).toBe("You track Arnott's");
    expect(arnottPicks.some((p) => p.itemId === 'arnotts-tim-tam-original')).toBe(true);
    expect(arnottPicks.some((p) => p.reason === 'More from Snacks')).toBe(true);
  });

  it('matches packs by name similarity using searchMatch helpers', () => {
    const picks = rulePicks({
      products: [{ name: 'Greek Yoghurt 1kg', urls: ['https://example.com/custom-yoghurt'] }],
      items: catalogue.items,
      limit: 8,
      pausedShops: []
    });
    expect(picks[0].reason).toBe('More from Milk & dairy');
    expect(picks.some((p) => p.itemId === 'chobani-greek-yoghurt-907g')).toBe(true);
  });

  it('surfaces similar listings from OTHER shops with relatedProductId and skips when already tracked', () => {
    const picks = rulePicks({
      products: [
        {
          id: 'prod-hw-5',
          name: 'Hot Wheels 5-Pack Cars',
          urls: ['https://www.kmart.com.au/product/hot-wheels-5-pack-cars-custom']
        }
      ],
      items: catalogue.items,
      limit: 12
    });

    const related = picks.find((p) => p.itemId === 'hot-wheels-5-pack');
    expect(related).toBeDefined();
    expect(related?.reason).toBe('Similar to Hot Wheels 5-Pack Cars');
    expect(related?.relatedProductId).toBe('prod-hw-5');
    expect(picks[0].itemId).toBe('hot-wheels-5-pack');
  });

  it('excludes paused-shop-only items by default and still returns a rich batch of active items', () => {
    const picks = rulePicks({
      products: [],
      items: catalogue.items,
      limit: 28
    });
    expect(picks).toHaveLength(28);
    const itemById = new Map(catalogue.items.map((i) => [i.id, i]));
    for (const pick of picks) {
      const item = itemById.get(pick.itemId)!;
      expect(item.links.some((link) => !isLinkPaused(link))).toBe(true);
    }
  });

  it('excludes dismissed items', () => {
    const first = rulePicks({
      products: [],
      items: catalogue.items,
      limit: 12
    });
    const dismissedId = first[0].itemId;
    const after = rulePicks({
      products: [],
      items: catalogue.items,
      limit: 12,
      dismissedItemIds: [dismissedId]
    });
    expect(after.map((p) => p.itemId)).not.toContain(dismissedId);
    expect(after).toHaveLength(12);
  });

  it('recommends balanced popular staples for an empty list when no shops are paused', () => {
    const emptyPicks = rulePicks({
      products: [],
      items: catalogue.items,
      limit: 8,
      pausedShops: []
    });
    expect(emptyPicks).toHaveLength(8);
    for (const pick of emptyPicks) {
      expect(pick.reason).toBe('Popular staple');
      expect(pick.reason.length).toBeLessThanOrEqual(MAX_REASON_LENGTH);
    }
    const itemById = new Map(catalogue.items.map((i) => [i.id, i]));
    const firstFourPacks = emptyPicks.slice(0, 4).map((p) => itemById.get(p.itemId)!.packIds[0]);
    expect(firstFourPacks).toEqual(['dairy', 'paper', 'pantry', 'household']);
  });

  it('is completely deterministic and keeps every reason within 40 characters', () => {
    const input = {
      products: [
        { name: 'Bega Tasty Cheese Block 500g', urls: [] },
        { name: 'LEGO Technic Crane', urls: [] }
      ],
      items: catalogue.items,
      limit: 20
    };
    const first = rulePicks(input);
    const second = rulePicks(input);
    expect(first).toEqual(second);
    expect(first).toHaveLength(20);
    for (const pick of first) {
      expect(pick.reason.length).toBeGreaterThan(0);
      expect(pick.reason.length).toBeLessThanOrEqual(MAX_REASON_LENGTH);
    }
  });

  it('returns empty array when every item is already tracked', () => {
    const tinyItems: CatalogueItem[] = [
      {
        id: 'only-item',
        name: 'Makita 18V Battery',
        packIds: ['makita'],
        image: null,
        links: [
          {
            retailer: 'Bunnings',
            url: 'https://www.bunnings.com.au/makita-bat',
            price: 99,
            size: null
          }
        ]
      }
    ];
    const tinyPacks: CataloguePack[] = [
      {
        id: 'makita',
        name: 'Makita tools',
        icon: 'Wrench',
        category: 'Tools',
        itemIds: ['only-item']
      }
    ];
    const picks = rulePicks({
      products: [{ name: 'Battery', urls: ['https://www.bunnings.com.au/makita-bat/'] }],
      items: tinyItems,
      packs: tinyPacks,
      limit: 8
    });
    expect(picks).toEqual([]);
  });
});

const NON_GROCERY_PACKS = new Set(['garden', 'makita', 'dewalt', 'car', 'diecast', 'toys']);

describe('domain affinity personas against real catalogue', () => {
  it('vegetarian grocery shopper receives everyday grocery picks only, zero DIY or toy picks', () => {
    const current = getCatalogue();
    const itemById = new Map(current.items.map((item) => [item.id, item]));
    const picks = rulePicks({
      products: [
        {
          id: 'v1',
          name: 'Organic Firm Tofu 450g',
          categoryName: 'Groceries',
          urls: ['https://www.woolworths.com.au/shop/productdetails/999001/organic-firm-tofu']
        },
        {
          id: 'v2',
          name: 'Almond Breeze Barista Milk 1L',
          categoryName: 'Groceries',
          urls: ['https://www.coles.com.au/product/almond-breeze-1l-999002']
        }
      ],
      items: current.items,
      packs: current.packs,
      limit: 28
    });

    expect(picks.length).toBeGreaterThanOrEqual(20);
    for (const pick of picks) {
      const item = itemById.get(pick.itemId);
      expect(item).toBeDefined();
      expect(item!.packIds.some((id) => NON_GROCERY_PACKS.has(id))).toBe(false);
    }
  });

  it('snack and drinks shopper stays within everyday grocery/snacks/drinks picks', () => {
    const current = getCatalogue();
    const itemById = new Map(current.items.map((item) => [item.id, item]));
    const picks = rulePicks({
      products: [
        {
          id: 's1',
          name: 'Smiths Salt & Vinegar Crinkle Chips 170g',
          categoryName: 'Snacks',
          urls: ['https://www.coles.com.au/product/smiths-salt-vinegar-999003']
        },
        {
          id: 's2',
          name: 'Pepsi Max Soft Drink 2L',
          categoryName: 'Drinks',
          urls: ['https://www.rejectshop.com.au/p/pepsi-max-soft-drink-2l']
        }
      ],
      items: current.items,
      packs: current.packs,
      limit: 28
    });

    expect(picks.length).toBeGreaterThanOrEqual(20);
    expect(
      picks.slice(0, 12).some((pick) => {
        const item = itemById.get(pick.itemId);
        return item?.packIds.includes('snacks') || item?.packIds.includes('drinks');
      })
    ).toBe(true);
    for (const pick of picks) {
      const item = itemById.get(pick.itemId);
      expect(item!.packIds.some((id) => NON_GROCERY_PACKS.has(id))).toBe(false);
    }
  });

  it('baby parent shopper gets Baby care picks at the top with zero DIY or toy picks', () => {
    const current = getCatalogue();
    const itemById = new Map(current.items.map((item) => [item.id, item]));
    const picks = rulePicks({
      products: [
        {
          id: 'b1',
          name: 'Huggies Size 2 Infant Nappies',
          categoryName: 'Baby',
          urls: ['https://www.kmart.com.au/product/custom-baby-nappies-123']
        }
      ],
      items: current.items,
      packs: current.packs,
      limit: 28
    });

    expect(picks.length).toBeGreaterThanOrEqual(20);
    expect(itemById.get(picks[0].itemId)?.packIds).toContain('baby');
    for (const pick of picks) {
      const item = itemById.get(pick.itemId);
      expect(item!.packIds.some((id) => NON_GROCERY_PACKS.has(id))).toBe(false);
    }
  });

  it('pet owner gets Pet care picks at the top with zero DIY or toy picks', () => {
    const current = getCatalogue();
    const itemById = new Map(current.items.map((item) => [item.id, item]));
    const picks = rulePicks({
      products: [
        {
          id: 'p1',
          name: 'Whiskas Beef & Lamb Pouches',
          categoryName: 'Pets',
          urls: ['https://www.rejectshop.com.au/p/whiskas-custom-pet-456']
        }
      ],
      items: current.items,
      packs: current.packs,
      limit: 28
    });

    expect(picks.length).toBeGreaterThanOrEqual(20);
    expect(itemById.get(picks[0].itemId)?.packIds).toContain('pet');
    for (const pick of picks) {
      const item = itemById.get(pick.itemId);
      expect(item!.packIds.some((id) => NON_GROCERY_PACKS.has(id))).toBe(false);
    }
  });
});
