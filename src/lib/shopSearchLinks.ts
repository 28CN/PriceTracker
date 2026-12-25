import { isShopPaused, type PausedShopEntry } from './pausedShops';
import { cleanHttpUrl } from './productUrl';
import { detectRetailer, hasCrawlerSupport, isValidHttpUrl, retailerKey } from './retailer';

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
    key: 'toyworld',
    shop: 'Toyworld',
    domain: 'toyworld.com.au',
    buildUrl: (q) => `https://www.toyworld.com.au/search?q=${q}`
  },
  {
    key: 'jbhifi',
    shop: 'JB Hi-Fi',
    domain: 'jbhifi.com.au',
    buildUrl: (q) => `https://www.jbhifi.com.au/search?query=${q}`
  }
];

const QUERY_SHOP_PRIORITY: readonly { pattern: RegExp; keys: readonly string[] }[] = [
  {
    pattern: /\b(hot\s*wheels?|matchbox|lego|barbie|nerf|bluey|pokemon|plush|toy|toys|doll|puzzle|board\s*game)\b/i,
    keys: ['kmart', 'target', 'toyworld', 'therejectshop', 'coles']
  },
  {
    pattern: /\b(napp(?:y|ies)|diaper|wipe|wipes|formula|baby|panadol|nurofen|vitamin|shampoo|toothpaste|sunscreen|deodorant|skincare|medicine|pharmacy)\b/i,
    keys: ['coles', 'chemistwarehouse', 'priceline', 'kmart', 'target', 'therejectshop']
  },
  {
    pattern: /\b(drill|makita|dewalt|ryobi|hose|mulch|soil|paint|hammer|screw|garden|lawn|plant|tool|hardware|bunnings)\b/i,
    keys: ['bunnings', 'kmart', 'target']
  },
  {
    pattern: /\b(cola|coke|pepsi|spinach|ice\s*cream|milk|bread|cheese|butter|coffee|tea|chips|chocolate|pasta|rice|cereal|yoghurt|yogurt|fruit|apple|banana|chicken|beef|snack|drink|juice|water)\b/i,
    keys: ['coles', 'therejectshop', 'kmart', 'target', 'chemistwarehouse']
  }
];

function shopPriorityForQuery(query: string): readonly string[] | null {
  for (const rule of QUERY_SHOP_PRIORITY) {
    if (rule.pattern.test(query)) return rule.keys;
  }
  return null;
}

const DIRECT_SHOP_SEARCH_BY_KEY = new Map<string, ShopSearchTemplate>(
  DIRECT_SHOP_SEARCHES.map((entry) => [entry.key, entry] as const)
);

/**
 * Build a direct search link for one specific known shop (including paused shops
 * such as Woolworths or Big W so callers can present them explicitly as paused search links).
 */
export function buildShopSearchLinkForShop(
  shopKeyOrName: string,
  query: string
): DirectShopSearchLink | null {
  const trimmed = query.trim();
  const rawShop = shopKeyOrName.trim();
  if (!trimmed || !rawShop) return null;

  const key =
    retailerKey(rawShop) ||
    rawShop.toLowerCase().replace(/^the\s+/, '').replace(/[^a-z0-9]+/g, '');
  const template = DIRECT_SHOP_SEARCH_BY_KEY.get(key);
  if (!template) return null;

  return {
    key: template.key,
    shop: template.shop,
    domain: template.domain,
    href: template.buildUrl(encodeURIComponent(trimmed))
  };
}

/**
 * Build direct search links for supported Australian shops that are not currently paused,
 * ordered with the most relevant shops first for the query.
 */
export function buildDirectShopSearchLinks(
  query: string,
  entries?: readonly PausedShopEntry[]
): DirectShopSearchLink[] {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const encoded = encodeURIComponent(trimmed);
  const active = DIRECT_SHOP_SEARCHES.filter(
    (item) => !isShopPaused(item.key, entries) && !isShopPaused(item.shop, entries)
  );
  const priority = shopPriorityForQuery(trimmed);
  const ordered = priority
    ? [...active].sort((a, b) => {
        const ia = priority.indexOf(a.key);
        const ib = priority.indexOf(b.key);
        const ra = ia === -1 ? priority.length : ia;
        const rb = ib === -1 ? priority.length : ib;
        return ra - rb;
      })
    : active;

  return ordered.map((item) => ({
    key: item.key,
    shop: item.shop,
    domain: item.domain,
    href: item.buildUrl(encoded)
  }));
}

export type PartitionedShopHits<T extends { supported?: boolean; shop: string; url?: string | null }> = {
  /** Active supported shops where PriceTracker can track prices now. */
  supported: T[];
  /** Supported shops whose automated price checks are currently paused (e.g. Woolworths, Big W). */
  paused: T[];
  /** Shops without an automated crawler yet. */
  other: T[];
};

/**
 * Partition shop search results into active supported shops, paused supported shops,
 * and other shops so supported shops are never grouped under "Other shops".
 */
export function partitionShopHits<T extends { supported?: boolean; shop: string; url?: string | null }>(
  hits: readonly T[],
  entries?: readonly PausedShopEntry[]
): PartitionedShopHits<T> {
  const supported: T[] = [];
  const paused: T[] = [];
  const other: T[] = [];

  for (const hit of hits) {
    if (hit.supported) {
      if (isShopPaused(hit.url || hit.shop, entries)) {
        paused.push(hit);
      } else {
        supported.push(hit);
      }
    } else {
      other.push(hit);
    }
  }

  return { supported, paused, other };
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
