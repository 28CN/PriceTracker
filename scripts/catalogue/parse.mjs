/**
 * Pure parsers for Australian shop search responses used by scripts/catalogue/build.mjs.
 * No network calls here so every parser can be unit tested against tiny snippets.
 */

export const SHOP_DISPLAY_NAMES = {
  woolworths: 'Woolworths',
  coles: 'Coles',
  bunnings: 'Bunnings',
  supercheapauto: 'Supercheap Auto',
  autobarn: 'Autobarn',
  toyworld: 'Toyworld',
  target: 'Target',
  kmart: 'Kmart',
  bigw: 'Big W',
  repco: 'Repco',
  toymate: 'Toymate',
  rejectshop: 'The Reject Shop'
};

export function decodeHtmlEntities(text) {
  if (!text) return '';
  return String(text)
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(Number.parseInt(hex, 16)));
}

function normaliseForMatch(text) {
  return decodeHtmlEntities(String(text || ''))
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[\u2018\u2019'`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function matchesMust(candidateName, must = [], size = null) {
  if (!must || must.length === 0) return true;
  const combined = normaliseForMatch(size ? `${candidateName} ${size}` : candidateName);
  const compact = combined.replace(/[^a-z0-9]+/g, ' ');
  return must.every((word) => {
    const needle = normaliseForMatch(word);
    if (!needle) return true;
    return combined.includes(needle) || compact.includes(needle.replace(/[^a-z0-9]+/g, ' ').trim());
  });
}

export function pickMatch(candidates, must = [], exclude = []) {
  for (const item of candidates) {
    if (!item || !item.url || !item.name) continue;
    if (!matchesMust(item.name, must, item.size)) continue;
    if (exclude && exclude.length > 0) {
      const hay = normaliseForMatch(item.size ? `${item.name} ${item.size}` : item.name);
      if (exclude.some((word) => hay.includes(normaliseForMatch(word)))) continue;
    }
    return item;
  }
  return null;
}

function parsePrice(value) {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return Math.round(value * 100) / 100;
  }
  if (typeof value === 'string') {
    const cleaned = value.replace(/[^0-9.]/g, '');
    const parsed = Number.parseFloat(cleaned);
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.round(parsed * 100) / 100;
    }
  }
  return null;
}

function cleanImageUrl(url) {
  if (typeof url !== 'string') return null;
  const trimmed = decodeHtmlEntities(url).trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  if (trimmed.startsWith('https://')) return trimmed;
  return null;
}

export function extractNextData(html) {
  const match = String(html || '').match(/<script\s+id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
  if (!match) return null;
  try {
    return JSON.parse(match[1]);
  } catch {
    return null;
  }
}

function walkObjects(root, visitor, maxDepth = 16) {
  const stack = [{ node: root, depth: 0 }];
  while (stack.length > 0) {
    const { node, depth } = stack.pop();
    if (!node || typeof node !== 'object' || depth > maxDepth) continue;
    if (Array.isArray(node)) {
      for (let i = node.length - 1; i >= 0; i -= 1) {
        stack.push({ node: node[i], depth: depth + 1 });
      }
    } else {
      if (visitor(node) === false) continue;
      const values = Object.values(node);
      for (let i = values.length - 1; i >= 0; i -= 1) {
        stack.push({ node: values[i], depth: depth + 1 });
      }
    }
  }
}

/** Woolworths JSON API: /apis/ui/Search/products */
export function parseWoolworths(json) {
  const groups = Array.isArray(json?.Products) ? json.Products : [];
  const results = [];
  const seen = new Set();

  for (const group of groups) {
    const items = Array.isArray(group?.Products) ? group.Products : [];
    for (const p of items) {
      const code = p?.Stockcode;
      const slug = typeof p?.UrlFriendlyName === 'string' ? p.UrlFriendlyName.trim() : '';
      const name = String(p?.DisplayName || p?.Name || '').trim();
      if (!code || !name) continue;
      const url = slug
        ? `https://www.woolworths.com.au/shop/productdetails/${code}/${slug}`
        : `https://www.woolworths.com.au/shop/productdetails/${code}`;
      if (seen.has(url)) continue;
      seen.add(url);
      results.push({
        name,
        url,
        price: parsePrice(p?.Price ?? p?.InstorePrice),
        size: typeof p?.PackageSize === 'string' && p.PackageSize.trim() ? p.PackageSize.trim() : null,
        image: cleanImageUrl(p?.MediumImageFile || p?.LargeImageFile)
      });
    }
  }

  return results;
}

function slugifyColes(parts) {
  return parts
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Coles HTML page with __NEXT_DATA__ */
export function parseColes(html) {
  const text = String(html || '');
  const next = extractNextData(text);
  if (!next) return [];

  // Map product id -> exact href found in the rendered HTML so slugs always match Coles.
  const hrefById = new Map();
  for (const m of text.matchAll(/href="(\/product\/[^"?#]+-(\d+))"/g)) {
    const [, path, id] = m;
    if (!hrefById.has(id)) hrefById.set(id, path);
  }

  const results = [];
  const seen = new Set();

  walkObjects(next, (obj) => {
    if (obj._type !== 'PRODUCT' || !obj.id || !obj.name) return;
    const id = String(obj.id);
    if (seen.has(id)) return false;
    seen.add(id);

    const brand = typeof obj.brand === 'string' ? obj.brand.trim() : '';
    const rawName = String(obj.name).trim();
    const size = typeof obj.size === 'string' && obj.size.trim() ? obj.size.trim() : null;
    const fullName = [
      brand && !rawName.toLowerCase().startsWith(brand.toLowerCase()) ? brand : '',
      rawName,
      size && !rawName.toLowerCase().includes(size.toLowerCase()) ? size : ''
    ]
      .filter(Boolean)
      .join(' ');

    const htmlPath = hrefById.get(id);
    const slug = slugifyColes([brand, rawName, size]);
    const path = htmlPath || `/product/${slug}-${id}`;
    const url = `https://www.coles.com.au${path}`;

    const uri = Array.isArray(obj.imageUris) ? obj.imageUris[0]?.uri : null;
    const image =
      typeof uri === 'string' && uri.trim()
        ? uri.startsWith('http')
          ? cleanImageUrl(uri)
          : `https://cdn.productimages.coles.com.au/productimages${uri.startsWith('/') ? uri : `/${uri}`}`
        : null;

    results.push({
      name: fullName,
      url,
      price: parsePrice(obj.pricing?.now ?? obj.pricing?.rawPriceNow),
      size,
      image
    });
    return false;
  });

  return results;
}

/** Bunnings HTML page with __NEXT_DATA__ (Coveo search results). */
export function parseBunnings(html) {
  const text = String(html || '');
  const next = extractNextData(text);
  const results = [];
  const seen = new Set();

  if (next) {
    walkObjects(next, (obj) => {
      if (obj.objecttype !== 'Product' || typeof obj.productroutingurl !== 'string') return;
      const route = obj.productroutingurl.trim();
      if (!/_p\d+/.test(route)) return false;
      const url = route.startsWith('http')
        ? route
        : `https://www.bunnings.com.au${route.startsWith('/') ? route : `/${route}`}`;
      if (seen.has(url)) return false;
      seen.add(url);

      const name = decodeHtmlEntities(String(obj.title || obj.name || '').trim());
      if (!name) return false;

      results.push({
        name,
        url,
        price: parsePrice(obj.price),
        size: null,
        image: cleanImageUrl(obj.imageurl || obj.thumbnailimageurl)
      });
      return false;
    });
  }

  // Fallback to anchor links if __NEXT_DATA__ layout changes.
  if (results.length === 0) {
    for (const m of text.matchAll(/<a[^>]+aria-label="([^"]+)"[^>]+href="(\/[^"?#]+_p\d{5,8})"/g)) {
      const label = decodeHtmlEntities(m[1]);
      const url = `https://www.bunnings.com.au${m[2]}`;
      if (seen.has(url)) continue;
      seen.add(url);
      const name = label.split(/,\s*\d+(?:\.\d+)?\s+stars|,\s*Price\s*\$/i)[0].trim();
      const priceMatch = label.match(/Price\s*\$(\d+(?:\.\d{1,2})?)/i);
      results.push({
        name,
        url,
        price: priceMatch ? parsePrice(priceMatch[1]) : null,
        size: null,
        image: null
      });
    }
  }

  return results;
}

/** Supercheap Auto HTML search page. */
export function parseSupercheap(html) {
  const text = String(html || '');
  const results = [];
  const seen = new Set();

  // Split by Demandware product markers or product-tile blocks.
  const blocks = text.split(/class="product-tile/i).slice(1);
  for (const block of blocks) {
    const linkMatch = block.match(/href="(\/p\/[^"?#]+\.html)"/i);
    if (!linkMatch) continue;
    const url = `https://www.supercheapauto.com.au${linkMatch[1]}`;
    if (seen.has(url)) continue;
    seen.add(url);

    let gtmItem = null;
    const gtmMatch = block.match(/data-gtm-item="([^"]+)"/i) || block.match(/%22items%22%3A%5B(%7B[^"]+?)%5D/i);
    if (gtmMatch) {
      try {
        const decoded = decodeURIComponent(decodeHtmlEntities(gtmMatch[1]));
        const parsed = JSON.parse(decoded);
        gtmItem = parsed?.ecommerce?.items?.[0] || parsed?.items?.[0] || parsed;
      } catch {
        gtmItem = null;
      }
    }

    const titleMatch =
      block.match(/class="thumb-link"[^>]*title="([^"]+)"/i) ||
      block.match(/class="name-link"[^>]*title="Go to Product:\s*([^"]+)"/i);
    const name = decodeHtmlEntities(gtmItem?.item_name || titleMatch?.[1] || '').trim();
    if (!name) continue;

    const imgMatch = block.match(/<img[^>]+class="[^"]*img-fading top[^"]*"[^>]+src="([^"]+)"/i) ||
      block.match(/<img[^>]+src="(https:\/\/www\.supercheapauto\.com\.au\/dw\/image\/[^"]+)"/i);
    const priceMatch = block.match(/class="price-sales[^"]*"[^>]*>\s*\$(\d+(?:\.\d{1,2})?)/i);

    results.push({
      name,
      url,
      price: parsePrice(gtmItem?.price ?? priceMatch?.[1]),
      size: typeof gtmItem?.item_size === 'string' && gtmItem.item_size.trim() ? gtmItem.item_size.trim() : null,
      image: cleanImageUrl(imgMatch?.[1] || null)
    });
  }

  return results;
}

/** Autobarn HTML search page. */
export function parseAutobarn(html) {
  const text = String(html || '');
  const results = [];
  const seen = new Set();

  const blocks = text.split(/data-insights-object-id="/i).slice(1);
  for (const block of blocks) {
    const codeMatch = block.match(/^([^"]+)"/);
    const hrefMatch = block.match(/href="(\/ab\/[^"?#]+\/p\/[^"?#]+)/i);
    if (!hrefMatch) continue;
    const url = `https://autobarn.com.au${hrefMatch[1]}`;
    if (seen.has(url)) continue;
    seen.add(url);

    const nameMatch =
      block.match(/<span[^>]*class="[^"]*line-clamp-2[^"]*"[^>]*>([^<]+)<\/span>/i) ||
      block.match(/<img[^>]+alt="([^"]+)"/i);
    const name = decodeHtmlEntities(nameMatch?.[1] || '').trim();
    if (!name) continue;

    const imgMatch = block.match(/<img[^>]+src="(https:\/\/medias\.autobarn\.com\.au\/[^"]+)"/i);
    const priceMatch = block.match(/\$(?:<!--\s*-->)?\s*(\d+(?:\.\d{1,2})?)/);

    results.push({
      name,
      url,
      price: priceMatch ? parsePrice(priceMatch[1]) : null,
      size: null,
      image: cleanImageUrl(imgMatch?.[1] || null),
      code: codeMatch?.[1] || null
    });
  }

  return results;
}

/** Toyworld Shopify predictive search JSON: /search/suggest.json */
export function parseToyworld(json) {
  const items = Array.isArray(json?.resources?.results?.products)
    ? json.resources.results.products
    : [];
  const results = [];
  const seen = new Set();

  for (const p of items) {
    const rawUrl = typeof p?.url === 'string' ? p.url.split('?')[0].trim() : '';
    const name = decodeHtmlEntities(String(p?.title || '').trim());
    if (!rawUrl || !name) continue;
    const url = rawUrl.startsWith('http')
      ? rawUrl
      : `https://www.toyworld.com.au${rawUrl.startsWith('/') ? rawUrl : `/${rawUrl}`}`;
    if (seen.has(url)) continue;
    seen.add(url);

    results.push({
      name,
      url,
      price: parsePrice(p?.price),
      size: null,
      image: cleanImageUrl(p?.image || p?.featured_image?.url || null)
    });
  }

  return results;
}

/** Target HTML search page with __NEXT_DATA__. */
export function parseTarget(html) {
  const text = String(html || '');
  const next = extractNextData(text);
  if (!next) return [];

  const results = [];
  const seen = new Set();

  walkObjects(next, (obj) => {
    if (typeof obj.baseProductUrl !== 'string' || !/\/p\//.test(obj.baseProductUrl)) return;
    const rawUrl = obj.baseProductUrl.trim().replace(/\/P(\d+)$/, '/$1');
    const name = decodeHtmlEntities(String(obj.title || obj.name || '').trim());
    if (!name || seen.has(rawUrl)) return false;
    seen.add(rawUrl);

    const price = parsePrice(
      obj.price?.offerPrice ??
        obj.price?.priceRange?.min ??
        obj.price?.wasPrice
    );

    results.push({
      name,
      url: rawUrl,
      price,
      size: null,
      image: cleanImageUrl(obj.imageUrl)
    });
    return false;
  });

  return results;
}

/** Kmart Constructor API JSON: https://ac.cnstrc.com/search/... */
export function parseKmart(json) {
  const rawResults = Array.isArray(json?.response?.results) ? json.response.results : [];
  const direct = [];
  const indirect = [];
  const seen = new Set();

  for (const r of rawResults) {
    const data = r?.data;
    const rawUri = typeof data?.url === 'string' ? data.url : typeof data?.uri === 'string' ? data.uri : '';
    const name = decodeHtmlEntities(String(r?.value || '').trim());
    if (!rawUri || !name) continue;

    const sellers = Array.isArray(data?.Seller) ? data.Seller.map((s) => String(s).trim()).filter(Boolean) : [];
    const lowerSellers = sellers.map((s) => s.toLowerCase());
    if (lowerSellers.length > 0 && lowerSellers.every((s) => s === 'marketplace')) {
      continue;
    }

    const cleanPath = rawUri.split('?')[0].trim();
    const url = cleanPath.startsWith('http')
      ? cleanPath
      : `https://www.kmart.com.au${cleanPath.startsWith('/') ? cleanPath : `/${cleanPath}`}`;
    if (seen.has(url)) continue;
    seen.add(url);

    const price = parsePrice(data?.price);
    if (!price) continue;

    const item = {
      name,
      url,
      price,
      size: null,
      image: cleanImageUrl(data?.image_url || null)
    };
    if (lowerSellers.includes('kmart')) {
      direct.push(item);
    } else {
      indirect.push(item);
    }
  }

  return [...direct, ...indirect];
}

/** Reject Shop product sitemap XML -> list of { url, slug }. */
export function parseRejectShopSitemap(xml) {
  const text = String(xml || '');
  const entries = [];
  const seen = new Set();

  for (const match of text.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)) {
    const rawUrl = decodeHtmlEntities(match[1].trim());
    const normalized = rawUrl
      .replace(/^http:\/\//i, 'https://')
      .replace(/^https:\/\/rejectshop\.com\.au\//i, 'https://www.rejectshop.com.au/');
    const slugMatch = normalized.match(/^https:\/\/www\.rejectshop\.com\.au\/p\/([^/?#]+)$/i);
    if (!slugMatch) continue;
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    entries.push({ url: normalized, slug: slugMatch[1].toLowerCase() });
  }

  return entries;
}

/** Reject Shop PDP HTML (JSON-LD Product and/or __NEXT_DATA__). */
export function parseRejectShopProduct(html, url) {
  const text = String(html || '');
  const cleanUrl = String(url || '')
    .trim()
    .replace(/^http:\/\//i, 'https://')
    .replace(/^https:\/\/rejectshop\.com\.au\//i, 'https://www.rejectshop.com.au/');
  if (!cleanUrl) return null;

  let productJsonLd = null;
  for (const match of text.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const parsed = JSON.parse(match[1]);
      walkObjects(parsed, (obj) => {
        const type = obj['@type'];
        const isProduct =
          type === 'Product' || (Array.isArray(type) && type.includes('Product'));
        if (isProduct && !productJsonLd) {
          productJsonLd = obj;
          return false;
        }
      });
    } catch {
      // ignore invalid json-ld blocks
    }
    if (productJsonLd) break;
  }

  const next = extractNextData(text);
  const nextProduct = next?.props?.pageProps?.product || null;

  const rawName = nextProduct?.title || productJsonLd?.name || '';
  const name = decodeHtmlEntities(String(rawName).trim());
  if (!name) return null;

  const variantPrice = Array.isArray(nextProduct?.variants)
    ? nextProduct.variants[0]?.price?.amount ?? nextProduct.variants[0]?.price
    : null;
  const offersNode = productJsonLd?.offers;
  const offerFirst = Array.isArray(offersNode) ? offersNode[0] : offersNode;
  const jsonLdPrice = offerFirst?.price ?? offerFirst?.lowPrice ?? null;
  const price = parsePrice(variantPrice ?? jsonLdPrice);
  if (!price) return null;

  const nextImage = Array.isArray(nextProduct?.images) ? nextProduct.images[0]?.src : null;
  const ldImage = Array.isArray(productJsonLd?.image)
    ? productJsonLd.image[0]
    : productJsonLd?.image;
  const image = cleanImageUrl(nextImage || ldImage || null);

  return {
    name,
    url: cleanUrl,
    price,
    size: null,
    image
  };
}
