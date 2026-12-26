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

    const pineOCleen = findCrossShopSuggestions({
      mode: 'paste',
      name: '',
      links: [
        {
          url: 'https://www.kmart.com.au/product/pine-o-cleen-disinfectant-1.25l-lavender-110041772/'
        }
      ],
      catalogueItems: CATALOGUE_ITEMS
    });
    expect(pineOCleen.suggestions.find((s) => s.shopKey === 'therejectshop')).toMatchObject({
      shop: 'The Reject Shop',
      kind: 'trackable',
      url: 'https://www.rejectshop.com.au/p/pine-o-cleen-disinfectant-lavender-1-25l'
    });

    const cadbury = findCrossShopSuggestions({
      mode: 'paste',
      name: '',
      links: [
        {
          url: 'https://www.kmart.com.au/product/cadbury-dairy-milk-12-pack-chocolate-santa-share-pack-144g-42675204/'
        }
      ],
      catalogueItems: CATALOGUE_ITEMS
    });
    expect(cadbury.suggestions.find((s) => s.shopKey === 'therejectshop')).toMatchObject({
      shop: 'The Reject Shop',
      kind: 'trackable',
      url: 'https://www.rejectshop.com.au/p/cadbury-dairy-milk-sharepack-12pk-144g'
    });

    const timTam = findCrossShopSuggestions({
      mode: 'paste',
      name: '',
      links: [
        {
          url: 'https://www.kmart.com.au/product/arnotts-tim-tam-family-pack-365g-110027779/'
        }
      ],
      catalogueItems: CATALOGUE_ITEMS
    });
    expect(timTam.suggestions.find((s) => s.shopKey === 'therejectshop')).toMatchObject({
      shop: 'The Reject Shop',
      kind: 'trackable',
      url: 'https://www.rejectshop.com.au/p/tim-tam-original-family-pack-365g'
    });
  });

  it('rejects pack-count, weight, volume, roll, and brand mismatches across shops', () => {
    // 1. Finish Dishwasher Tablets: 61-pack Kmart & 108pc Woolworths must not suggest Target 1-pack or Reject Shop 31pk
    const finishKmart = findCrossShopSuggestions({
      mode: 'paste',
      name: '',
      links: [
        {
          url: 'https://www.kmart.com.au/product/61-pack-finish-powerball-power-all-in-1-dishwasher-tablets-lemon-sparkle-43794539/'
        }
      ],
      catalogueItems: CATALOGUE_ITEMS
    });
    expect(
      finishKmart.suggestions.some((s) => s.kind === 'trackable' && (s.shopKey === 'target' || s.shopKey === 'therejectshop'))
    ).toBe(false);

    const finishWoolies = findCrossShopSuggestions({
      mode: 'paste',
      name: '',
      links: [
        {
          url: 'https://www.woolworths.com.au/shop/productdetails/1121246961/108pc-finish-powerball-quantum-dishwasher-capsules-tablets-sparkling-clean'
        }
      ],
      catalogueItems: CATALOGUE_ITEMS
    });
    expect(
      finishWoolies.suggestions.some((s) => s.kind === 'trackable')
    ).toBe(false);

    // 2. Glade Air Freshener Spray: Kmart 400g vs Reject Shop 200g
    const gladeKmart = findCrossShopSuggestions({
      mode: 'paste',
      name: '',
      links: [
        {
          url: 'https://www.kmart.com.au/product/glade-air-freshener-spray-clean-linen-400g-110036520/'
        }
      ],
      catalogueItems: CATALOGUE_ITEMS
    });
    expect(gladeKmart.suggestions.some((s) => s.shopKey === 'therejectshop' && s.kind === 'trackable')).toBe(false);

    const gladeReject = findCrossShopSuggestions({
      mode: 'paste',
      name: '',
      links: [
        {
          url: 'https://www.rejectshop.com.au/p/glade-air-freshener-spray-clean-linen-200g'
        }
      ],
      catalogueItems: CATALOGUE_ITEMS
    });
    expect(gladeReject.suggestions.some((s) => s.shopKey === 'kmart' && s.kind === 'trackable')).toBe(false);

    // 3. Nulon Long Life Coolant: Supercheap 1 litre vs Autobarn 5L
    const nulonSupercheap = findCrossShopSuggestions({
      mode: 'paste',
      name: '',
      links: [
        {
          url: 'https://www.supercheapauto.com.au/p/nulon-nulon-pink-premium-long-life-coolant-premix-1-litre/678274.html'
        }
      ],
      catalogueItems: CATALOGUE_ITEMS
    });
    expect(nulonSupercheap.suggestions.some((s) => s.shopKey === 'autobarn' && s.kind === 'trackable')).toBe(false);

    const nulonAutobarn = findCrossShopSuggestions({
      mode: 'paste',
      name: '',
      links: [
        {
          url: 'https://autobarn.com.au/ab/Autobarn-Category/Shop-our-Full-Range-by-Brand-at-Autobarn/Nulon/Nulon-Green-Premium-Long-Life-Premix-Coolant-5L/p/OA01367'
        }
      ],
      catalogueItems: CATALOGUE_ITEMS
    });
    expect(nulonAutobarn.suggestions.some((s) => s.shopKey === 'supercheapauto' && s.kind === 'trackable')).toBe(false);

    // 4. Meguiar's Car Wash: Supercheap 1.4 litre vs Autobarn 1-9L
    const meguiarsSupercheap = findCrossShopSuggestions({
      mode: 'paste',
      name: '',
      links: [
        {
          url: 'https://www.supercheapauto.com.au/p/meguiars-meguiars-gold-class-car-wash-1.4-litre/721981.html'
        }
      ],
      catalogueItems: CATALOGUE_ITEMS
    });
    expect(meguiarsSupercheap.suggestions.some((s) => s.shopKey === 'autobarn' && s.kind === 'trackable')).toBe(false);

    const meguiarsAutobarn = findCrossShopSuggestions({
      mode: 'paste',
      name: '',
      links: [
        {
          url: 'https://autobarn.com.au/ab/Autobarn-Category/Shop-our-Full-Range-by-Brand-at-Autobarn/Meguiars/Meguiar%27s-Car-Wash-Gold-Class-1-9L/p/CC02752'
        }
      ],
      catalogueItems: CATALOGUE_ITEMS
    });
    expect(meguiarsAutobarn.suggestions.some((s) => s.shopKey === 'supercheapauto' && s.kind === 'trackable')).toBe(false);

    // 5. Energizer: Woolworths catalogue size "4 pack" vs Kmart 38-pack
    const energizerWoolies = findCrossShopSuggestions({
      mode: 'paste',
      name: '',
      links: [
        {
          url: 'https://www.woolworths.com.au/shop/productdetails/11464/energizer-max-aa-alkaline-batteries'
        }
      ],
      catalogueItems: CATALOGUE_ITEMS
    });
    expect(energizerWoolies.suggestions.some((s) => s.shopKey === 'kmart' && s.kind === 'trackable')).toBe(false);

    // 6. Moccona: Woolworths catalogue size 200g vs Kmart 1kg tin
    const mocconaWoolies = findCrossShopSuggestions({
      mode: 'paste',
      name: '',
      links: [
        {
          url: 'https://www.woolworths.com.au/shop/productdetails/35681/moccona-freeze-dried-instant-coffee-classic-medium-roast'
        }
      ],
      catalogueItems: CATALOGUE_ITEMS
    });
    expect(mocconaWoolies.suggestions.some((s) => s.shopKey === 'kmart' && s.kind === 'trackable')).toBe(false);

    // 7. Nestle MILO 460g vs Reject Shop Milo biscuits 408g 12pk
    const miloKmart = findCrossShopSuggestions({
      mode: 'paste',
      name: '',
      links: [
        {
          url: 'https://www.kmart.com.au/product/nestle-milo-460g-110026612/'
        }
      ],
      catalogueItems: CATALOGUE_ITEMS
    });
    expect(miloKmart.suggestions.some((s) => s.shopKey === 'therejectshop' && s.kind === 'trackable')).toBe(false);

    // 8. Oral-B Woolworths 2-pack vs Kmart/Target 3-pack
    const oralBWoolies = findCrossShopSuggestions({
      mode: 'paste',
      name: '',
      links: [
        {
          url: 'https://www.woolworths.com.au/shop/productdetails/1120704261/oral-b-precision-clean-replacement-brush-heads-2-pack'
        }
      ],
      catalogueItems: CATALOGUE_ITEMS
    });
    expect(
      oralBWoolies.suggestions.some((s) => s.kind === 'trackable' && (s.shopKey === 'kmart' || s.shopKey === 'target'))
    ).toBe(false);

    // 9. Sorbent 16 rolls vs Reject Shop 24pk
    const sorbentWoolies = findCrossShopSuggestions({
      mode: 'paste',
      name: '',
      links: [
        {
          url: 'https://www.woolworths.com.au/shop/productdetails/1123639329/sorbent-white-soft-strong-toilet-tissue-16-rolls'
        }
      ],
      catalogueItems: CATALOGUE_ITEMS
    });
    expect(sorbentWoolies.suggestions.some((s) => s.shopKey === 'therejectshop' && s.kind === 'trackable')).toBe(false);

    // 10. Kleenex Woolworths 8-pack vs Kmart 6-pack
    const kleenexWoolies = findCrossShopSuggestions({
      mode: 'paste',
      name: '',
      links: [
        {
          url: 'https://www.woolworths.com.au/shop/productdetails/1126119595/kleenex-everyday-facial-tissues-200-sheets-8-pack'
        }
      ],
      catalogueItems: CATALOGUE_ITEMS
    });
    expect(kleenexWoolies.suggestions.some((s) => s.shopKey === 'kmart' && s.kind === 'trackable')).toBe(false);

    // 11. Dettol Reject Shop hand wash vs Kmart Palmolive 3 pack hand wash (and reverse)
    const dettolReject = findCrossShopSuggestions({
      mode: 'paste',
      name: '',
      links: [
        {
          url: 'https://www.rejectshop.com.au/p/dettol-raspberry-hand-wash-250ml'
        }
      ],
      catalogueItems: CATALOGUE_ITEMS
    });
    expect(dettolReject.suggestions.some((s) => s.shopKey === 'kmart' && s.kind === 'trackable')).toBe(false);

    const palmoliveKmart = findCrossShopSuggestions({
      mode: 'paste',
      name: '',
      links: [
        {
          url: 'https://www.kmart.com.au/product/palmolive-3-pack-liquid-hand-wash-250ml-40643397/'
        }
      ],
      catalogueItems: CATALOGUE_ITEMS
    });
    expect(palmoliveKmart.suggestions.some((s) => s.shopKey === 'therejectshop' && s.kind === 'trackable')).toBe(false);

    // 12. Hot Wheels 5-pack must not suggest single basic cars (Kmart / Reject Shop), while keeping Toyworld 5-pack
    const hotWheels5Pack = findCrossShopSuggestions({
      mode: 'paste',
      name: '',
      links: [
        {
          url: 'https://www.target.com.au/p/hot-wheels-5-pack-cars-assorted/10439623'
        }
      ],
      catalogueItems: CATALOGUE_ITEMS
    });
    expect(hotWheels5Pack.suggestions.some((s) => s.shopKey === 'kmart' && s.kind === 'trackable')).toBe(false);
    expect(hotWheels5Pack.suggestions.some((s) => s.shopKey === 'therejectshop' && s.kind === 'trackable')).toBe(false);
    expect(hotWheels5Pack.suggestions.find((s) => s.shopKey === 'toyworld')).toMatchObject({
      shop: 'Toyworld',
      kind: 'trackable',
      url: 'https://www.toyworld.com.au/products/hot-wheels-1-64-die-cast-ferrari-5-pack'
    });

    // Pasting a Hot Wheels basic car itself still suggests basic car peers
    const hotWheelsBasic = findCrossShopSuggestions({
      mode: 'paste',
      name: '',
      links: [
        {
          url: 'https://www.target.com.au/p/hot-wheels-basic-car-assorted/10439616'
        }
      ],
      catalogueItems: CATALOGUE_ITEMS
    });
    expect(hotWheelsBasic.suggestions.find((s) => s.shopKey === 'kmart')).toMatchObject({
      shop: 'Kmart',
      kind: 'trackable',
      url: 'https://www.kmart.com.au/product/hot-wheels-basic-car-assorted-5621682'
    });
    expect(hotWheelsBasic.suggestions.find((s) => s.shopKey === 'therejectshop')).toMatchObject({
      shop: 'The Reject Shop',
      kind: 'trackable',
      url: 'https://www.rejectshop.com.au/p/hot-wheels-car-assorted'
    });

    // 13. Smiths Thinly Cut 175g sour cream and onion vs original
    const smithsSourCream = findCrossShopSuggestions({
      mode: 'paste',
      name: '',
      links: [
        {
          url: "https://www.kmart.com.au/product/smith's-thinly-cut-sour-cream-and-onion-potato-chips-175g-42526254/"
        }
      ],
      catalogueItems: CATALOGUE_ITEMS
    });
    expect(smithsSourCream.suggestions.some((s) => s.shopKey === 'therejectshop' && s.kind === 'trackable')).toBe(false);

    const smithsOriginal = findCrossShopSuggestions({
      mode: 'paste',
      name: '',
      links: [
        {
          url: 'https://www.rejectshop.com.au/p/smiths-thinly-cut-original-175g'
        }
      ],
      catalogueItems: CATALOGUE_ITEMS
    });
    expect(smithsOriginal.suggestions.some((s) => s.shopKey === 'kmart' && s.kind === 'trackable')).toBe(false);

    // 14. Pantene Smooth & Sleek vs Long & Strong (and reverse)
    const panteneSmoothKmart = findCrossShopSuggestions({
      mode: 'paste',
      name: '',
      links: [
        {
          url: 'https://www.kmart.com.au/product/pantene-pro-v-smooth-and-sleek-shampoo-375ml-provitamin-b5-43618729/'
        }
      ],
      catalogueItems: CATALOGUE_ITEMS
    });
    expect(panteneSmoothKmart.suggestions.some((s) => s.shopKey === 'therejectshop' && s.kind === 'trackable')).toBe(false);
    expect(panteneSmoothKmart.suggestions.some((s) => s.kind === 'paused' || s.kind === 'search')).toBe(true);

    const panteneLongReject = findCrossShopSuggestions({
      mode: 'paste',
      name: '',
      links: [
        {
          url: 'https://www.rejectshop.com.au/p/pantene-pro-v-long-and-strong-shampoo-375ml'
        }
      ],
      catalogueItems: CATALOGUE_ITEMS
    });
    expect(panteneLongReject.suggestions.some((s) => s.shopKey === 'kmart' && s.kind === 'trackable')).toBe(false);

    // 15. Rexona Original vs Cotton (and reverse)
    const rexonaOriginalKmart = findCrossShopSuggestions({
      mode: 'paste',
      name: '',
      links: [
        {
          url: 'https://www.kmart.com.au/product/rexona-motionsense-original-antiperspirant-250ml-17462136/'
        }
      ],
      catalogueItems: CATALOGUE_ITEMS
    });
    expect(rexonaOriginalKmart.suggestions.some((s) => s.shopKey === 'therejectshop' && s.kind === 'trackable')).toBe(false);

    const rexonaCottonReject = findCrossShopSuggestions({
      mode: 'paste',
      name: '',
      links: [
        {
          url: 'https://www.rejectshop.com.au/p/rexona-women-antiperspirant-deodorant-cotton-250ml'
        }
      ],
      catalogueItems: CATALOGUE_ITEMS
    });
    expect(rexonaCottonReject.suggestions.some((s) => s.shopKey === 'kmart' && s.kind === 'trackable')).toBe(false);
  });

  it('keeps matching same-variant and generic Pantene, same-variant Rexona, and Tim Tam Original', () => {
    const panteneSameVariant = findCrossShopSuggestions({
      mode: 'paste',
      name: '',
      links: [
        {
          url: 'https://www.kmart.com.au/product/pantene-pro-v-smooth-and-sleek-shampoo-375ml-provitamin-b5-43618729/'
        }
      ],
      catalogueItems: [],
      cachedHits: [
        {
          id: 'pantene-1',
          shop: 'Target',
          name: 'Pantene Pro-V Smooth & Sleek Shampoo 375mL',
          price: 6,
          imageUrl: null,
          token: null,
          supported: true,
          url: 'https://www.target.com.au/p/pantene-pro-v-smooth-and-sleek-shampoo-375ml/12345',
          stale: false
        }
      ]
    });
    expect(panteneSameVariant.suggestions.find((s) => s.shopKey === 'target')).toMatchObject({
      shop: 'Target',
      kind: 'trackable',
      url: 'https://www.target.com.au/p/pantene-pro-v-smooth-and-sleek-shampoo-375ml/12345'
    });

    const panteneGeneric = findCrossShopSuggestions({
      mode: 'paste',
      name: '',
      links: [
        {
          url: 'https://www.kmart.com.au/product/pantene-pro-v-smooth-and-sleek-shampoo-375ml-provitamin-b5-43618729/'
        }
      ],
      catalogueItems: [],
      cachedHits: [
        {
          id: 'pantene-2',
          shop: 'Target',
          name: 'Pantene Pro-V Shampoo 375mL',
          price: 6,
          imageUrl: null,
          token: null,
          supported: true,
          url: 'https://www.target.com.au/p/pantene-pro-v-shampoo-375ml/99999',
          stale: false
        }
      ]
    });
    expect(panteneGeneric.suggestions.find((s) => s.shopKey === 'target')).toMatchObject({
      shop: 'Target',
      kind: 'trackable',
      url: 'https://www.target.com.au/p/pantene-pro-v-shampoo-375ml/99999'
    });

    const rexonaSameVariant = findCrossShopSuggestions({
      mode: 'paste',
      name: '',
      links: [
        {
          url: 'https://www.kmart.com.au/product/rexona-motionsense-original-antiperspirant-250ml-17462136/'
        }
      ],
      catalogueItems: [],
      cachedHits: [
        {
          id: 'rexona-1',
          shop: 'Target',
          name: 'Rexona Motionsense Original Antiperspirant 250mL',
          price: 5,
          imageUrl: null,
          token: null,
          supported: true,
          url: 'https://www.target.com.au/p/rexona-original-antiperspirant-250ml/55555',
          stale: false
        }
      ]
    });
    expect(rexonaSameVariant.suggestions.find((s) => s.shopKey === 'target')).toMatchObject({
      shop: 'Target',
      kind: 'trackable',
      url: 'https://www.target.com.au/p/rexona-original-antiperspirant-250ml/55555'
    });

    const timTamOriginal = findCrossShopSuggestions({
      mode: 'paste',
      name: "Arnott's Tim Tam Original Family Pack 365g",
      links: [
        {
          url: 'https://www.kmart.com.au/product/arnotts-tim-tam-family-pack-365g-110027779/'
        }
      ],
      catalogueItems: CATALOGUE_ITEMS
    });
    expect(timTamOriginal.suggestions.find((s) => s.shopKey === 'therejectshop')).toMatchObject({
      shop: 'The Reject Shop',
      kind: 'trackable',
      url: 'https://www.rejectshop.com.au/p/tim-tam-original-family-pack-365g'
    });
  });

  it('prefers the pasted Rexona URL variant over the catalogue group name from the route', () => {
    const rexonaCottonWithGroupName = findCrossShopSuggestions({
      mode: 'paste',
      name: 'Rexona Original Antiperspirant 250mL',
      links: [
        {
          url: 'https://www.rejectshop.com.au/p/rexona-women-antiperspirant-deodorant-cotton-250ml'
        }
      ],
      catalogueItems: CATALOGUE_ITEMS
    });
    expect(
      rexonaCottonWithGroupName.suggestions.some((s) => s.shopKey === 'kmart' && s.kind === 'trackable')
    ).toBe(false);

    const rexonaCottonSameVariant = findCrossShopSuggestions({
      mode: 'paste',
      name: '',
      links: [
        {
          url: 'https://www.rejectshop.com.au/p/rexona-women-antiperspirant-deodorant-cotton-250ml'
        }
      ],
      catalogueItems: [],
      cachedHits: [
        {
          id: 'rexona-cotton-1',
          shop: 'Target',
          name: 'Rexona Women Cotton Antiperspirant 250mL',
          price: 5,
          imageUrl: null,
          token: null,
          supported: true,
          url: 'https://www.target.com.au/p/rexona-women-cotton-antiperspirant-250ml/66666',
          stale: false
        }
      ]
    });
    expect(rexonaCottonSameVariant.suggestions.find((s) => s.shopKey === 'target')).toMatchObject({
      shop: 'Target',
      kind: 'trackable',
      url: 'https://www.target.com.au/p/rexona-women-cotton-antiperspirant-250ml/66666'
    });

    const panteneReverseWithGroupName = findCrossShopSuggestions({
      mode: 'paste',
      name: 'Pantene Pro-V Shampoo 375mL',
      links: [
        {
          url: 'https://www.rejectshop.com.au/p/pantene-pro-v-long-and-strong-shampoo-375ml'
        }
      ],
      catalogueItems: CATALOGUE_ITEMS
    });
    expect(
      panteneReverseWithGroupName.suggestions.some((s) => s.shopKey === 'kmart' && s.kind === 'trackable')
    ).toBe(false);
  });
});
