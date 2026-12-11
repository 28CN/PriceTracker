import { cleanHttpUrl, firstUrlIn } from '@/lib/productUrl';
import { detectRetailer, isValidHttpUrl, retailerKey } from '@/lib/retailer';
import {
  compactSearchText,
  foldSingular,
  normalizeSearchText,
  prepareQuery,
  rankSearchItems
} from '@/lib/searchMatch';
import { cleanSharedTitle } from '@/lib/sharedLink';

export type TrackFrom = 'ext';

export type TrackParams = {
  url?: string | string[] | null;
  title?: string | string[] | null;
  text?: string | string[] | null;
  image?: string | string[] | null;
  price?: string | string[] | null;
  from?: string | string[] | null;
};

export type TrackCandidateLink = {
  id?: string;
  url: string;
  retailer: string;
  imageUrl?: string | null;
};

export type TrackCandidate = {
  id: string;
  name: string;
  imageUrl: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  links: TrackCandidateLink[];
};

export type RankedTrackCandidate = {
  product: TrackCandidate;
  suggested: boolean;
};

const MAX_PARAM_CHARS = 2000;
const MAX_TITLE_CHARS = 500;
const MAX_PRICE_CHARS = 32;
const MAX_RESULTS = 30;

const SUGGESTION_IGNORED_WORDS = new Set([
  // Common English stop words
  'the',
  'a',
  'an',
  'and',
  'or',
  'of',
  'for',
  'with',
  'in',
  'on',
  'to',
  'by',
  'at',
  'from',
  'as',
  'is',
  'it',
  'this',
  'that',
  'your',
  'my',
  'new',
  'buy',
  'online',
  'shop',
  'store',
  'australia',
  'au',
  'via',
  // Shop words (singular-folded forms included)
  'kmart',
  'target',
  'big',
  'w',
  'bigw',
  'cole',
  'coles',
  'woolworth',
  'woolworths',
  'wooly',
  'woolies',
  'bunning',
  'bunnings',
  'toymate',
  'toyworld',
  'reject',
  'amazon',
  'ebay',
  'myer',
  'david',
  'jone',
  'jones',
  'catch',
  'chemist',
  'warehouse',
  'priceline',
  'terry',
  'white',
  'chemmart',
  'repco',
  'supercheap',
  'auto',
  'autobarn',
  'best',
  'less',
  'toysru',
  'toysrus',
  'jb',
  'hi',
  'fi',
  'hifi',
  'chrome',
  'safari'
]);

const SHOP_ALIASES: readonly [string, string][] = [
  ['woolworths', 'woolies'],
  ['woolies', 'woolworths'],
  ['bigw', 'big w'],
  ['jbhifi', 'jb'],
  ['jbhifi', 'jb hi-fi'],
  ['chemistwarehouse', 'chemist']
];

function oneParam(value: string | string[] | null | undefined, max = MAX_PARAM_CHARS): string {
  const raw = Array.isArray(value) ? value[0] : value;
  if (typeof raw !== 'string') return '';
  return raw.slice(0, max).trim();
}

function extractFromField(raw: string): string | null {
  if (!raw) return null;
  // Direct http(s) URL (with optional trailing punctuation from share text)
  const stripped = raw.replace(/[),.;!?]+$/, '');
  if (/^https?:\/\/\S+$/i.test(stripped)) {
    return cleanHttpUrl(stripped);
  }
  return firstUrlIn(raw);
}

/**
 * Extracts the first valid http(s) URL from shared params.
 * Prefers `url`, then `text` (Android Share puts the link inside text), then `title`.
 * Rejects non-http(s) schemes (javascript:, data:, chrome:, etc.) and strips tracking params.
 */
export function extractTrackUrl(params: {
  url?: string | string[] | null;
  text?: string | string[] | null;
  title?: string | string[] | null;
}): string | null {
  const rawUrl = oneParam(params.url, MAX_PARAM_CHARS);
  const text = oneParam(params.text, MAX_PARAM_CHARS);
  const title = oneParam(params.title, MAX_PARAM_CHARS);

  return extractFromField(rawUrl) || extractFromField(text) || extractFromField(title) || null;
}

/**
 * Cleans the page title for a new product name, falling back to `text` without the URL.
 */
const BOT_CHECK_TITLE =
  /^(just a moment|attention required|access denied|robot check|are you a human|security check|verify you are human|checking your browser|please wait|403 forbidden|error)\b/i;

/** Titles that are only the shop, or a bot check, say nothing about the product. */
function usableTitle(title: string): boolean {
  if (!title) return false;
  if (BOT_CHECK_TITLE.test(title)) return false;
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(title)) return false;
  return true;
}

const SLUG_SKIP = new Set(['product', 'products', 'p', 'pd', 'dp', 'gp', 'buy', 'shop', 'item', 'itm', 'au', 'en']);
const SLUG_SMALL_WORDS = new Set(['and', 'with', 'for', 'of', 'the', 'in', 'to', 'by', 'on']);

/**
 * A name from the product address: /product/hot-wheels-speedway-hauler-42978220/
 * gives "Hot Wheels Speedway Hauler". Trailing product numbers are dropped.
 */
export function nameFromUrlSlug(rawUrl: string): string {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return '';
  }
  const parts = url.pathname.split('/').filter(Boolean).map((part) => {
    try {
      return decodeURIComponent(part);
    } catch {
      return part;
    }
  });
  const candidates = parts
    .filter((part) => !SLUG_SKIP.has(part.toLowerCase()))
    .map((part) => part.replace(/\.(html?|aspx?|php)$/i, ''))
    .filter((part) => /[a-z]/i.test(part) && /[-_]/.test(part));
  if (candidates.length === 0) return '';
  // The most descriptive segment, usually the last one with words in it.
  const slug = candidates.sort((a, b) => b.split(/[-_]/).length - a.split(/[-_]/).length)[0];
  let words = slug.split(/[-_+]+/).filter(Boolean);
  while (words.length > 1 && /^\d{4,}$/.test(words[words.length - 1])) words = words.slice(0, -1);
  if (words.length > 0 && /^p?\d{5,}$/i.test(words[words.length - 1])) words = words.slice(0, -1);
  if (words.filter((w) => /[a-z]/i.test(w)).length < 2) return '';
  return words
    .map((word, index) => {
      const lower = word.toLowerCase();
      if (index > 0 && SLUG_SMALL_WORDS.has(lower)) return lower;
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ')
    .slice(0, 120)
    .trim();
}

export function suggestedName(params: {
  title?: string | string[] | null;
  text?: string | string[] | null;
  url?: string | string[] | null;
}): string {
  const rawTitle = oneParam(params.title, MAX_PARAM_CHARS);
  const rawText = oneParam(params.text, MAX_PARAM_CHARS);

  const titleWithoutUrl = rawTitle.replace(/https?:\/\/[^\s<>"']+/gi, '').trim();
  const fromTitle = cleanSharedTitle(titleWithoutUrl);
  if (usableTitle(fromTitle)) return fromTitle;

  const textWithoutUrl = rawText
    .replace(/https?:\/\/[^\s<>"']+/gi, '')
    .replace(/\s+via\s+[a-z][a-z0-9 .-]{1,24}$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  const fromText = cleanSharedTitle(textWithoutUrl);
  if (usableTitle(fromText)) return fromText;

  const url = extractTrackUrl(params);
  return url ? nameFromUrlSlug(url) : '';
}

/** Validates an optional https image URL from query params. */
export function parseTrackImage(raw: string | string[] | null | undefined): string | null {
  const value = oneParam(raw, MAX_PARAM_CHARS);
  if (!value) return null;
  if (!/^https:\/\//i.test(value)) return null;
  return isValidHttpUrl(value) ? value : null;
}

/** Parses an optional positive price number from query params. */
export function parseTrackPrice(raw: string | string[] | null | undefined): number | null {
  const value = oneParam(raw, MAX_PRICE_CHARS);
  if (!value) return null;
  const cleaned = value.replace(/^\s*(?:AU|A)?\$\s*/i, '').replace(/,/g, '').trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(cleaned)) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0 || num > 1_000_000) return null;
  return num;
}

/** Keeps only the recognized popup source ('ext'), rejecting all other values. */
export function parseTrackFrom(raw: string | string[] | null | undefined): TrackFrom | null {
  const value = oneParam(raw, 16);
  return value === 'ext' ? 'ext' : null;
}

/** Keeps only the track params (each capped), so /login?next=… returns to the picker cleanly. */
export function trackPathFor(params: TrackParams): string {
  const query = new URLSearchParams();
  const limits: readonly [Exclude<keyof TrackParams, 'from'>, number][] = [
    ['url', MAX_PARAM_CHARS],
    ['title', MAX_TITLE_CHARS],
    ['text', MAX_PARAM_CHARS],
    ['image', MAX_PARAM_CHARS],
    ['price', MAX_PRICE_CHARS]
  ];
  for (const [key, max] of limits) {
    const value = oneParam(params[key], max);
    if (value) query.set(key, value);
  }
  const from = parseTrackFrom(params.from);
  if (from) query.set('from', from);
  const qs = query.toString();
  return qs ? `/track?${qs}` : '/track';
}

function meaningfulTokens(raw: string): Set<string> {
  const norm = normalizeSearchText(raw);
  if (!norm) return new Set();
  const out = new Set<string>();
  for (const rawToken of norm.split(' ')) {
    const folded = foldSingular(rawToken);
    if (!folded || SUGGESTION_IGNORED_WORDS.has(rawToken) || SUGGESTION_IGNORED_WORDS.has(folded)) {
      continue;
    }
    out.add(folded);
  }
  return out;
}

function overlapScore(pageTokens: ReadonlySet<string>, productName: string): number {
  if (pageTokens.size < 2) return 0;
  const prodTokens = meaningfulTokens(productName);
  const minSize = Math.min(pageTokens.size, prodTokens.size);
  if (minSize < 2) return 0;

  let shared = 0;
  for (const token of pageTokens) {
    if (prodTokens.has(token)) shared += 1;
  }
  if (shared < 2) return 0;
  const ratio = shared / minSize;
  return ratio >= 0.6 ? ratio : 0;
}

function timestampMs(product: TrackCandidate): number | null {
  const raw = product.createdAt ?? product.updatedAt;
  if (!raw) return null;
  const ms = Date.parse(raw);
  return Number.isNaN(ms) ? null : ms;
}

function compareRecency(
  a: { product: TrackCandidate; index: number },
  b: { product: TrackCandidate; index: number }
): number {
  const ta = timestampMs(a.product);
  const tb = timestampMs(b.product);
  if (ta !== null && tb !== null && ta !== tb) return tb - ta;
  if (ta !== null && tb === null) return -1;
  if (ta === null && tb !== null) return 1;
  return a.index - b.index;
}

function shopNamesFor(product: TrackCandidate): string[] {
  const names: string[] = [];
  for (const link of product.links) {
    const shop = (link.retailer || detectRetailer(link.url)).trim();
    if (!shop) continue;
    if (!names.includes(shop)) names.push(shop);
    const compact = compactSearchText(shop);
    for (const [key, alias] of SHOP_ALIASES) {
      if ((compact === key || compact.startsWith(key)) && !names.includes(alias)) {
        names.push(alias);
      }
    }
  }
  return names;
}

/**
 * Ranks existing products for the "Add to existing" picker.
 * - Empty query: suggested close name matches first, then most recently added/updated.
 * - Non-empty query: filtered and ranked via searchMatch (exact > prefix > fuzzy, name > shop),
 *   matching product names and link retailer names.
 * Capped at 30 results.
 */
export function rankProductsForLink(
  products: readonly TrackCandidate[],
  options: { query?: string; url?: string | null; name?: string | null }
): RankedTrackCandidate[] {
  if (products.length === 0) return [];

  const pageTokens = meaningfulTokens(options.name || '');
  const query = options.query?.trim() || '';

  if (query && prepareQuery(query)) {
    const ranked = rankSearchItems(
      query,
      products,
      (product) => ({
        name: product.name,
        shops: shopNamesFor(product)
      }),
      MAX_RESULTS
    );
    return ranked.map(({ item }) => ({
      product: item,
      suggested: overlapScore(pageTokens, item.name) > 0
    }));
  }

  const annotated = products.map((product, index) => ({
    product,
    index,
    overlap: overlapScore(pageTokens, product.name)
  }));

  annotated.sort((a, b) => {
    const aSuggested = a.overlap > 0;
    const bSuggested = b.overlap > 0;
    if (aSuggested !== bSuggested) return aSuggested ? -1 : 1;
    if (aSuggested && bSuggested && a.overlap !== b.overlap) return b.overlap - a.overlap;
    return compareRecency(a, b);
  });

  return annotated.slice(0, MAX_RESULTS).map(({ product, overlap }) => ({
    product,
    suggested: overlap > 0
  }));
}

/** Finds an existing product that already has a link matching `url` (after cleanHttpUrl). */
export function findExisting(
  products: readonly TrackCandidate[],
  url: string | null | undefined
): TrackCandidate | null {
  if (!url) return null;
  const cleaned = cleanHttpUrl(url);
  if (!cleaned) return null;
  return (
    products.find((product) => product.links.some((link) => cleanHttpUrl(link.url) === cleaned)) ??
    null
  );
}

/**
 * Returns the product's existing link from the same shop (matched via retailerKey),
 * so the picker can show a gentle non-blocking warning.
 */
export function sameShopLink(
  product: TrackCandidate,
  url: string | null | undefined
): TrackCandidateLink | null {
  if (!url) return null;
  const targetKey = retailerKey(url);
  if (!targetKey) return null;
  return (
    product.links.find((link) => {
      const linkKey = retailerKey(link.url) || retailerKey(link.retailer);
      return linkKey === targetKey;
    }) ?? null
  );
}
