import { isShopPaused, type PausedShopEntry } from './pausedShops';
import { cleanHttpUrl } from './productUrl';
import { detectRetailer, hasCrawlerSupport, isValidHttpUrl } from './retailer';

export type DirectShopSearchLink = {
  key: string;
  shop: string;
  domain: string;
  href: string;
};

type ShopSearchTemplate = {
  key: string;
  shop: string;
  domain: string;
  buildUrl: (encodedQuery: string) => string;
};

const DIRECT_SHOP_SEARCHES: readonly ShopSearchTemplate[] = [
  {
    key: 'coles',
    shop: 'Coles',
    domain: 'coles.com.au',
    buildUrl: (q) => `https://www.coles.com.au/search/products?q=${q}`
  },
  {
    key: 'woolworths',
    shop: 'Woolworths',
    domain: 'woolworths.com.au',
    buildUrl: (q) => `https://www.woolworths.com.au/shop/search/products?searchTerm=${q}`
  },
  {
    key: 'kmart',
    shop: 'Kmart',
    domain: 'kmart.com.au',
    buildUrl: (q) => `https://www.kmart.com.au/search/?searchTerm=${q}`
  },
  {
    key: 'target',
    shop: 'Target',
    domain: 'target.com.au',
    buildUrl: (q) => `https://www.target.com.au/search?text=${q}`
  },
  {
    key: 'bigw',
    shop: 'Big W',
    domain: 'bigw.com.au',
    buildUrl: (q) => `https://www.bigw.com.au/search?text=${q}`
  },
  {
    key: 'chemistwarehouse',
    shop: 'Chemist Warehouse',
    domain: 'chemistwarehouse.com.au',
    buildUrl: (q) => `https://www.chemistwarehouse.com.au/search?searchtext=${q}`
  },
  {
    key: 'therejectshop',
    shop: 'The Reject Shop',
    domain: 'rejectshop.com.au',
    buildUrl: (q) => `https://www.rejectshop.com.au/search?q=${q}`
  },
  {
    key: 'priceline',
    shop: 'Priceline',
    domain: 'priceline.com.au',
    buildUrl: (q) => `https://www.priceline.com.au/search?text=${q}`
  },
  {
    key: 'bunnings',
    shop: 'Bunnings',
    domain: 'bunnings.com.au',
    buildUrl: (q) => `https://www.bunnings.com.au/search/products?q=${q}`
  },
  {
    key: 'jbhifi',
    shop: 'JB Hi-Fi',
    domain: 'jbhifi.com.au',
    buildUrl: (q) => `https://www.jbhifi.com.au/search?query=${q}`
  }
];

/**
 * Build direct search links for supported Australian shops that are not currently paused.
 */
export function buildDirectShopSearchLinks(
  query: string,
  entries?: readonly PausedShopEntry[]
): DirectShopSearchLink[] {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const encoded = encodeURIComponent(trimmed);
  return DIRECT_SHOP_SEARCHES.filter(
    (item) => !isShopPaused(item.key, entries) && !isShopPaused(item.shop, entries)
  ).map((item) => ({
    key: item.key,
    shop: item.shop,
    domain: item.domain,
    href: item.buildUrl(encoded)
  }));
}

export type PastedTrackUrl = {
  url: string;
  retailer: string | null;
  supported: boolean;
  paused: boolean;
  trackHref: string;
};

/**
 * Recognise when a shopper pastes a product URL directly into the search bar,
 * so we can offer a one-click path to track it instead of searching Google Shopping for a URL.
 */
export function parsePastedTrackUrl(
  raw: string,
  entries?: readonly PausedShopEntry[]
): PastedTrackUrl | null {
  const trimmed = raw.trim();
  if (!/^https?:\/\//i.test(trimmed) || /\s/.test(trimmed)) return null;
  const cleaned = cleanHttpUrl(trimmed);
  if (!cleaned || !isValidHttpUrl(cleaned)) return null;
  const retailer = detectRetailer(cleaned) || null;
  const paused = isShopPaused(cleaned, entries) || (retailer ? isShopPaused(retailer, entries) : false);
  const supported = hasCrawlerSupport(cleaned);
  return {
    url: cleaned,
    retailer,
    supported,
    paused,
    trackHref: `/track?url=${encodeURIComponent(cleaned)}`
  };
}

/**
 * True when shop search results are mostly untrackable (fewer than half are
 * supported, non-paused shops), so we should surface direct supported-shop search links.
 */
export function areShopHitsMostlyUntrackable(
  hits: readonly { supported?: boolean; shop: string; url?: string | null }[],
  entries?: readonly PausedShopEntry[]
): boolean {
  if (hits.length === 0) return false;
  const trackableActive = hits.filter(
    (hit) => Boolean(hit.supported) && !isShopPaused(hit.url || hit.shop, entries)
  ).length;
  return trackableActive === 0 || trackableActive * 2 < hits.length;
}
