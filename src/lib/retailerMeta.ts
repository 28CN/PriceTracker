export type RetailerEntry = {
  match: RegExp;
  name: string;
  /** Canonical CSS token slug (matches --shop-<key> in globals.css). */
  key: string;
  /** Hostname used for favicon lookup (no www). */
  domain: string;
};

const RETAILERS: RetailerEntry[] = [
  { match: /(^|\.)kmart\.com\.au$/, name: 'Kmart', key: 'kmart', domain: 'kmart.com.au' },
  { match: /(^|\.)target\.com\.au$/, name: 'Target', key: 'target', domain: 'target.com.au' },
  { match: /(^|\.)bigw\.com\.au$/, name: 'Big W', key: 'bigw', domain: 'bigw.com.au' },
  { match: /(^|\.)coles\.com\.au$/, name: 'Coles', key: 'coles', domain: 'coles.com.au' },
  { match: /(^|\.)woolworths\.com\.au$/, name: 'Woolworths', key: 'woolworths', domain: 'woolworths.com.au' },
  { match: /(^|\.)therejectshop\.com\.au$/, name: 'The Reject Shop', key: 'therejectshop', domain: 'therejectshop.com.au' },
  { match: /(^|\.)rejectshop\.com\.au$/, name: 'The Reject Shop', key: 'therejectshop', domain: 'therejectshop.com.au' },
  { match: /(^|\.)amazon\.com\.au$/, name: 'Amazon AU', key: 'amazon', domain: 'amazon.com.au' },
  { match: /(^|\.)ebay\.com\.au$/, name: 'eBay AU', key: 'ebay', domain: 'ebay.com.au' },
  { match: /(^|\.)myer\.com\.au$/, name: 'Myer', key: 'myer', domain: 'myer.com.au' },
  { match: /(^|\.)davidjones\.com$/, name: 'David Jones', key: 'davidjones', domain: 'davidjones.com' },
  { match: /(^|\.)catch\.com\.au$/, name: 'Catch', key: 'catch', domain: 'catch.com.au' },
  { match: /(^|\.)toysrus\.com\.au$/, name: 'Toys R Us', key: 'toysrus', domain: 'toysrus.com.au' },
  { match: /(^|\.)toymate\.com\.au$/, name: 'Toymate', key: 'toymate', domain: 'toymate.com.au' },
  { match: /(^|\.)toyworld\.com\.au$/, name: 'Toyworld', key: 'toyworld', domain: 'toyworld.com.au' },
  { match: /(^|\.)toyworld\.co\.nz$/, name: 'Toyworld', key: 'toyworld', domain: 'toyworld.com.au' },
  { match: /(^|\.)bunnings\.com\.au$/, name: 'Bunnings', key: 'bunnings', domain: 'bunnings.com.au' },
  { match: /(^|\.)bestandless\.com\.au$/, name: 'Best & Less', key: 'bestandless', domain: 'bestandless.com.au' },
  { match: /(^|\.)chemistwarehouse\.com\.au$/, name: 'Chemist Warehouse', key: 'chemistwarehouse', domain: 'chemistwarehouse.com.au' },
  { match: /(^|\.)priceline\.com\.au$/, name: 'Priceline', key: 'priceline', domain: 'priceline.com.au' },
  { match: /(^|\.)terrywhitechemmart\.com\.au$/, name: 'Terry White', key: 'terrywhite', domain: 'terrywhitechemmart.com.au' },
  { match: /(^|\.)repco\.com\.au$/, name: 'Repco', key: 'repco', domain: 'repco.com.au' },
  { match: /(^|\.)supercheapauto\.com\.au$/, name: 'Supercheap Auto', key: 'supercheapauto', domain: 'supercheapauto.com.au' },
  { match: /(^|\.)autobarn\.com\.au$/, name: 'Autobarn', key: 'autobarn', domain: 'autobarn.com.au' },
  // Named here so links show the shop's own name. Not in DEDICATED_RETAILER_DOMAINS,
  // so this does not claim a price crawler for them.
  { match: /(^|\.)jbhifi\.com\.au$/, name: 'JB Hi-Fi', key: 'jbhifi', domain: 'jbhifi.com.au' },
  { match: /(^|\.)officeworks\.com\.au$/, name: 'Officeworks', key: 'officeworks', domain: 'officeworks.com.au' },
  { match: /(^|\.)harveynorman\.com\.au$/, name: 'Harvey Norman', key: 'harveynorman', domain: 'harveynorman.com.au' },
  { match: /(^|\.)thegoodguys\.com\.au$/, name: 'The Good Guys', key: 'thegoodguys', domain: 'thegoodguys.com.au' },
  { match: /(^|\.)danmurphys\.com\.au$/, name: "Dan Murphy's", key: 'danmurphys', domain: 'danmurphys.com.au' },
  { match: /(^|\.)petbarn\.com\.au$/, name: 'Petbarn', key: 'petbarn', domain: 'petbarn.com.au' },
  { match: /(^|\.)amazon\.com$/, name: 'Amazon', key: 'amazonus', domain: 'amazon.com' }
];

const DEDICATED_RETAILER_DOMAINS = new Set([
  'kmart.com.au',
  'target.com.au',
  'bigw.com.au',
  'coles.com.au',
  'woolworths.com.au',
  'therejectshop.com.au',
  'toysrus.com.au',
  'toymate.com.au',
  'toyworld.com.au',
  'bunnings.com.au',
  'bestandless.com.au',
  'chemistwarehouse.com.au',
  'priceline.com.au',
  'terrywhitechemmart.com.au',
  'repco.com.au',
  'supercheapauto.com.au',
  'autobarn.com.au'
]);

export const SUPPORTED_RETAILERS = Array.from(
  new Map(RETAILERS.map(({ name, domain }) => [domain, { name, domain }])).values()
).filter(({ domain }) => DEDICATED_RETAILER_DOMAINS.has(domain));

/** Local files in /public/retailers, used when the live favicon is missing or tiny. */
const LOCAL_LOGOS: Record<string, string> = {
  'therejectshop.com.au': '/retailers/reject-shop.png',
  'rejectshop.com.au': '/retailers/reject-shop.png',
  'the reject shop': '/retailers/reject-shop.png',
  'reject shop': '/retailers/reject-shop.png'
};

function normalisedName(value: string): string {
  return value.toLowerCase().replace(/^the\s+/, '').replace(/[^a-z0-9]+/g, '');
}

function findRetailer(hostname: string): RetailerEntry | null {
  const host = hostname.replace(/^www\./, '');
  for (const entry of RETAILERS) {
    if (entry.match.test(host) || entry.match.test(hostname)) {
      return entry;
    }
  }
  return null;
}

// Guess a friendly shop name from a URL so nobody has to type it in by hand.
export function detectRetailer(rawUrl: string): string {
  let hostname: string;
  try {
    hostname = new URL(rawUrl.trim()).hostname.toLowerCase();
  } catch {
    return '';
  }

  const known = findRetailer(hostname);
  if (known) {
    return known.name;
  }

  const bare = hostname.replace(/^www\./, '').split('.')[0];
  return bare ? bare.charAt(0).toUpperCase() + bare.slice(1) : '';
}

function resolveDomain(retailerOrUrl: string): string | null {
  const raw = retailerOrUrl.trim();
  if (!raw) {
    return null;
  }

  let domain: string | null = null;

  try {
    if (/^https?:\/\//i.test(raw)) {
      domain = new URL(raw).hostname.replace(/^www\./, '');
    }
  } catch {
    domain = null;
  }

  if (!domain) {
    const byName = RETAILERS.find(
      (entry) => normalisedName(entry.name) === normalisedName(raw)
    );
    return byName?.domain ?? null;
  }

  return findRetailer(domain)?.domain ?? domain;
}

/** True when this shop has a dedicated crawler path, not merely a logo. */
export function hasCrawlerSupport(retailerOrUrl: string): boolean {
  const raw = retailerOrUrl.trim();
  if (!raw) {
    return false;
  }

  try {
    if (/^https?:\/\//i.test(raw)) {
      const hostname = new URL(raw).hostname.toLowerCase();
      const retailer = findRetailer(hostname);
      return retailer ? DEDICATED_RETAILER_DOMAINS.has(retailer.domain) : false;
    }
  } catch {
    // Fall through to a name match.
  }

  const needle = normalisedName(raw);
  return RETAILERS.some(
    (entry) =>
      normalisedName(entry.name) === needle &&
      DEDICATED_RETAILER_DOMAINS.has(entry.domain)
  );
}

export type RetailerLogoSource = {
  src: string;
  local: boolean;
};

/** Local file when we have one, otherwise the shop favicon. */
export function retailerLogoSource(retailerOrUrl: string): RetailerLogoSource | null {
  const raw = retailerOrUrl.trim();
  const localByName = LOCAL_LOGOS[raw.toLowerCase()];
  if (localByName) {
    return { src: localByName, local: true };
  }

  const localByAlias = Object.entries(LOCAL_LOGOS).find(
    ([key]) => normalisedName(key) === normalisedName(raw)
  );
  if (localByAlias) {
    return { src: localByAlias[1], local: true };
  }

  const domain = resolveDomain(raw);
  if (!domain) {
    return null;
  }

  const localByDomain = LOCAL_LOGOS[domain];
  if (localByDomain) {
    return { src: localByDomain, local: true };
  }

  return {
    src: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`,
    local: false
  };
}

/**
 * The name to show for a saved link. Links saved before a shop was listed got a
 * name guessed from the domain ("Jbhifi"), so a known shop's own name wins when
 * the saved name is empty or is just that guess. A name someone typed is kept.
 */
export function shopDisplayName(retailer: string | null | undefined, url: string | null | undefined): string {
  const saved = (retailer ?? '').trim();
  const link = (url ?? '').trim();
  let guessed = '';
  let known = '';
  if (link) {
    try {
      const host = new URL(link).hostname.toLowerCase();
      known = findRetailer(host)?.name ?? '';
      const bare = host.replace(/^www\./, '').split('.')[0];
      guessed = bare ? bare.charAt(0).toUpperCase() + bare.slice(1) : '';
    } catch {
      // Not a URL; fall back to the saved name.
    }
  }
  if (known && (!saved || saved === guessed || saved.toLowerCase() === 'unknown shop')) return known;
  return saved || known || guessed;
}

/** Canonical slug for per-shop CSS colour tokens, or null for unknown shops. */
export function retailerKey(retailerOrUrl: string | null | undefined): string | null {
  const raw = (retailerOrUrl ?? '').trim();
  if (!raw) return null;

  try {
    if (/^https?:\/\//i.test(raw)) {
      const hostname = new URL(raw).hostname.toLowerCase();
      const match = findRetailer(hostname);
      if (match) return match.key;
    }
  } catch {
    // Fall through to name match.
  }

  const needle = normalisedName(raw);
  const byName = RETAILERS.find((entry) => normalisedName(entry.name) === needle);
  return byName?.key ?? null;
}
