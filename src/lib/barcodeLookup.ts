import { barcodeFormatLabel, hasValidGtinCheckDigit, normaliseBarcode } from '@/lib/barcode';
import { activeCatalogueLinks, type CatalogueItem } from '@/lib/catalogue';
import { searchCatalogue } from '@/lib/catalogueSearch';
import {
  isLinkPaused,
  isShopPaused,
  PAUSED_SHOPS,
  pausedShopTip,
  type PausedShopEntry
} from '@/lib/pausedShops';
import { normaliseShopKey } from '@/lib/pickAttach';
import type { ShopHit } from '@/lib/productSearch';
import { cleanHttpUrl } from '@/lib/productUrl';
import { detectRetailer, hasCrawlerSupport } from '@/lib/retailer';
import {
  matchPreparedCandidate,
  prepareCandidate,
  prepareQuery
} from '@/lib/searchMatch';
import {
  buildDirectShopSearchLinks,
  buildShopSearchLinkForShop
} from '@/lib/shopSearchLinks';

export type BarcodeSource =
  | 'catalogue'
  | 'cache'
  | 'own_list'
  | 'open_food_facts'
  | 'kmart'
  | 'none';

export type BarcodeResolution = {
  code: string;
  format: string;
  validCheckDigit: boolean;
  productName: string | null;
  brand: string | null;
  quantity: string | null;
  imageUrl: string | null;
  source: BarcodeSource;
};

export type ScanMatchSource = 'own_list' | 'catalogue' | 'cache' | 'kmart';

export type ScanMatchItem = {
  id: string;
  name: string;
  shop: string;
  shopKey: string;
  price: number | null;
  imageUrl: string | null;
  url: string | null;
  source: ScanMatchSource;
  existingProductId?: string | null;
  stale?: boolean;
};

export type ScanJumpLink = {
  key: string;
  shop: string;
  href: string;
  paused: boolean;
  pauseNote: string | null;
};

export type BarcodeLookupResponse = {
  query: string;
  barcode: BarcodeResolution | null;
  ownMatches: ScanMatchItem[];
  catalogueMatches: ScanMatchItem[];
  shopMatches: ScanMatchItem[];
  jumpLinks: ScanJumpLink[];
  pausedJumpLinks: ScanJumpLink[];
  /** Always false: paid Gemini vision and automatic SerpApi spend remain off. */
  usedPaidApi: false;
};

export type ScanOwnProduct = {
  id: string;
  name: string;
  categoryName?: string | null;
  links: Array<{
    retailer: string;
    url: string;
    price?: number | null;
  }>;
};

export type OpenFoodFactsParsed = {
  productName: string;
  brand: string | null;
  quantity: string | null;
  imageUrl: string | null;
};

const OPEN_FOOD_FACTS_BASE = 'https://world.openfoodfacts.org/api/v2/product';

function httpsUrlOrNull(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsCodeToken(text: string | null | undefined, code: string): boolean {
  if (!text || !code) return false;
  const re = new RegExp(`(?<!\\d)${escapeRegExp(code)}(?!\\d)`);
  return re.test(text);
}

/** Find a catalogue item whose id, name, or link URL contains a barcode/code. */
export function findCatalogueByBarcode(
  code: string,
  items: readonly CatalogueItem[]
): CatalogueItem | null {
  const normalised = normaliseBarcode(code);
  if (!normalised) return null;
  for (const item of items) {
    if (
      containsCodeToken(item.id, normalised) ||
      containsCodeToken(item.name, normalised) ||
      item.links.some((link) => containsCodeToken(link.url, normalised))
    ) {
      return item;
    }
  }
  return null;
}

/** Find a user's own tracked product whose name or link URL contains a barcode/code. */
export function findOwnProductByBarcode(
  code: string,
  ownProducts: readonly ScanOwnProduct[]
): ScanOwnProduct | null {
  const normalised = normaliseBarcode(code);
  if (!normalised) return null;
  for (const product of ownProducts) {
    if (
      containsCodeToken(product.name, normalised) ||
      product.links.some((link) => containsCodeToken(link.url, normalised))
    ) {
      return product;
    }
  }
  return null;
}

/** Parse a free Open Food Facts v2 product JSON payload into a clean search name. */
export function parseOpenFoodFactsProduct(payload: unknown): OpenFoodFactsParsed | null {
  if (!payload || typeof payload !== 'object') return null;
  const record = payload as {
    status?: unknown;
    product?: {
      product_name?: unknown;
      product_name_en?: unknown;
      brands?: unknown;
      quantity?: unknown;
      image_front_small_url?: unknown;
      image_small_url?: unknown;
    };
  };
  if (record.status !== 1 || !record.product || typeof record.product !== 'object') {
    return null;
  }

  const rawName =
    (typeof record.product.product_name_en === 'string' && record.product.product_name_en.trim()) ||
    (typeof record.product.product_name === 'string' && record.product.product_name.trim()) ||
    '';
  const rawBrand =
    typeof record.product.brands === 'string'
      ? record.product.brands.split(',')[0]?.trim() || ''
      : '';
  const rawQuantity =
    typeof record.product.quantity === 'string' ? record.product.quantity.trim() : '';

  if (!rawName && !rawBrand) return null;

  const parts: string[] = [];
  if (rawBrand && !rawName.toLowerCase().includes(rawBrand.toLowerCase())) {
    parts.push(rawBrand);
  }
  if (rawName) parts.push(rawName);
  if (rawQuantity && !rawName.toLowerCase().includes(rawQuantity.toLowerCase())) {
    parts.push(rawQuantity);
  }

  const productName = parts.join(' ').replace(/\s+/g, ' ').trim().slice(0, 140);
  if (!productName) return null;

  return {
    productName,
    brand: rawBrand || null,
    quantity: rawQuantity || null,
    imageUrl:
      httpsUrlOrNull(record.product.image_front_small_url) ||
      httpsUrlOrNull(record.product.image_small_url)
  };
}

/**
 * Free, no-API-key barcode-to-name lookup via Open Food Facts.
 * Never throws; returns null on network/timeout/miss.
 */
export async function fetchOpenFoodFactsProduct(
  rawCode: string
): Promise<OpenFoodFactsParsed | null> {
  const code = normaliseBarcode(rawCode);
  if (!code) return null;

  const url = `${OPEN_FOOD_FACTS_BASE}/${encodeURIComponent(code)}.json?fields=product_name,product_name_en,brands,quantity,image_front_small_url,image_small_url`;
  try {
    const response = await fetch(url, {
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'PriceTracker/1.0 (experimental barcode lookup)'
      },
      signal: AbortSignal.timeout(4000)
    });
    if (!response.ok) return null;
    const json: unknown = await response.json();
    return parseOpenFoodFactsProduct(json);
  } catch {
    return null;
  }
}

/**
 * Build direct search jump links for active supported shops and clearly labelled
 * paused search links for Woolworths and Big W.
 */
export function buildScanJumpLinks(
  query: string,
  pausedEntries: readonly PausedShopEntry[] = PAUSED_SHOPS
): { jumpLinks: ScanJumpLink[]; pausedJumpLinks: ScanJumpLink[] } {
  const trimmed = query.trim();
  if (!trimmed) {
    return { jumpLinks: [], pausedJumpLinks: [] };
  }

  const jumpLinks: ScanJumpLink[] = buildDirectShopSearchLinks(trimmed, pausedEntries).map(
    (link) => ({
      key: link.key,
      shop: link.shop,
      href: link.href,
      paused: false,
      pauseNote: null
    })
  );

  const pausedJumpLinks: ScanJumpLink[] = [];
  const seenPaused = new Set<string>();
  for (const entry of pausedEntries) {
    const built = buildShopSearchLinkForShop(entry.shop, trimmed);
    if (!built || seenPaused.has(built.key)) continue;
    seenPaused.add(built.key);
    pausedJumpLinks.push({
      key: built.key,
      shop: built.shop,
      href: built.href,
      paused: true,
      pauseNote: pausedShopTip(entry.shop, pausedEntries)
    });
  }

  return { jumpLinks, pausedJumpLinks };
}

/**
 * Assemble the final free lookup response from own list, local catalogue,
 * shared search cache, free Kmart Constructor hits, and direct/paused shop links.
 * Paused shops (Woolworths, Big W) never appear as trackable prices.
 */
export function assembleBarcodeLookup(input: {
  query: string;
  barcode: BarcodeResolution | null;
  ownProducts?: readonly ScanOwnProduct[];
  catalogueItems?: readonly CatalogueItem[];
  cachedHits?: readonly ShopHit[];
  kmartHits?: readonly ShopHit[];
  pausedEntries?: readonly PausedShopEntry[];
}): BarcodeLookupResponse {
  const pausedEntries = input.pausedEntries ?? PAUSED_SHOPS;
  const query = input.query.trim();
  const effectiveQuery = query || input.barcode?.productName || '';

  // 1. User's own tracked products (instant free match)
  const ownMatches: ScanMatchItem[] = [];
  const ownProducts = input.ownProducts ?? [];
  const preparedQuery = effectiveQuery.length >= 2 ? prepareQuery(effectiveQuery) : null;
  if (preparedQuery && ownProducts.length > 0) {
    const scoredOwn: Array<{ product: ScanOwnProduct; score: number }> = [];
    for (const product of ownProducts) {
      const candidate = prepareCandidate({
        name: product.name,
        groups: product.categoryName ? [product.categoryName] : [],
        shops: product.links.map((link) => link.retailer).filter(Boolean)
      });
      const match = matchPreparedCandidate(preparedQuery, candidate);
      if (match && match.matchedIn !== 'shop') {
        scoredOwn.push({ product, score: match.score });
      }
    }
    scoredOwn.sort((a, b) => b.score - a.score);

    for (const { product } of scoredOwn.slice(0, 4)) {
      const activeLink = product.links.find((link) => !isLinkPaused(link, pausedEntries));
      const primaryLink = activeLink ?? product.links[0];
      const shop =
        primaryLink?.retailer ||
        (primaryLink?.url ? detectRetailer(primaryLink.url) : null) ||
        'Tracked item';
      const shopKey = normaliseShopKey(shop, primaryLink?.url) || 'tracked';
      const pausedPrimary = primaryLink ? isLinkPaused(primaryLink, pausedEntries) : false;

      ownMatches.push({
        id: `own:${product.id}`,
        name: product.name,
        shop,
        shopKey,
        price: pausedPrimary ? null : (primaryLink?.price ?? null),
        imageUrl: null,
        url: pausedPrimary ? null : (primaryLink?.url ? cleanHttpUrl(primaryLink.url) : null),
        source: 'own_list',
        existingProductId: product.id
      });
    }
  }

  // 2. Local catalogue (182 items, active non-paused links only)
  const catalogueMatches: ScanMatchItem[] = [];
  const seenUrls = new Set<string>();
  const catalogueItems = input.catalogueItems ?? [];
  if (effectiveQuery.length >= 2 && catalogueItems.length > 0) {
    const matchedCat = searchCatalogue(effectiveQuery, catalogueItems, 6);
    for (const item of matchedCat) {
      const activeLinks = activeCatalogueLinks(item, pausedEntries);
      for (const link of activeLinks) {
        const cleaned = cleanHttpUrl(link.url);
        if (!cleaned || seenUrls.has(cleaned)) continue;
        seenUrls.add(cleaned);
        const shop = link.retailer || detectRetailer(cleaned) || 'Shop';
        const shopKey = normaliseShopKey(shop, cleaned) || shop.toLowerCase();
        catalogueMatches.push({
          id: `cat:${item.id}:${shopKey}`,
          name: item.name,
          shop,
          shopKey,
          price: typeof link.price === 'number' && Number.isFinite(link.price) ? link.price : null,
          imageUrl: item.image,
          url: cleaned,
          source: 'catalogue'
        });
        if (catalogueMatches.length >= 8) break;
      }
      if (catalogueMatches.length >= 8) break;
    }
  }

  // 3. Free shop hits (shared cache + live Kmart Constructor), active supported shops only.
  const shopMatches: ScanMatchItem[] = [];
  const seenShopNames = new Set<string>();

  const pushShopHit = (hit: ShopHit, source: 'cache' | 'kmart') => {
    const cleaned = hit.url ? cleanHttpUrl(hit.url) : null;
    if (isShopPaused(cleaned || hit.shop, pausedEntries)) return;
    if (!hit.supported && !(cleaned && hasCrawlerSupport(cleaned))) return;
    if (cleaned && seenUrls.has(cleaned)) return;

    const shop = (cleaned ? detectRetailer(cleaned) : null) || hit.shop;
    const shopKey = normaliseShopKey(shop, cleaned) || shop.toLowerCase();
    const dedupeKey = `${shopKey}::${hit.name.trim().toLowerCase()}`;
    if (seenShopNames.has(dedupeKey)) return;

    if (cleaned) seenUrls.add(cleaned);
    seenShopNames.add(dedupeKey);

    shopMatches.push({
      id: `${source}:${hit.id}`,
      name: hit.name,
      shop,
      shopKey,
      price: hit.price,
      imageUrl: hit.imageUrl,
      url: cleaned,
      source,
      stale: Boolean(hit.stale)
    });
  };

  for (const hit of input.kmartHits ?? []) {
    pushShopHit(hit, 'kmart');
    if (shopMatches.length >= 6) break;
  }
  for (const hit of input.cachedHits ?? []) {
    pushShopHit(hit, 'cache');
    if (shopMatches.length >= 10) break;
  }

  // 4. Direct shop jump links + paused shop search links (Woolworths, Big W)
  const jumpQuery = effectiveQuery || input.barcode?.code || '';
  const { jumpLinks, pausedJumpLinks } = buildScanJumpLinks(jumpQuery, pausedEntries);

  return {
    query: effectiveQuery,
    barcode: input.barcode,
    ownMatches,
    catalogueMatches,
    shopMatches,
    jumpLinks,
    pausedJumpLinks,
    usedPaidApi: false
  };
}

export function createBarcodeResolution(
  code: string,
  partial?: Partial<Omit<BarcodeResolution, 'code' | 'format' | 'validCheckDigit'>>
): BarcodeResolution {
  return {
    code,
    format: barcodeFormatLabel(code),
    validCheckDigit: hasValidGtinCheckDigit(code),
    productName: partial?.productName ?? null,
    brand: partial?.brand ?? null,
    quantity: partial?.quantity ?? null,
    imageUrl: partial?.imageUrl ?? null,
    source: partial?.source ?? 'none'
  };
}
