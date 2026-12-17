import { describe, expect, it } from 'vitest';

import {
  matchesMust,
  parseAutobarn,
  parseBunnings,
  parseColes,
  parseKmart,
  parseRejectShopProduct,
  parseRejectShopSitemap,
  parseSupercheap,
  parseTarget,
  parseToyworld,
  parseWoolworths,
  pickMatch
} from './parse.mjs';

describe('catalogue search parsers', () => {
  it('parses Woolworths search JSON', () => {
    const sample = {
      Products: [
        {
          Products: [
            {
              Stockcode: 88436,
              DisplayName: 'Dairy Farmers Full Cream Milk 2L',
              Name: 'Dairy Farmers Full Cream Milk',
              Price: 4.7,
              PackageSize: '2L',
              MediumImageFile: 'https://cdn0.woolworths.media/content/wowproductimages/medium/088436.jpg',
              UrlFriendlyName: 'dairy-farmers-full-cream-milk'
            }
          ]
        }
      ]
    };

    const items = parseWoolworths(sample);
    expect(items).toEqual([
      {
        name: 'Dairy Farmers Full Cream Milk 2L',
        url: 'https://www.woolworths.com.au/shop/productdetails/88436/dairy-farmers-full-cream-milk',
        price: 4.7,
        size: '2L',
        image: 'https://cdn0.woolworths.media/content/wowproductimages/medium/088436.jpg'
      }
    ]);
  });

  it('parses Coles __NEXT_DATA__ HTML and uses the HTML product href when present', () => {
    const next = {
      props: {
        pageProps: {
          searchResults: {
            results: [
              {
                _type: 'PRODUCT',
                id: 2589981,
                brand: 'Dairy Farmers',
                name: 'Full Cream Milk',
                size: '2L',
                pricing: { now: 4.7 },
                imageUris: [{ uri: '/2/2589981.jpg' }]
              }
            ]
          }
        }
      }
    };
    const html = `<html><body><a href="/product/dairy-farmers-full-cream-milk-2l-2589981">x</a><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(next)}</script></body></html>`;

    const items = parseColes(html);
    expect(items).toEqual([
      {
        name: 'Dairy Farmers Full Cream Milk 2L',
        url: 'https://www.coles.com.au/product/dairy-farmers-full-cream-milk-2l-2589981',
        price: 4.7,
        size: '2L',
        image: 'https://cdn.productimages.coles.com.au/productimages/2/2589981.jpg'
      }
    ]);
  });

  it('parses Bunnings __NEXT_DATA__ HTML', () => {
    const next = {
      props: {
        pageProps: {
          results: [
            {
              raw: {
                objecttype: 'Product',
                title: 'Scotts Osmocote 1kg All Purpose Controlled Release Fertiliser',
                productroutingurl: '/scotts-osmocote-1kg-all-purpose-controlled-release-fertiliser_p2961306',
                imageurl: 'https://media.bunnings.com.au/api/public/content/abc?v=1',
                price: 19.63
              }
            }
          ]
        }
      }
    };
    const html = `<html><script id="__NEXT_DATA__">${JSON.stringify(next)}</script></html>`;

    expect(parseBunnings(html)).toEqual([
      {
        name: 'Scotts Osmocote 1kg All Purpose Controlled Release Fertiliser',
        url: 'https://www.bunnings.com.au/scotts-osmocote-1kg-all-purpose-controlled-release-fertiliser_p2961306',
        price: 19.63,
        size: null,
        image: 'https://media.bunnings.com.au/api/public/content/abc?v=1'
      }
    ]);
  });

  it('parses Supercheap Auto HTML tiles', () => {
    const gtm = encodeURIComponent(
      JSON.stringify({
        ecommerce: {
          items: [{ item_name: 'Penrite Semi Synthetic 10W-40 Engine Oil 5 Litre', item_size: '5 Litre', price: 78.99 }]
        }
      })
    );
    const html = `<div class="product-tile" data-gtm-item="${gtm}">
      <a class="thumb-link" href="/p/penrite-10w-40-5l/339065.html" title="Penrite Semi Synthetic 10W-40 Engine Oil 5 Litre">
        <img class="img-fading top" src="https://www.supercheapauto.com.au/dw/image/339065.jpg?sw=233&amp;q=70" />
      </a>
    </div>`;

    expect(parseSupercheap(html)).toEqual([
      {
        name: 'Penrite Semi Synthetic 10W-40 Engine Oil 5 Litre',
        url: 'https://www.supercheapauto.com.au/p/penrite-10w-40-5l/339065.html',
        price: 78.99,
        size: '5 Litre',
        image: 'https://www.supercheapauto.com.au/dw/image/339065.jpg?sw=233&q=70'
      }
    ]);
  });

  it('parses Autobarn HTML tiles and strips queryID', () => {
    const html = `<div class="listing-product-tile" data-insights-object-id="OA00747">
      <a href="/ab/Castrol/Castrol-Magnatec-10W-40-5L/p/OA00747?queryID=abc&amp;indexUsed=">
        <img src="https://medias.autobarn.com.au/medias/OA00747.png" alt="Meguiar&#x27;s Gold Class Wash" />
      </a>
      <span class="line-clamp-2">Meguiar&#x27;s Gold Class Wash</span>
      <div>$<!-- -->49.99</div>
    </div>`;

    expect(parseAutobarn(html)).toEqual([
      {
        name: "Meguiar's Gold Class Wash",
        url: 'https://autobarn.com.au/ab/Castrol/Castrol-Magnatec-10W-40-5L/p/OA00747',
        price: 49.99,
        size: null,
        image: 'https://medias.autobarn.com.au/medias/OA00747.png',
        code: 'OA00747'
      }
    ]);
  });

  it('parses Toyworld Shopify suggest JSON', () => {
    const sample = {
      resources: {
        results: {
          products: [
            {
              title: 'LEGO Classic Medium Creative Brick Box 10696',
              url: '/products/lego-classic-10696?variant=123',
              price: '49.99',
              image: 'https://www.toyworld.com.au/cdn/shop/files/10696.jpg'
            }
          ]
        }
      }
    };

    expect(parseToyworld(sample)).toEqual([
      {
        name: 'LEGO Classic Medium Creative Brick Box 10696',
        url: 'https://www.toyworld.com.au/products/lego-classic-10696',
        price: 49.99,
        size: null,
        image: 'https://www.toyworld.com.au/cdn/shop/files/10696.jpg'
      }
    ]);
  });

  it('parses Target __NEXT_DATA__ HTML and normalises /P<id> to /<id>', () => {
    const next = {
      props: {
        pageProps: {
          products: [
            {
              id: 'P65532553',
              baseProductUrl: 'https://www.target.com.au/p/mattel-hot-wheels-premium-car-culture-vehicles-assorted/P65532553',
              title: 'Mattel Hot Wheels Premium Car Culture Vehicles - Assorted',
              imageUrl: 'https://assets.target.com.au/transform/abc/65532553.webp',
              price: { offerPrice: 6.4 }
            }
          ]
        }
      }
    };
    const html = `<html><script id="__NEXT_DATA__">${JSON.stringify(next)}</script></html>`;

    expect(parseTarget(html)).toEqual([
      {
        name: 'Mattel Hot Wheels Premium Car Culture Vehicles - Assorted',
        url: 'https://www.target.com.au/p/mattel-hot-wheels-premium-car-culture-vehicles-assorted/65532553',
        price: 6.4,
        size: null,
        image: 'https://assets.target.com.au/transform/abc/65532553.webp'
      }
    ]);
  });

  it('matches all must words case-insensitively and ignores apostrophes and accents', () => {
    expect(matchesMust("Arnott's Shapes Barbecue 175g", ['arnotts', 'shapes', 'barbecue'])).toBe(true);
    expect(matchesMust('Nescafé Original Coffee 180g', ['nescafe', '180g'])).toBe(true);
    expect(matchesMust('TRESemmé Length Protect Shampoo 940mL', ['tresemme', 'shampoo'])).toBe(true);
    expect(matchesMust('Dairy Farmers Lite Milk 2L', ['dairy farmers', 'full cream', '2l'])).toBe(false);

    const chosen = pickMatch(
      [
        { name: 'Dairy Farmers Lite Milk 2L', url: 'https://example.com/1', price: 4, size: '2L' },
        { name: 'Dairy Farmers Full Cream Milk 2L', url: 'https://example.com/2', price: 4.7, size: '2L' }
      ],
      ['dairy farmers', 'full cream', '2l']
    );
    expect(chosen?.url).toBe('https://example.com/2');
  });

  it('parses Kmart Constructor API results, drops Marketplace-only rows, and prefers Kmart seller', () => {
    const sample = {
      response: {
        results: [
          {
            value: 'Market Seller Item',
            data: {
              url: '/product/market-item-999/',
              price: 49,
              Seller: ['Marketplace'],
              image_url: 'https://assets.kmart.com.au/999.jpg'
            }
          },
          {
            value: 'Morning Fresh Dishwashing Liquid Lemon 400mL',
            data: {
              url: '/product/morning-fresh-123/',
              price: 6,
              Seller: ['Officeworks'],
              image_url: 'https://assets.kmart.com.au/123.jpg'
            }
          },
          {
            value: 'Smiths Crinkle Potato Chips 175g',
            data: {
              url: '/product/smiths-chips-456/',
              price: 3,
              Seller: ['Kmart'],
              image_url: 'https://assets.kmart.com.au/456.jpg'
            }
          }
        ]
      }
    };

    const items = parseKmart(sample);
    expect(items.map((i) => i.name)).toEqual([
      'Smiths Crinkle Potato Chips 175g',
      'Morning Fresh Dishwashing Liquid Lemon 400mL'
    ]);
    expect(items[0]).toEqual({
      name: 'Smiths Crinkle Potato Chips 175g',
      url: 'https://www.kmart.com.au/product/smiths-chips-456/',
      price: 3,
      size: null,
      image: 'https://assets.kmart.com.au/456.jpg'
    });
  });

  it('parses Reject Shop product sitemap XML and normalises domain', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <urlset>
        <url><loc>https://rejectshop.com.au/p/pepsi-max-soft-drink-2l</loc></url>
        <url><loc>https://www.rejectshop.com.au/p/pepsi-max-soft-drink-2l</loc></url>
        <url><loc>https://rejectshop.com.au/c/food-drinks</loc></url>
      </urlset>`;

    expect(parseRejectShopSitemap(xml)).toEqual([
      {
        url: 'https://www.rejectshop.com.au/p/pepsi-max-soft-drink-2l',
        slug: 'pepsi-max-soft-drink-2l'
      }
    ]);
  });

  it('parses Reject Shop PDP HTML from __NEXT_DATA__ and JSON-LD', () => {
    const nextData = {
      props: {
        pageProps: {
          product: {
            title: 'Pepsi Max Cola Soft Drink Bottle 2L',
            variants: [{ price: { amount: '3.5' } }],
            images: [{ src: 'https://cdn.shopify.com/s/files/1/pepsi.jpg' }]
          }
        }
      }
    };
    const html = `<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(nextData)}</script></html>`;

    expect(parseRejectShopProduct(html, 'https://rejectshop.com.au/p/pepsi-max-soft-drink-2l')).toEqual({
      name: 'Pepsi Max Cola Soft Drink Bottle 2L',
      url: 'https://www.rejectshop.com.au/p/pepsi-max-soft-drink-2l',
      price: 3.5,
      size: null,
      image: 'https://cdn.shopify.com/s/files/1/pepsi.jpg'
    });
  });
});
