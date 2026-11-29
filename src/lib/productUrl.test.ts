import { describe, expect, it } from 'vitest';

import { cleanHttpUrl, firstUrlIn, looksLikeProductPage } from './productUrl';

describe('cleanHttpUrl', () => {
  it('drops tracking, the hash and the trailing slash', () => {
    expect(cleanHttpUrl('https://WWW.Coles.com.au/product/x-123/?utm_source=a&gclid=b&size=2#top')).toBe(
      'https://www.coles.com.au/product/x-123?size=2'
    );
  });

  it('refuses anything but http and https', () => {
    expect(cleanHttpUrl('javascript:alert(1)')).toBeNull();
    expect(cleanHttpUrl('not a link')).toBeNull();
  });
});

describe('looksLikeProductPage', () => {
  it('accepts normal product pages', () => {
    expect(looksLikeProductPage('https://www.coles.com.au/product/coles-milk-2l-123')).toBe(true);
    expect(looksLikeProductPage('https://www.woolworths.com.au/shop/productdetails/123/milk')).toBe(true);
  });

  it('refuses search and group pages', () => {
    expect(looksLikeProductPage('https://www.coles.com.au/on-special')).toBe(false);
    expect(looksLikeProductPage('https://www.woolworths.com.au/shop/search/products?searchTerm=milk')).toBe(false);
    expect(looksLikeProductPage('https://www.kmart.com.au/category/toys')).toBe(false);
    expect(looksLikeProductPage('https://www.bigw.com.au/')).toBe(false);
  });

  it('accepts Toymate one-slug products', () => {
    expect(looksLikeProductPage('https://toymate.com.au/bluey-8-inch-plush-s1/')).toBe(true);
    expect(looksLikeProductPage('https://toymate.com.au/bluey-talking-sound-effects-beach-plush/')).toBe(true);
    expect(looksLikeProductPage('https://www.toymate.com.au/bluey-friends-plush-s15')).toBe(true);
  });

  it('refuses Toymate groups', () => {
    expect(looksLikeProductPage('https://toymate.com.au/paw-patrol/')).toBe(false);
    expect(looksLikeProductPage('https://toymate.com.au/pre-order-coming-soon/')).toBe(false);
    expect(looksLikeProductPage('https://toymate.com.au/outdoor-games-sports/')).toBe(false);
    expect(looksLikeProductPage('https://toymate.com.au/brand-shop/bluey/bluey-plush/')).toBe(false);
    expect(looksLikeProductPage('https://toymate.com.au/sale/')).toBe(false);
  });
});

describe('firstUrlIn', () => {
  it('finds the link in shared text', () => {
    expect(firstUrlIn('Look at this! https://www.kmart.com.au/product/lamp-123/.')).toBe(
      'https://www.kmart.com.au/product/lamp-123'
    );
    expect(firstUrlIn('no link here')).toBeNull();
  });
});

describe('looksLikeProductPage specials pages', () => {
  it('refuses the weekly specials pages', () => {
    expect(looksLikeProductPage('https://www.woolworths.com.au/shop/browse/specials/half-price')).toBe(false);
    expect(looksLikeProductPage('https://www.coles.com.au/on-special/meat')).toBe(false);
  });
});

describe('looksLikeProductPage real store shapes', () => {
  it.each([
    ['Bunnings product', 'https://www.bunnings.com.au/makita-18v-brushless-drill-driver-skin-only_p0262174', true],
    ['Chemist Warehouse product', 'https://www.chemistwarehouse.com.au/buy/1234/panadol-tablets-20', true],
    ['Priceline product', 'https://www.priceline.com.au/product/blackmores-fish-oil-1000mg-400-capsules', true],
    ['Terry White Chemmart product', 'https://www.terrywhitechemmart.com.au/shop/products/panadol-tablets-20', true],
    ['Big W product', 'https://www.bigw.com.au/product/hot-wheels-super-rig-assorted-/p/680023?store=456', true],
    ['Repco product', 'https://www.repco.com.au/oils-fluids/additives/fuel-additives/nulon-petrol-system-extreme-clean-500ml-pec/p/A5373225', true],
    ['Toyworld product', 'https://www.toyworld.com.au/products/lego-71052-minifigures-series-29', true],
    ['The Reject Shop product', 'https://www.rejectshop.com.au/p/hot-wheels-car-assorted', true],
    ['Autobarn product', 'https://autobarn.com.au/ab/p/DI03095', true],
    ['Supercheap Auto product', 'https://www.supercheapauto.com.au/p/penrite-penrite-petrol-total-system-cleaner---375ml/598917.html', true],
    ['Woolworths product', 'https://www.woolworths.com.au/shop/productdetails/88436/dairy-farmers-full-cream-milk-full-cream-milk', true],
    ['Coles product', 'https://www.coles.com.au/product/vegemite-spread-380g-5998852', true],
    ['Kmart product', 'https://www.kmart.com.au/product/hot-wheels-basic-car-assorted-5621682/', true],
    ['Bunnings search listing', 'https://www.bunnings.com.au/search/products?q=makita', false],
    ['Bunnings category listing', 'https://www.bunnings.com.au/tools/power-tools/drills', false],
    ['Coles specials listing', 'https://www.coles.com.au/on-special', false],
    ['Woolworths specials listing', 'https://www.woolworths.com.au/shop/browse/specials/half-price', false],
    ['Target category listing', 'https://www.target.com.au/c/toys/W95169', false]
  ])('classifies %s correctly (%s -> %s)', (_label, url, expected) => {
    expect(looksLikeProductPage(url)).toBe(expected);
  });
});
