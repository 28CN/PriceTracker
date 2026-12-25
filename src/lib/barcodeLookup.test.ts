import { describe, expect, it } from 'vitest';

import type { CatalogueItem } from '@/lib/catalogue';
import type { ShopHit } from '@/lib/productSearch';

import {
  assembleBarcodeLookup,
  buildScanJumpLinks,
  createBarcodeResolution,
  findCatalogueByBarcode,
  parseOpenFoodFactsProduct
} from './barcodeLookup';

const SAMPLE_CATALOGUE: CatalogueItem[] = [
  {
    id: 'coca-cola-classic-1-25l',
    name: 'Coca-Cola Classic 1.25L',
    packIds: ['drinks'],
    image: null,
    links: [
      {
        retailer: 'Coles',
        url: 'https://www.coles.com.au/product/coca-cola-classic-1.25l-9300675024235',
        price: 2.5,
        size: '1.25L'
      },
      {
        retailer: 'Woolworths',
        url: 'https://www.woolworths.com.au/shop/productdetails/38121/coca-cola-classic',
        price: 2.4,
        size: '1.25L'
      },
      {
        retailer: 'The Reject Shop',
        url: 'https://www.rejectshop.com.au/p/coca-cola-1-25l',
        price: 2.25,
        size: '1.25L'
      }
    ]
  },
  {
    id: 'hot-wheels-single',
    name: 'Hot Wheels Basic Car Assorted',
    packIds: ['toys'],
    image: null,
    links: [
      {
        retailer: 'Kmart',
        url: 'https://www.kmart.com.au/product/hot-wheels-basic-car-42345678/',
        price: 2,
        size: null
      },
      {
        retailer: 'Big W',
        url: 'https://www.bigw.com.au/product/hot-wheels-basic-car/p/12345',
        price: 2,
        size: null
      }
    ]
  }
];

describe('barcode lookup helpers', () => {
  it('finds a catalogue item when its URL contains the scanned code', () => {
    const found = findCatalogueByBarcode('9300675024235', SAMPLE_CATALOGUE);
    expect(found?.id).toBe('coca-cola-classic-1-25l');
    expect(findCatalogueByBarcode('9999999999999', SAMPLE_CATALOGUE)).toBeNull();
  });

  it('parses Open Food Facts product metadata without duplicating the brand', () => {
    expect(
      parseOpenFoodFactsProduct({
        status: 1,
        product: {
          brands: 'Coca-Cola, Coca-Cola Amatil',
          product_name_en: 'Coca-Cola Classic',
          quantity: '1.25 L',
          image_front_small_url: 'https://images.openfoodfacts.org/test.jpg'
        }
      })
    ).toEqual({
      productName: 'Coca-Cola Classic 1.25 L',
      brand: 'Coca-Cola',
      quantity: '1.25 L',
      imageUrl: 'https://images.openfoodfacts.org/test.jpg'
    });

    expect(parseOpenFoodFactsProduct({ status: 0 })).toBeNull();
  });

  it('builds active shop jump links and separates Woolworths and Big W as paused links', () => {
    const { jumpLinks, pausedJumpLinks } = buildScanJumpLinks('Coca-Cola Classic 1.25L');
    expect(jumpLinks.some((l) => l.key === 'coles')).toBe(true);
    expect(jumpLinks.some((l) => l.key === 'kmart')).toBe(true);
    expect(jumpLinks.some((l) => l.key === 'woolworths' || l.key === 'bigw')).toBe(false);

    expect(pausedJumpLinks.map((l) => l.key)).toEqual(['woolworths', 'bigw']);
    expect(pausedJumpLinks.every((l) => l.paused && Boolean(l.pauseNote))).toBe(true);
  });

  it('keeps Woolworths and Big W out of trackable catalogue/shop matches and never sets usedPaidApi', () => {
    const cachedHits: ShopHit[] = [
      {
        id: 'w1',
        name: 'Coca-Cola Classic 1.25L',
        price: 2.2,
        imageUrl: null,
        shop: 'Woolworths',
        token: null,
        supported: true,
        url: 'https://www.woolworths.com.au/shop/productdetails/38121/coca-cola'
      },
      {
        id: 'k1',
        name: 'Coca-Cola Classic 1.25L',
        price: 2.5,
        imageUrl: null,
        shop: 'Kmart',
        token: null,
        supported: true,
        url: 'https://www.kmart.com.au/product/coca-cola-classic-125l-43000001/'
      }
    ];

    const result = assembleBarcodeLookup({
      query: 'Coca-Cola Classic',
      barcode: createBarcodeResolution('9300675024235', {
        productName: 'Coca-Cola Classic 1.25L',
        source: 'catalogue'
      }),
      catalogueItems: SAMPLE_CATALOGUE,
      cachedHits
    });

    expect(result.usedPaidApi).toBe(false);
    expect(result.catalogueMatches.map((m) => m.shopKey)).toEqual(['coles', 'therejectshop']);
    expect(result.shopMatches.map((m) => m.shopKey)).toEqual(['kmart']);
    expect(result.pausedJumpLinks.map((l) => l.key)).toEqual(['woolworths', 'bigw']);
  });
});
