import { describe, expect, it } from 'vitest';

import { getCatalogue } from '@/lib/catalogue';
import {
  extractCrossShopQuery,
  findCrossShopSuggestions,
  sameProductScore,
  type CrossShopOwnProduct
} from '@/lib/crossShopSuggestions';
import type { ShopHit } from '@/lib/productSearch';

const CATALOGUE_ITEMS = getCatalogue().items;

describe('extractCrossShopQuery', () => {
  it('prefers explicit product name and strips trailing shop suffix', () => {
    expect(
      extractCrossShopQuery('Bulla Creamy Classics Vanilla Ice Cream 2L | Coles', [
        { url: 'https://www.coles.com.au/product/bulla-creamy-classics-vanilla-ice-cream-2l-123456' }
      ])
    ).toBe('Bulla Creamy Classics Vanilla Ice Cream 2L');
  });

  it('derives a clean product query from a pasted Coles URL when name is empty', () => {
    expect(
      extractCrossShopQuery('', [
        { url: 'https://www.coles.com.au/product/hot-wheels-super-rig-1-each-2229716' }
      ])
    ).toBe('Hot Wheels Super Rig');
  });

  it('returns empty string when neither name nor descriptive URL slug exists', () => {
    expect(
      extractCrossShopQuery('', [{ url: 'https://www.coles.com.au/product/123456' }])
    ).toBe('');
  });
});

describe('sameProductScore', () => {
  it('matches same product across wording/size variations', () => {
    expect(
      sameProductScore(
        'Morning Fresh Summer Berries Dishwashing Liquid 900mL',
        'Morning Fresh Dishwashing Liquid 900mL'
      )
    ).toBeGreaterThanOrEqual(75);
    expect(
      sameProductScore('Coca-Cola Classic 1.25L', 'Coca Cola Classic Soft Drink 1250mL')
    ).toBeGreaterThanOrEqual(75);
    expect(
      sameProductScore('Hot Wheels Hauling Rig', 'Hot Wheels Super Rigs / Hauling Rig')
    ).toBeGreaterThanOrEqual(75);
    expect(
      sameProductScore('Finish Dishwashing Tablets', 'Finish Dishwasher Tablets')
    ).toBeGreaterThanOrEqual(75);
  });

  it('rejects size/pack mismatches and food-vs-accessory false positives', () => {
    expect(
      sameProductScore(
        'Morning Fresh Dishwashing Liquid 900mL',
        'Morning Fresh Dishwashing Liquid 400mL'
      )
    ).toBe(0);
    expect(
      sameProductScore('Hot Wheels 5-Pack Cars', 'Hot Wheels 10-Pack Cars')
    ).toBe(0);
    expect(
      sameProductScore('Bulla Creamy Classics Vanilla Ice Cream 2L', 'Multi Ice Cream Maker')
    ).toBe(0);
    expect(
      sameProductScore('Coles Vanilla Ice Cream 2L', 'Ice Cream Scoop')
    ).toBe(0);
  });
});

describe('findCrossShopSuggestions', () => {
  it('suggests active other shops from the catalogue when a Coles product is added, and marks Woolworths paused', () => {
    const result = findCrossShopSuggestions({
      mode: 'added',
      name: 'Morning Fresh Dishwashing Liquid 900mL',
      links: [
        {
          retailer: 'Coles',
          url: 'https://www.coles.com.au/product/morning-fresh-summer-berries-dishwashing-liquid-900ml-6318192'
        }
      ],
      catalogueItems: CATALOGUE_ITEMS
    });

    expect(result.hasDirectMatch).toBe(true);
    const rejectShop = result.suggestions.find((s) => s.shopKey === 'therejectshop');
    expect(rejectShop).toMatchObject({
      shop: 'The Reject Shop',
      kind: 'trackable',
      price: 5.5,
      source: 'catalogue'
    });

    const woolworths = result.suggestions.find((s) => s.shopKey === 'woolworths');
    expect(woolworths).toMatchObject({
      shop: 'Woolworths',
      kind: 'paused',
      price: null,
      source: 'catalogue'
    });
    expect(woolworths?.url).toContain('woolworths.com.au/shop/search/products');

    // Never suggests the shop the user already pasted/added
    expect(result.suggestions.some((s) => s.shopKey === 'coles')).toBe(false);
  });

  it('matches multi-shop catalogue item by pasted Coles URL alone (even before a name is typed) and keeps paused shops labelled', () => {
    const result = findCrossShopSuggestions({
      mode: 'paste',
      name: '',
      links: [
        {
          url: 'https://www.coles.com.au/product/hot-wheels-super-rig-1-each-2229716'
        }
      ],
      catalogueItems: CATALOGUE_ITEMS
    });

    expect(result.hasDirectMatch).toBe(true);
    expect(result.suggestions.length).toBeLessThanOrEqual(5);
    const trackableShops = result.suggestions
      .filter((s) => s.kind === 'trackable')
      .map((s) => s.shopKey);
    expect(trackableShops).toContain('kmart');
    expect(trackableShops).toContain('target');

    const paused = result.suggestions.filter((s) => s.kind === 'paused');
    expect(paused.length).toBeGreaterThanOrEqual(1);
    for (const item of paused) {
      expect(['woolworths', 'bigw']).toContain(item.shopKey);
      expect(item.price).toBeNull();
      expect(item.url).toMatch(/search/i);
    }
  });

  it('matches the user own tracked products and avoids duplicate-URL conflicts on paste', () => {
    const ownProducts: CrossShopOwnProduct[] = [
      {
        id: 'prod-existing-1',
        name: 'Connoisseur Classic Vanilla Ice Cream 1L',
        links: [
          {
            retailer: 'The Reject Shop',
            url: 'https://www.rejectshop.com.au/p/connoisseur-classic-vanilla-ice-cream-1l',
            price: 9
          }
        ]
      }
    ];

    const onPaste = findCrossShopSuggestions({
      mode: 'paste',
      name: 'Connoisseur Classic Vanilla Ice Cream 1L',
      links: [
        {
          retailer: 'Coles',
          url: 'https://www.coles.com.au/product/connoisseur-classic-vanilla-ice-cream-1l-999111'
        }
      ],
      ownProducts
    });

    expect(onPaste.hasDirectMatch).toBe(true);
    expect(onPaste.suggestions[0]).toMatchObject({
      shopKey: 'therejectshop',
      kind: 'existing',
      source: 'own',
      existingProductId: 'prod-existing-1'
    });

    const onAdded = findCrossShopSuggestions({
      mode: 'added',
      name: 'Connoisseur Classic Vanilla Ice Cream 1L',
      links: [
        {
          retailer: 'Coles',
          url: 'https://www.coles.com.au/product/connoisseur-classic-vanilla-ice-cream-1l-999111'
        }
      ],
      ownProducts,
      excludeProductId: 'prod-new-2'
    });

    expect(onAdded.suggestions[0]).toMatchObject({
      shopKey: 'therejectshop',
      kind: 'trackable',
      source: 'own',
      price: 9
    });
  });

  it('uses shared search cache hits for active supported shops and converts paused cache hits into paused search links', () => {
    const cachedHits: ShopHit[] = [
      {
        id: 'c-1',
        name: 'Finish Quantum Dishwasher Tablets 42 Pack',
        price: 24,
        imageUrl: null,
        shop: 'Chemist Warehouse',
        token: null,
        supported: true,
        url: 'https://www.chemistwarehouse.com.au/buy/99999/finish-quantum-dishwasher-tablets-42-pack',
        stale: false
      },
      {
        id: 'c-2',
        name: 'Finish Quantum Dishwasher Tablets 42 Pack',
        price: 22,
        imageUrl: null,
        shop: 'Woolworths',
        token: null,
        supported: true,
        url: 'https://www.woolworths.com.au/shop/productdetails/99999/finish-quantum-42-pack',
        stale: false
      },
      {
        id: 'c-3',
        name: 'Finish Quantum Dishwasher Tablets 42 Pack',
        price: 26,
        imageUrl: null,
        shop: 'Random Corner Store',
        token: null,
        supported: false,
        url: 'https://randomcorner.example.com/finish'
      }
    ];

    const result = findCrossShopSuggestions({
      mode: 'added',
      name: 'Finish Quantum Dishwasher Tablets 42 Pack',
      links: [
        {
          retailer: 'Coles',
          url: 'https://www.coles.com.au/product/finish-quantum-dishwasher-tablets-42-pack-111222'
        }
      ],
      cachedHits
    });

    expect(result.hasDirectMatch).toBe(true);
    expect(result.suggestions.find((s) => s.shopKey === 'chemistwarehouse')).toMatchObject({
      kind: 'trackable',
      price: 24,
      source: 'cache'
    });
    expect(result.suggestions.find((s) => s.shopKey === 'woolworths')).toMatchObject({
      kind: 'paused',
      price: null,
      source: 'cache'
    });
    // Unsupported shops are not suggested
    expect(result.suggestions.some((s) => s.shop.includes('Random'))).toBe(false);
  });

  it('uses free Kmart Constructor hits when they match the same product, and filters out Kmart noise', () => {
    const kmartHits: ShopHit[] = [
      {
        id: 'kmart:42538981',
        name: 'Dettol 15 Pack Anti-Bacterial Wipes',
        price: 3.5,
        imageUrl: null,
        shop: 'Kmart',
        token: null,
        supported: true,
        url: 'https://www.kmart.com.au/product/dettol-15-pack-anti-bacterial-wipes-42538981'
      },
      {
        id: 'kmart:99999999',
        name: 'Multi Ice Cream Maker',
        price: 29,
        imageUrl: null,
        shop: 'Kmart',
        token: null,
        supported: true,
        url: 'https://www.kmart.com.au/product/multi-ice-cream-maker-99999999'
      }
    ];

    const wipes = findCrossShopSuggestions({
      mode: 'paste',
      name: 'Dettol Anti-Bacterial Wipes 15 Pack',
      links: [
        {
          retailer: 'Coles',
          url: 'https://www.coles.com.au/product/dettol-anti-bacterial-wipes-15-pack-444555'
        }
      ],
      kmartHits
    });
    expect(wipes.suggestions.find((s) => s.shopKey === 'kmart')).toMatchObject({
      kind: 'trackable',
      price: 3.5,
      source: 'kmart'
    });

    // Coles ice cream must NEVER match "Multi Ice Cream Maker" from Kmart,
    // and on paste offers Woolworths only as a paused search link.
    const iceCream = findCrossShopSuggestions({
      mode: 'paste',
      name: '',
      links: [
        {
          url: 'https://www.coles.com.au/product/bulla-creamy-classics-vanilla-ice-cream-2l-123456'
        }
      ],
      kmartHits
    });
    expect(iceCream.suggestions.some((s) => s.shopKey === 'kmart')).toBe(false);
    expect(iceCream.suggestions).toEqual([
      expect.objectContaining({
        shopKey: 'woolworths',
        shop: 'Woolworths',
        kind: 'paused',
        price: null,
        source: 'search_link'
      })
    ]);
  });

  it('returns nothing when a product has no cross-shop match (added or pasted)', () => {
    const addedNoMatch = findCrossShopSuggestions({
      mode: 'added',
      name: 'Grandma Handmade Ceramic Vase',
      links: [{ retailer: 'Coles', url: 'https://www.coles.com.au/product/handmade-vase-999999' }],
      catalogueItems: CATALOGUE_ITEMS
    });
    expect(addedNoMatch.hasDirectMatch).toBe(false);
    expect(addedNoMatch.suggestions).toEqual([]);

    const pastedUnknownShop = findCrossShopSuggestions({
      mode: 'paste',
      name: '',
      links: [{ url: 'https://localbakery.example.com/products/sourdough-boule' }],
      catalogueItems: CATALOGUE_ITEMS
    });
    expect(pastedUnknownShop.hasDirectMatch).toBe(false);
    expect(pastedUnknownShop.suggestions).toEqual([]);

    const pastedUnrecognisedColes = findCrossShopSuggestions({
      mode: 'paste',
      name: '',
      links: [{ url: 'https://www.coles.com.au/product/zqxjkv-mystery-widget-999999' }],
      catalogueItems: CATALOGUE_ITEMS
    });
    expect(pastedUnrecognisedColes.hasDirectMatch).toBe(false);
    expect(pastedUnrecognisedColes.suggestions).toEqual([]);

    const opaqueUrl = findCrossShopSuggestions({
      mode: 'paste',
      name: '',
      links: [{ url: 'https://www.coles.com.au/product/123456' }],
      catalogueItems: CATALOGUE_ITEMS
    });
    expect(opaqueUrl.suggestions).toEqual([]);
  });

  it('rejects catalogue suggestions with mismatched metre length or scent in product URLs', () => {
    const clingWrap60m = findCrossShopSuggestions({
      mode: 'paste',
      name: '',
      links: [{ url: 'https://www.rejectshop.com.au/p/glad-cling-wrap-60m' }],
      catalogueItems: CATALOGUE_ITEMS
    });
    expect(clingWrap60m.suggestions.some((s) => s.shopKey === 'kmart')).toBe(false);
    expect(clingWrap60m.suggestions.find((s) => s.shopKey === 'woolworths')).toMatchObject({
      shop: 'Woolworths',
      kind: 'paused',
      price: null
    });

    const morningFreshLemon = findCrossShopSuggestions({
      mode: 'paste',
      name: '',
      links: [
        {
          url: 'https://www.kmart.com.au/product/morning-fresh-dishwashing-liquid-lemon-400ml-110043679/'
        }
      ],
      catalogueItems: CATALOGUE_ITEMS
    });
    expect(
      morningFreshLemon.suggestions.some(
        (s) => s.shopKey === 'therejectshop' && s.kind === 'trackable'
      )
    ).toBe(false);
    expect(morningFreshLemon.hasDirectMatch).toBe(false);
  });

  it('keeps matching same-variant catalogue suggestions and returns nothing for nonsense URLs', () => {
    const summerBerries = findCrossShopSuggestions({
      mode: 'paste',
      name: '',
      links: [
        {
          url: 'https://www.coles.com.au/product/morning-fresh-summer-berries-dishwashing-liquid-900ml-6318192'
        }
      ],
      catalogueItems: CATALOGUE_ITEMS
    });
    expect(summerBerries.suggestions.find((s) => s.shopKey === 'therejectshop')).toMatchObject({
      shop: 'The Reject Shop',
      kind: 'trackable',
      price: 5.5,
      url: 'https://www.rejectshop.com.au/p/morning-fresh-dishwashing-liquid-summer-berries-900ml'
    });
    expect(summerBerries.suggestions.find((s) => s.shopKey === 'woolworths')).toMatchObject({
      shop: 'Woolworths',
      kind: 'paused',
      price: null
    });

    const oralB = findCrossShopSuggestions({
      mode: 'paste',
      name: '',
      links: [
        {
          url: 'https://www.kmart.com.au/product/oral-b-3-pack-precision-clean-brush-heads-42535850/'
        }
      ],
      catalogueItems: CATALOGUE_ITEMS
    });
    expect(oralB.suggestions.find((s) => s.shopKey === 'target')).toMatchObject({
      shop: 'Target',
      kind: 'trackable',
      url: 'https://www.target.com.au/p/oral-b-precision-clean-brush-heads-3-pack/69227516'
    });

    const nonsense = findCrossShopSuggestions({
      mode: 'paste',
      name: '',
      links: [{ url: 'https://www.kmart.com.au/product/zzzxq-not-a-real-product-94821/' }],
      catalogueItems: CATALOGUE_ITEMS
    });
    expect(nonsense.hasDirectMatch).toBe(false);
    expect(nonsense.suggestions).toEqual([]);
  });
});
