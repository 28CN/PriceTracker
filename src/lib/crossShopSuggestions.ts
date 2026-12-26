import type { CatalogueItem } from '@/lib/catalogue';
import { isLinkPaused, isShopPaused, type PausedShopEntry } from '@/lib/pausedShops';
import { normaliseShopKey } from '@/lib/pickAttach';
import { isSupportedShopHit, type ShopHit } from '@/lib/productSearch';
import { cleanHttpUrl, isTrackableSearchUrl, looksLikeProductPage } from '@/lib/productUrl';
import { hasCrawlerSupport, isValidHttpUrl } from '@/lib/retailer';
import { shopDisplayName } from '@/lib/retailerMeta';
import { foldSingular, isNearIdenticalName, normalizeSearchText } from '@/lib/searchMatch';
import { cleanSharedTitle } from '@/lib/sharedLink';
import { buildShopSearchLinkForShop } from '@/lib/shopSearchLinks';
import { nameFromUrlSlug } from '@/lib/trackLink';

export type CrossShopMode = 'paste' | 'added';

export type CrossShopInputLink = {
  url?: string | null;
  retailer?: string | null;
};

export type CrossShopOwnProduct = {
  id: string;
  name: string;
  links: readonly {
    url: string;
    retailer: string;
    price?: number | null;
  }[];
};

export type CrossShopSuggestionSource =
  | 'catalogue'
  | 'own'
  | 'cache'
  | 'kmart'
  | 'search_link';

export type CrossShopSuggestionKind = 'trackable' | 'existing' | 'search' | 'paused';

export type CrossShopSuggestion = {
  id: string;
  shopKey: string;
  shop: string;
  title: string;
  kind: CrossShopSuggestionKind;
  url: string;
  /** Shown only for active trackable/existing matches; always null for paused shops and search links. */
  price: number | null;
  source: CrossShopSuggestionSource;
  /** Set when `kind === 'existing'` (matched on one of the user's own products). */
  existingProductId?: string;
  existingProductName?: string;
};

export type CrossShopSuggestionsResult = {
  query: string;
  hasDirectMatch: boolean;
  suggestions: CrossShopSuggestion[];
};

export type CrossShopMatchInput = {
  mode: CrossShopMode;
  name?: string | null;
  links?: readonly CrossShopInputLink[];
  catalogueItems?: readonly CatalogueItem[];
  cachedHits?: readonly ShopHit[];
  ownProducts?: readonly CrossShopOwnProduct[];
  kmartHits?: readonly ShopHit[];
  pausedShops?: readonly PausedShopEntry[];
  excludeProductId?: string | null;
};

const MAX_SUGGESTIONS = 5;
const MIN_MATCH_SCORE = 75;

const IGNORED_TITLE_WORDS = new Set([
  // Common filler / stop words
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
  'each',
  'assorted',
  'assortment',
  'asst',
  'style',
  'styles',
  'vary',
  'buy',
  'online',
  'au',
  'australia',
  'product',
  'pack',
  'pk',
  'ml',
  'l',
  'g',
  'kg',
  // Shop words (singular-folded forms included)
  'coles',
  'cole',
  'woolworths',
  'woolworth',
  'woolies',
  'wooly',
  'kmart',
  'target',
  'big',
  'w',
  'bigw',
  'reject',
  'shop',
  'toyworld',
  'toymate',
  'bunnings',
  'bunning',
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
  'jbhifi',
  'jb',
  'hi',
  'fi',
  'amazon',
  'ebay',
  'myer'
]);

/**
 * Accessory/appliance words that must not cross-match against food or consumables
 * (e.g. "Bulla Vanilla Ice Cream 2L" must never match "Multi Ice Cream Maker" or "Ice Cream Scoop").
 */
const ACCESSORY_WORDS = new Set([
  'maker',
  'scoop',
  'bowl',
  'machine',
  'churn',
  'squishy',
  'storage',
  'container',
  'holder',
  'cover',
  'case',
  'book',
  'costume',
  'shirt',
  'mug',
  'cup',
  'plate',
  'tray',
  'rack',
  'stand'
]);

const PEER_SHOP_RULES: readonly { pattern: RegExp; keys: readonly string[] }[] = [
  {
    pattern: /\b(ice\s*cream|gelato|sorbet|milk|bread|cheese|butter|yoghurt|yogurt|spinach|lettuce|avocado|fruit|apple|banana|chicken|beef|pork|salmon|frozen\s+peas|frozen\s+berries|frozen\s+pizza|frozen)\b/i,
    keys: ['coles', 'woolworths']
  },
  {
    pattern: /\b(napp(?:y|ies)|diaper|wipe|wipes|formula|baby|panadol|nurofen|vitamin|shampoo|conditioner|toothpaste|sunscreen|deodorant|skincare|moisturiser|moisturizer|hand\s*wash|body\s*wash|medicine|pharmacy)\b/i,
    keys: ['coles', 'chemistwarehouse', 'priceline', 'kmart', 'target', 'therejectshop', 'woolworths']
  },
  {
    pattern: /\b(hot\s*wheels?|matchbox|lego|barbie|nerf|bluey|pokemon|plush|toy|toys|doll|puzzle|board\s*game)\b/i,
    keys: ['kmart', 'target', 'toyworld', 'therejectshop', 'coles', 'bigw']
  },
  {
    pattern: /\b(drill|makita|dewalt|ryobi|hose|mulch|soil|paint|hammer|screw|garden|lawn|plant|tool|hardware)\b/i,
    keys: ['bunnings', 'kmart', 'target']
  },
  {
    pattern: /\b(cola|coke|pepsi|coffee|tea|chips|chocolate|biscuit|cookie|pasta|rice|cereal|snack|drink|juice|water|dishwashing|dishwasher|detergent|laundry|toilet\s*(?:paper|tissue|roll)|paper\s*towel|facial\s*tissue|tissues|cling\s*wrap|bin\s*liner|disinfectant|spray\s*n\s*wipe|air\s*freshener|batter(?:y|ies))\b/i,
    keys: ['coles', 'therejectshop', 'kmart', 'target', 'woolworths']
  },
  {
    pattern: /\b(headphones?|controller|playstation|nintendo|switch|xbox|speaker|charger|keyboard|mouse|ssd)\b/i,
    keys: ['jbhifi', 'kmart', 'target', 'bigw']
  }
];

const KIND_PRIORITY: Record<CrossShopSuggestionKind, number> = {
  trackable: 4,
  existing: 3,
  search: 2,
  paused: 1
};

const SOURCE_PRIORITY: Record<CrossShopSuggestionSource, number> = {
  catalogue: 4,
  kmart: 3,
  cache: 2,
  own: 1,
  search_link: 0
};

type SizeFingerprint = {
  ml: number[];
  g: number[];
  pack: number[];
  codes: string[];
};

type VariantEvidence = {
  metres: number[];
  ml: number[];
  g: number[];
  packs: number[];
  scents: Set<string>;
  brands: Set<string>;
  chipFlavours: Set<string>;
  panteneVariants: Set<string>;
  hasRexona: boolean;
  hasOriginal: boolean;
  hasCotton: boolean;
};

const SCENT_WORDS = new Set([
  'lemon',
  'strawberry',
  'guava',
  'berries',
  'berry',
  'lavender',
  'raspberry',
  'vanilla',
  'citrus',
  'aloe'
]);

const BRAND_CONFLICT_WORDS = new Set(['dettol', 'palmolive']);

const HYPHEN_DECIMAL_RE = /(^|[^0-9.])(\d{1,2})-(\d{1,2})(?=-?(?:ml|l|litres?|g|kg|m)\b)/gi;

function normalizeHyphenDecimals(text: string): string {
  return text.replace(HYPHEN_DECIMAL_RE, '$1$2.$3');
}

function extractVariantEvidenceFromText(
  text: string,
  out: {
    metres: Set<number>;
    ml: Set<number>;
    g: Set<number>;
    packs: Set<number>;
    scents: Set<string>;
    brands: Set<string>;
    chipFlavours: Set<string>;
    panteneVariants: Set<string>;
    hasRexona: boolean;
    hasOriginal: boolean;
    hasCotton: boolean;
  }
): void {
  const lower = text.toLowerCase();
  for (const match of lower.matchAll(/\b(\d+(?:\.\d+)?)\s*m\b/g)) {
    const num = Number(match[1]);
    if (Number.isFinite(num) && num > 0) {
      out.metres.add(num);
    }
  }
  for (const match of lower.matchAll(/\b(\d+(?:\.\d+)?)\s*(ml|litres?|l)\b/g)) {
    const num = Number(match[1]);
    const unit = match[2];
    if (!Number.isFinite(num) || num <= 0) continue;
    out.ml.add(unit === 'ml' ? Math.round(num) : Math.round(num * 1000));
  }
  for (const match of lower.matchAll(/\b(\d+(?:\.\d+)?)\s*(kg|g)\b/g)) {
    const num = Number(match[1]);
    const unit = match[2];
    if (!Number.isFinite(num) || num <= 0) continue;
    out.g.add(unit === 'g' ? Math.round(num) : Math.round(num * 1000));
  }
  for (const match of lower.matchAll(
    /\b(\d{1,4})\s*[-]?\s*(?:packs?|pk|pcs?|rolls?)\b/g
  )) {
    const num = Number(match[1]);
    if (Number.isFinite(num) && num > 0) {
      out.packs.add(num);
    }
  }
  for (const match of lower.matchAll(/[a-z]+/g)) {
    const word = match[0];
    if (SCENT_WORDS.has(word)) {
      out.scents.add(word);
    }
    if (BRAND_CONFLICT_WORDS.has(word)) {
      out.brands.add(word);
    }
  }
  if (/\bsour\s+cream\b/.test(lower)) {
    out.chipFlavours.add('sour_cream');
  }
  if (/\bonion\b/.test(lower)) {
    out.chipFlavours.add('onion');
  }
  if (/\boriginal\b/.test(lower)) {
    out.chipFlavours.add('original');
    out.hasOriginal = true;
  }
  if (/\bsmooth\s+(?:(?:and|&)\s+)?sleek\b/.test(lower)) {
    out.panteneVariants.add('smooth_and_sleek');
  }
  if (/\blong\s+(?:(?:and|&)\s+)?strong\b/.test(lower)) {
    out.panteneVariants.add('long_and_strong');
  }
  if (/\brexona\b/.test(lower)) {
    out.hasRexona = true;
  }
  if (/\bcotton\b/.test(lower)) {
    out.hasCotton = true;
  }
}

function urlVariantText(rawUrl: string): string {
  const cleaned = cleanHttpUrl(rawUrl);
  if (!cleaned) return '';
  try {
    const rawPath = new URL(cleaned).pathname;
    let decodedPath = rawPath;
    try {
      decodedPath = decodeURIComponent(rawPath);
    } catch {
      decodedPath = rawPath;
    }
    return normalizeHyphenDecimals(decodedPath).replace(/[-_/+]+/g, ' ');
  } catch {
    return '';
  }
}

function collectVariantEvidence(texts: readonly (string | null | undefined)[]): VariantEvidence {
  const out = {
    metres: new Set<number>(),
    ml: new Set<number>(),
    g: new Set<number>(),
    packs: new Set<number>(),
    scents: new Set<string>(),
    brands: new Set<string>(),
    chipFlavours: new Set<string>(),
    panteneVariants: new Set<string>(),
    hasRexona: false,
    hasOriginal: false,
    hasCotton: false
  };
  for (const text of texts) {
    if (text) extractVariantEvidenceFromText(text, out);
  }
  return {
    metres: [...out.metres],
    ml: [...out.ml],
    g: [...out.g],
    packs: [...out.packs],
    scents: out.scents,
    brands: out.brands,
    chipFlavours: out.chipFlavours,
    panteneVariants: out.panteneVariants,
    hasRexona: out.hasRexona,
    hasOriginal: out.hasOriginal,
    hasCotton: out.hasCotton
  };
}

function hasNumericOverlap(a: readonly number[], b: readonly number[]): boolean {
  if (a.length === 0 || b.length === 0) return true;
  return a.some((v) => b.includes(v));
}

function hasSetOverlap(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (a.size === 0 || b.size === 0) return true;
  for (const item of a) {
    if (b.has(item)) return true;
  }
  return false;
}

function areVariantsCompatible(source: VariantEvidence, candidate: VariantEvidence): boolean {
  if (source.hasRexona && candidate.hasRexona) {
    const sourceOnlyOriginal = source.hasOriginal && !source.hasCotton;
    const sourceOnlyCotton = source.hasCotton && !source.hasOriginal;
    const candidateOnlyOriginal = candidate.hasOriginal && !candidate.hasCotton;
    const candidateOnlyCotton = candidate.hasCotton && !candidate.hasOriginal;
    if (
      (sourceOnlyOriginal && candidateOnlyCotton) ||
      (sourceOnlyCotton && candidateOnlyOriginal)
    ) {
      return false;
    }
  }

  return (
    hasNumericOverlap(source.metres, candidate.metres) &&
    hasNumericOverlap(source.ml, candidate.ml) &&
    hasNumericOverlap(source.g, candidate.g) &&
    hasNumericOverlap(source.packs, candidate.packs) &&
    hasSetOverlap(source.scents, candidate.scents) &&
    hasSetOverlap(source.brands, candidate.brands) &&
    hasSetOverlap(source.chipFlavours, candidate.chipFlavours) &&
    hasSetOverlap(source.panteneVariants, candidate.panteneVariants)
  );
}

function isHotWheelsBasicCarCandidate(
  candidateUrl: string,
  candidateTitle?: string | null
): boolean {
  const urlText = urlVariantText(candidateUrl).toLowerCase();
  const titleText = (candidateTitle ?? '').toLowerCase();
  const combined = `${urlText} ${titleText}`;
  if (!combined.includes('hot wheels')) return false;
  if (
    urlText.includes('basic car') ||
    titleText.includes('basic car') ||
    titleText.includes('basic-car')
  ) {
    return true;
  }
  return urlText.includes('hot wheels car assorted');
}

function isCandidateUrlVariantCompatible(
  source: VariantEvidence,
  candidateUrl: string,
  candidateSize?: string | null,
  candidateTitle?: string | null
): boolean {
  if (!looksLikeProductPage(candidateUrl)) return true;
  const candidate = collectVariantEvidence([urlVariantText(candidateUrl), candidateSize]);
  if (!areVariantsCompatible(source, candidate)) return false;

  const sourceHasMultiPack = source.packs.some((p) => p > 1);
  const candidateHasMultiPack = candidate.packs.some((p) => p > 1);
  if (
    sourceHasMultiPack &&
    !candidateHasMultiPack &&
    isHotWheelsBasicCarCandidate(candidateUrl, candidateTitle)
  ) {
    return false;
  }

  return true;
}

const SLUG_FILLER_SUFFIX = /\s+\b(?:1\s+each|each|assorted|asst|styles\s+vary)\b$/i;

function cleanQueryText(raw: string): string {
  let text = cleanSharedTitle(raw)
    .replace(/\s+/g, ' ')
    .trim();
  while (SLUG_FILLER_SUFFIX.test(text)) {
    text = text.replace(SLUG_FILLER_SUFFIX, '').trim();
  }
  return text.slice(0, 120).trim();
}

/**
 * Resolve a clean product search query from an explicit product name or pasted product URLs.
 */
export function extractCrossShopQuery(
  name?: string | null,
  links: readonly CrossShopInputLink[] = []
): string {
  const rawName = (name ?? '').trim();
  if (rawName && !/^https?:\/\//i.test(rawName)) {
    const cleaned = cleanQueryText(rawName);
    if (cleaned.length >= 2) return cleaned;
  }

  for (const link of links) {
    const cleanedUrl = link.url ? cleanHttpUrl(link.url) : null;
    if (!cleanedUrl) continue;
    const fromSlug = nameFromUrlSlug(cleanedUrl);
    if (fromSlug) {
      const cleaned = cleanQueryText(fromSlug);
      if (cleaned.length >= 2) return cleaned;
    }
  }

  return '';
}

function extractSizeFingerprint(text: string): SizeFingerprint {
  const lower = text.toLowerCase();
  const ml: number[] = [];
  const g: number[] = [];
  const pack: number[] = [];
  const codes: string[] = [];

  for (const match of lower.matchAll(/\b(\d+(?:\.\d+)?)\s*(ml|l|g|kg)\b/g)) {
    const num = Number(match[1]);
    const unit = match[2];
    if (!Number.isFinite(num) || num <= 0) continue;
    if (unit === 'ml') ml.push(Math.round(num));
    else if (unit === 'l') ml.push(Math.round(num * 1000));
    else if (unit === 'g') g.push(Math.round(num));
    else if (unit === 'kg') g.push(Math.round(num * 1000));
  }

  for (const match of lower.matchAll(
    /\b(\d{1,4})\s*[-]?\s*(?:pack|pk|pcs|pieces|tablets?|tabs?|caps(?:ules)?|wipes?|sheets?|rolls?|napp(?:y|ies))\b/g
  )) {
    const num = Number(match[1]);
    if (Number.isFinite(num) && num > 1) pack.push(num);
  }

  for (const match of lower.matchAll(/\b(\d{4,6})\b/g)) {
    const value = match[1];
    // Ignore obvious recent years like 2024..2029 so release years don't block matches.
    const asNum = Number(value);
    if (asNum >= 2020 && asNum <= 2035) continue;
    codes.push(value);
  }

  return {
    ml: [...new Set(ml)].sort((a, b) => a - b),
    g: [...new Set(g)].sort((a, b) => a - b),
    pack: [...new Set(pack)].sort((a, b) => a - b),
    codes: [...new Set(codes)].sort()
  };
}

function numericListClose(a: readonly number[], b: readonly number[]): boolean {
  if (a.length === 0 || b.length === 0) return true;
  // Require at least one matching value (handles multipack like "2 x 500mL" vs "500mL")
  // and no conflicting primary sizes when both are single values.
  return a.some((va) => b.some((vb) => Math.abs(va - vb) <= Math.max(1, Math.round(va * 0.02))));
}

function sizesCompatible(a: SizeFingerprint, b: SizeFingerprint): { ok: boolean; bonus: boolean } {
  if (!numericListClose(a.ml, b.ml)) return { ok: false, bonus: false };
  if (!numericListClose(a.g, b.g)) return { ok: false, bonus: false };
  if (!numericListClose(a.pack, b.pack)) return { ok: false, bonus: false };
  if (a.codes.length > 0 && b.codes.length > 0 && !a.codes.some((code) => b.codes.includes(code))) {
    return { ok: false, bonus: false };
  }

  const bonus =
    (a.ml.length > 0 && b.ml.length > 0) ||
    (a.g.length > 0 && b.g.length > 0) ||
    (a.pack.length > 0 && b.pack.length > 0) ||
    (a.codes.length > 0 && b.codes.length > 0);
  return { ok: true, bonus };
}

const TOKEN_SYNONYMS: Readonly<Record<string, string>> = {
  dishwashing: 'dishwasher',
  diaper: 'nappy',
  yoghurt: 'yogurt',
  moisturiser: 'moisturizer'
};

function meaningfulTitleTokens(raw: string): Set<string> {
  // Strip explicit size measurements before tokenising so "900ml" doesn't dilute token coverage.
  const withoutSizes = raw
    .toLowerCase()
    .replace(/\b\d+(?:\.\d+)?\s*(?:ml|l|g|kg)\b/gi, ' ')
    .replace(
      /\b\d{1,4}\s*[-]?\s*(?:pack|pk|pcs|pieces|tablets?|tabs?|caps(?:ules)?|wipes?|sheets?|rolls?|napp(?:y|ies))\b/gi,
      ' '
    );
  const norm = normalizeSearchText(withoutSizes);
  if (!norm) return new Set();

  const out = new Set<string>();
  for (const token of norm.split(' ')) {
    if (!token || /^\d+$/.test(token)) continue;
    const rawFolded = foldSingular(token);
    const folded = TOKEN_SYNONYMS[rawFolded] ?? rawFolded;
    if (!folded || IGNORED_TITLE_WORDS.has(token) || IGNORED_TITLE_WORDS.has(folded)) continue;
    out.add(folded);
  }
  return out;
}

function hasAccessoryMismatch(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  for (const word of ACCESSORY_WORDS) {
    const inA = a.has(word);
    const inB = b.has(word);
    if (inA !== inB) return true;
  }
  return false;
}

function scorePair(queryTitle: string, candidateTitle: string): number {
  const sizeA = extractSizeFingerprint(queryTitle);
  const sizeB = extractSizeFingerprint(candidateTitle);
  const sizeCheck = sizesCompatible(sizeA, sizeB);
  if (!sizeCheck.ok) return 0;

  const setA = meaningfulTitleTokens(queryTitle);
  const setB = meaningfulTitleTokens(candidateTitle);
  if (setA.size === 0 || setB.size === 0) return 0;

  if (hasAccessoryMismatch(setA, setB)) return 0;

  if (isNearIdenticalName(queryTitle, candidateTitle)) {
    return sizeCheck.bonus ? 110 : 100;
  }

  let shared = 0;
  for (const token of setA) {
    if (setB.has(token)) shared += 1;
  }

  const minSize = Math.min(setA.size, setB.size);
  const maxSize = Math.max(setA.size, setB.size);

  if (minSize < 2) {
    // Single-word product titles require exact equality and >= 5 chars to avoid noise.
    if (shared === 1 && maxSize === 1) {
      const only = [...setA][0] || '';
      if (only.length >= 5) return sizeCheck.bonus ? 95 : 85;
    }
    return 0;
  }

  if (shared < 2) return 0;

  const minCoverage = shared / minSize;
  const maxCoverage = shared / maxSize;
  if (minCoverage < 0.75 || maxCoverage < 0.5) return 0;

  const base = Math.round(minCoverage * 60 + maxCoverage * 40);
  return sizeCheck.bonus ? base + 10 : base;
}

function expandSlashAliases(title: string): string[] {
  if (!title.includes('/')) return [title];
  const parts = title
    .split('/')
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length < 2) return [title];

  const aliases = [title, ...parts];
  // Carry the leading brand prefix (first 2 words of part 0) onto shorter slash aliases,
  // e.g. "Hot Wheels Super Rigs / Hauling Rig" -> "Hot Wheels Hauling Rig".
  const prefixWords = parts[0].split(/\s+/).filter(Boolean).slice(0, 2);
  if (prefixWords.length >= 2) {
    const prefix = prefixWords.join(' ');
    for (const part of parts.slice(1)) {
      if (!part.toLowerCase().startsWith(prefix.toLowerCase())) {
        aliases.push(`${prefix} ${part}`);
      }
    }
  }
  return aliases;
}

/**
 * Strict same-product similarity score (0..110). Returns 0 when titles do not
 * plausibly refer to the same product (including size/pack mismatches or accessory mismatches).
 */
export function sameProductScore(queryTitle: string, candidateTitle: string): number {
  const a = queryTitle.trim();
  const b = candidateTitle.trim();
  if (!a || !b) return 0;

  let best = 0;
  for (const aliasB of expandSlashAliases(b)) {
    const score = scorePair(a, aliasB);
    if (score > best) best = score;
  }
  return best;
}

/**
 * Return ordered peer shop keys for known cross-shop product categories (e.g. Coles ice cream
 * -> Woolworths; pantry -> Coles / Reject Shop / Kmart / Target / Woolworths), or null when
 * the query is unrecognised.
 */
export function crossShopPeerKeysForQuery(query: string): readonly string[] | null {
  const trimmed = query.trim();
  if (!trimmed) return null;
  for (const rule of PEER_SHOP_RULES) {
    if (rule.pattern.test(trimmed)) return rule.keys;
  }
  return null;
}

function validPrice(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

/**
 * Find exact-URL catalogue item match for any of the supplied links.
 */
export function findCatalogueMatchByUrl(
  links: readonly CrossShopInputLink[],
  catalogueItems: readonly CatalogueItem[]
): CatalogueItem | null {
  const urlSet = new Set<string>();
  for (const link of links) {
    const cleaned = link.url ? cleanHttpUrl(link.url) : null;
    if (cleaned) urlSet.add(cleaned);
  }
  if (urlSet.size === 0) return null;

  for (const item of catalogueItems) {
    if (
      item.links.some((itemLink) => {
        const cleaned = cleanHttpUrl(itemLink.url);
        return Boolean(cleaned && urlSet.has(cleaned));
      })
    ) {
      return item;
    }
  }
  return null;
}

/**
 * Pure cross-shop same-product matcher combining:
 * - Source 1: local catalogue items with multiple shops, user's own products, shared search cache
 * - Source 2: free Kmart Constructor lookup + (on paste) category-aware direct shop search links
 *
 * Woolworths and Big W (or any shop in `pausedShops`) are NEVER returned as trackable prices;
 * they appear only as direct shop search links with `kind: 'paused'` and `price: null`.
 * Unmatched products return `suggestions: []`.
 */
export function findCrossShopSuggestions(
  input: CrossShopMatchInput
): CrossShopSuggestionsResult {
  const links = input.links ?? [];
  const catalogueItems = input.catalogueItems ?? [];
  const cachedHits = input.cachedHits ?? [];
  const ownProducts = input.ownProducts ?? [];
  const kmartHits = input.kmartHits ?? [];
  const pausedShops = input.pausedShops;

  const currentUrls = new Set<string>();
  const currentShopKeys = new Set<string>();
  let hasSupportedProductUrl = false;

  for (const link of links) {
    const cleaned = link.url ? cleanHttpUrl(link.url) : null;
    if (cleaned) {
      currentUrls.add(cleaned);
      if (isTrackableSearchUrl(cleaned)) {
        hasSupportedProductUrl = true;
      }
    }
    const key = normaliseShopKey(link.retailer, cleaned || link.url);
    if (key) currentShopKeys.add(key);
  }

  // Exact catalogue URL match can also supply a canonical product name when the user only pasted a URL.
  const exactCatalogueItem = findCatalogueMatchByUrl(links, catalogueItems);
  const extractedQuery = extractCrossShopQuery(input.name, links);
  const query = extractedQuery || (exactCatalogueItem ? cleanQueryText(exactCatalogueItem.name) : '');

  if (!query && !exactCatalogueItem) {
    return { query: '', hasDirectMatch: false, suggestions: [] };
  }

  const matchedSourceCatalogueSizes = exactCatalogueItem
    ? exactCatalogueItem.links
        .filter((itemLink) => {
          const cleaned = cleanHttpUrl(itemLink.url);
          return Boolean(cleaned && currentUrls.has(cleaned) && itemLink.size);
        })
        .map((itemLink) => itemLink.size)
    : [];

  const sourceUrlTexts = links
    .map((link) => {
      const cleaned = link.url ? cleanHttpUrl(link.url) : null;
      return cleaned && looksLikeProductPage(cleaned) ? urlVariantText(cleaned) : null;
    })
    .filter((text): text is string => Boolean(text));

  const baseSourceVariant = collectVariantEvidence([
    input.name,
    ...matchedSourceCatalogueSizes,
    ...sourceUrlTexts
  ]);

  // When a pasted product URL names Rexona with cotton/original, ignore the catalogue group
  // name for that variant check so a group name like "Rexona Original..." doesn't mask "cotton".
  const hasRexonaVariantInUrl = sourceUrlTexts.some(
    (text) => /\brexona\b/i.test(text) && /\b(?:cotton|original)\b/i.test(text)
  );
  const urlOnlySourceVariant = hasRexonaVariantInUrl
    ? collectVariantEvidence([...matchedSourceCatalogueSizes, ...sourceUrlTexts])
    : null;

  const sourceVariant: VariantEvidence = urlOnlySourceVariant
    ? {
        ...baseSourceVariant,
        hasRexona: urlOnlySourceVariant.hasRexona,
        hasOriginal: urlOnlySourceVariant.hasOriginal,
        hasCotton: urlOnlySourceVariant.hasCotton
      }
    : baseSourceVariant;

  const byShop = new Map<string, CrossShopSuggestion>();

  function putSuggestion(candidate: CrossShopSuggestion) {
    if (!candidate.shopKey || currentShopKeys.has(candidate.shopKey)) return;

    // Hard invariant: paused shops (Woolworths, Big W) may ONLY appear as paused search links,
    // never as a trackable price.
    const paused =
      isShopPaused(candidate.shopKey, pausedShops) ||
      isShopPaused(candidate.shop, pausedShops) ||
      isShopPaused(candidate.url, pausedShops);

    let finalCandidate = candidate;
    if (paused) {
      if (!query) return;
      const searchLink = buildShopSearchLinkForShop(candidate.shopKey, query);
      if (!searchLink) return;
      finalCandidate = {
        id: `${candidate.shopKey}:paused`,
        shopKey: candidate.shopKey,
        shop: searchLink.shop,
        title: candidate.title || query,
        kind: 'paused',
        url: searchLink.href,
        price: null,
        source: candidate.source
      };
    }

    const existing = byShop.get(finalCandidate.shopKey);
    if (!existing) {
      byShop.set(finalCandidate.shopKey, finalCandidate);
      return;
    }

    const existingRank = KIND_PRIORITY[existing.kind];
    const nextRank = KIND_PRIORITY[finalCandidate.kind];
    if (nextRank > existingRank) {
      byShop.set(finalCandidate.shopKey, finalCandidate);
      return;
    }
    if (
      nextRank === existingRank &&
      SOURCE_PRIORITY[finalCandidate.source] > SOURCE_PRIORITY[existing.source]
    ) {
      byShop.set(finalCandidate.shopKey, finalCandidate);
    }
  }

  // --- Source 1A: Local catalogue multi-shop items ---
  const matchedCatalogueItems: CatalogueItem[] = [];
  if (exactCatalogueItem) {
    matchedCatalogueItems.push(exactCatalogueItem);
  }
  if (query) {
    const scoredCatalogue = catalogueItems
      .filter((item) => item.id !== exactCatalogueItem?.id)
      .map((item) => ({ item, score: sameProductScore(query, item.name) }))
      .filter((entry) => entry.score >= MIN_MATCH_SCORE)
      .sort((a, b) => b.score - a.score);

    if (scoredCatalogue.length > 0) {
      const topScore = scoredCatalogue[0].score;
      for (const entry of scoredCatalogue) {
        if (entry.score < topScore - 5) break;
        matchedCatalogueItems.push(entry.item);
        if (matchedCatalogueItems.length >= 2) break;
      }
    }
  }

  for (const item of matchedCatalogueItems) {
    for (const itemLink of item.links) {
      const cleaned = cleanHttpUrl(itemLink.url);
      if (!cleaned || currentUrls.has(cleaned)) continue;
      if (!isCandidateUrlVariantCompatible(sourceVariant, cleaned, itemLink.size, item.name)) continue;
      const shopKey = normaliseShopKey(itemLink.retailer, cleaned);
      if (!shopKey || currentShopKeys.has(shopKey)) continue;
      const shop = shopDisplayName(itemLink.retailer, cleaned);

      if (isLinkPaused(itemLink, pausedShops)) {
        const searchLink = query ? buildShopSearchLinkForShop(shopKey, query) : null;
        if (searchLink) {
          putSuggestion({
            id: `${shopKey}:paused`,
            shopKey,
            shop: searchLink.shop,
            title: item.name,
            kind: 'paused',
            url: searchLink.href,
            price: null,
            source: 'catalogue'
          });
        }
      } else if (isValidHttpUrl(cleaned) && hasCrawlerSupport(cleaned)) {
        putSuggestion({
          id: `${shopKey}:trackable`,
          shopKey,
          shop,
          title: item.name,
          kind: 'trackable',
          url: cleaned,
          price: validPrice(itemLink.price),
          source: 'catalogue'
        });
      }
    }
  }

  // --- Source 1B: User's own tracked products ---
  if (query) {
    const scoredOwn = ownProducts
      .filter((product) => product.id !== input.excludeProductId)
      .map((product) => ({ product, score: sameProductScore(query, product.name) }))
      .filter((entry) => entry.score >= MIN_MATCH_SCORE)
      .sort((a, b) => b.score - a.score);

    for (const { product } of scoredOwn.slice(0, 3)) {
      for (const ownLink of product.links) {
        const cleaned = cleanHttpUrl(ownLink.url);
        if (!cleaned || currentUrls.has(cleaned)) continue;
        if (!isCandidateUrlVariantCompatible(sourceVariant, cleaned, null, product.name)) continue;
        const shopKey = normaliseShopKey(ownLink.retailer, cleaned);
        if (!shopKey || currentShopKeys.has(shopKey)) continue;
        const shop = shopDisplayName(ownLink.retailer, cleaned);

        if (isLinkPaused(ownLink, pausedShops)) {
          const searchLink = buildShopSearchLinkForShop(shopKey, query);
          if (searchLink) {
            putSuggestion({
              id: `${shopKey}:paused`,
              shopKey,
              shop: searchLink.shop,
              title: product.name,
              kind: 'paused',
              url: searchLink.href,
              price: null,
              source: 'own'
            });
          }
        } else if (isValidHttpUrl(cleaned)) {
          // On paste, avoid suggesting an already-tracked URL for a brand-new product
          // (which would hit duplicate URL 409); instead point to the user's existing item.
          putSuggestion({
            id: `${shopKey}:${input.mode === 'paste' ? 'existing' : 'trackable'}`,
            shopKey,
            shop,
            title: product.name,
            kind: input.mode === 'paste' ? 'existing' : 'trackable',
            url: cleaned,
            price: validPrice(ownLink.price),
            source: 'own',
            existingProductId: product.id,
            existingProductName: product.name
          });
        }
      }
    }
  }

  // --- Source 1C: Shared search cache ---
  if (query) {
    const scoredCache = cachedHits
      .filter((hit) => isSupportedShopHit(hit))
      .map((hit) => ({ hit, score: sameProductScore(query, hit.name) }))
      .filter((entry) => entry.score >= MIN_MATCH_SCORE)
      .sort((a, b) => b.score - a.score);

    for (const { hit } of scoredCache) {
      const cleaned = hit.url ? cleanHttpUrl(hit.url) : null;
      if (cleaned && currentUrls.has(cleaned)) continue;
      if (cleaned && !isCandidateUrlVariantCompatible(sourceVariant, cleaned, null, hit.name)) continue;
      const shopKey = normaliseShopKey(hit.shop, cleaned || hit.url);
      if (!shopKey || currentShopKeys.has(shopKey)) continue;
      const shop = shopDisplayName(hit.shop, cleaned);

      if (isShopPaused(cleaned || hit.shop, pausedShops)) {
        const searchLink = buildShopSearchLinkForShop(shopKey, query);
        if (searchLink) {
          putSuggestion({
            id: `${shopKey}:paused`,
            shopKey,
            shop: searchLink.shop,
            title: hit.name,
            kind: 'paused',
            url: searchLink.href,
            price: null,
            source: 'cache'
          });
        }
      } else if (cleaned && isTrackableSearchUrl(cleaned)) {
        putSuggestion({
          id: `${shopKey}:trackable`,
          shopKey,
          shop,
          title: hit.name,
          kind: 'trackable',
          url: cleaned,
          price: hit.stale ? null : validPrice(hit.price),
          source: 'cache'
        });
      } else {
        const searchLink = buildShopSearchLinkForShop(shopKey, query);
        if (searchLink) {
          putSuggestion({
            id: `${shopKey}:search`,
            shopKey,
            shop: searchLink.shop,
            title: hit.name,
            kind: 'search',
            url: searchLink.href,
            price: null,
            source: 'cache'
          });
        }
      }
    }
  }

  // --- Source 2A: Free live Kmart Constructor hits ---
  if (query && !currentShopKeys.has('kmart')) {
    const bestKmart = kmartHits
      .map((hit) => ({ hit, score: sameProductScore(query, hit.name) }))
      .filter(
        (entry) =>
          entry.score >= MIN_MATCH_SCORE &&
          entry.hit.url &&
          isTrackableSearchUrl(entry.hit.url) &&
          isCandidateUrlVariantCompatible(sourceVariant, entry.hit.url, null, entry.hit.name)
      )
      .sort((a, b) => b.score - a.score)[0];

    if (bestKmart?.hit.url) {
      const cleaned = cleanHttpUrl(bestKmart.hit.url);
      if (cleaned && !currentUrls.has(cleaned)) {
        putSuggestion({
          id: 'kmart:trackable',
          shopKey: 'kmart',
          shop: 'Kmart',
          title: bestKmart.hit.name,
          kind: 'trackable',
          url: cleaned,
          price: validPrice(bestKmart.hit.price),
          source: 'kmart'
        });
      }
    }
  }

  const hasDirectMatch = byShop.size > 0;

  // --- Source 2B: Direct shop search links on paste ---
  // Only offer direct search links when a supported product URL is pasted AND the product
  // belongs to a known cross-shop retail category (or already matched a direct source).
  // Unrecognised products with no match return nothing.
  if (input.mode === 'paste' && query && hasSupportedProductUrl) {
    const peerKeys = crossShopPeerKeysForQuery(query);
    if (peerKeys && meaningfulTitleTokens(query).size >= 2) {
      let addedActiveSearch = 0;
      let addedPausedSearch = 0;
      const maxExtraActive = hasDirectMatch ? 1 : 2;
      const maxExtraPaused = 1;

      for (const peerKey of peerKeys) {
        if (currentShopKeys.has(peerKey) || byShop.has(peerKey)) continue;
        const searchLink = buildShopSearchLinkForShop(peerKey, query);
        if (!searchLink) continue;

        const paused = isShopPaused(peerKey, pausedShops);
        if (paused) {
          if (addedPausedSearch >= maxExtraPaused) continue;
          putSuggestion({
            id: `${peerKey}:paused`,
            shopKey: peerKey,
            shop: searchLink.shop,
            title: query,
            kind: 'paused',
            url: searchLink.href,
            price: null,
            source: 'search_link'
          });
          addedPausedSearch += 1;
        } else {
          if (addedActiveSearch >= maxExtraActive) continue;
          putSuggestion({
            id: `${peerKey}:search`,
            shopKey: peerKey,
            shop: searchLink.shop,
            title: query,
            kind: 'search',
            url: searchLink.href,
            price: null,
            source: 'search_link'
          });
          addedActiveSearch += 1;
        }
      }
    }
  }

  const all = [...byShop.values()].sort((a, b) => {
    const kindDiff = KIND_PRIORITY[b.kind] - KIND_PRIORITY[a.kind];
    if (kindDiff !== 0) return kindDiff;
    if (a.kind === 'trackable' && b.kind === 'trackable') {
      const aHasPrice = a.price !== null ? 1 : 0;
      const bHasPrice = b.price !== null ? 1 : 0;
      if (bHasPrice !== aHasPrice) return bHasPrice - aHasPrice;
      if (a.price !== null && b.price !== null && a.price !== b.price) {
        return a.price - b.price;
      }
    }
    const sourceDiff = SOURCE_PRIORITY[b.source] - SOURCE_PRIORITY[a.source];
    if (sourceDiff !== 0) return sourceDiff;
    return a.shop.localeCompare(b.shop);
  });

  // Keep one compact row (<= MAX_SUGGESTIONS) while preserving at least one paused-shop
  // search link when paused shops matched alongside several active shops.
  const active = all.filter((item) => item.kind !== 'paused');
  const paused = all.filter((item) => item.kind === 'paused');

  let suggestions: CrossShopSuggestion[];
  if (all.length <= MAX_SUGGESTIONS) {
    suggestions = all;
  } else if (paused.length > 0) {
    const pausedAllowance = Math.min(paused.length, active.length >= 4 ? 1 : 2);
    const activeAllowance = MAX_SUGGESTIONS - pausedAllowance;
    suggestions = [...active.slice(0, activeAllowance), ...paused.slice(0, pausedAllowance)];
  } else {
    suggestions = active.slice(0, MAX_SUGGESTIONS);
  }

  return {
    query,
    hasDirectMatch,
    suggestions
  };
}
