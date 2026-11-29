import {
  getPacks,
  isItemTracked,
  normaliseTrackedUrls,
  type CatalogueItem,
  type CataloguePack
} from '@/lib/catalogue';
import {
  compactSearchText,
  isNearIdenticalName,
  matchPreparedCandidate,
  normalizeSearchText,
  prepareCandidate,
  prepareField,
  prepareQuery,
  type PreparedCandidate,
  type PreparedField
} from '@/lib/searchMatch';

export type TrackedProductInput = {
  name: string;
  urls: readonly string[];
};

export type RulePick = {
  itemId: string;
  reason: string;
};

export type RulePicksOptions = {
  products: readonly TrackedProductInput[];
  items: readonly CatalogueItem[];
  packs?: readonly CataloguePack[];
  limit?: number;
};

export const MAX_REASON_LENGTH = 40;

const EVERYDAY_PACK_ORDER = ['dairy', 'paper', 'pantry', 'household'] as const;

const KNOWN_MULTI_WORD_BRANDS: readonly string[] = [
  'Hot Wheels',
  'Morning Fresh',
  'Earth Choice',
  'Dairy Farmers',
  'Western Star',
  'San Remo',
  'Scotts Osmocote',
  'Armor All',
  'Cancer Council',
  'Play-Doh',
  'Band-Aid',
  'Oral-B',
  'Rain-X',
  'Weet-Bix',
  'Tim Tam',
  'Paw Patrol',
  'Peppa Pig',
  'Fisher-Price',
  'Super Mario',
  'Star Wars',
  'Monster Jam'
];

/** Canonical apostrophe/punctuation spellings for single-word brands. */
const CANONICAL_SINGLE_BRANDS = new Map<string, string>([
  ['arnotts', "Arnott's"],
  ['smiths', "Smith's"],
  ['allens', "Allen's"],
  ['meguiars', "Meguiar's"],
  ['dewalt', 'DeWalt'],
  ['lego', 'LEGO'],
  ['omo', 'OMO'],
  ['uno', 'UNO'],
  ['sunrice', 'SunRice']
]);

/** Leading words that are generic descriptors or shop house brands, not product brands. */
const GENERIC_BRAND_WORDS = new Set(
  (
    'the a an new original classic mini super basic large small big medium organic fresh natural ' +
    'premium kids baby australian aussie free range pure ultra extra max pro plus value family ' +
    'everyday assorted pack set single full light long life ready all purpose twin multi ' +
    'coles woolworths kmart anko target bigw aldi iga essentials macro select homebrand ' +
    'reject amazon ebay myer catch bunnings priceline chemist repco supercheap autobarn ' +
    'toyworld toymate'
  ).split(' ')
);

/** Non-distinctive tokens ignored when matching user product names to catalogue packs. */
const STOP_TOKENS = new Set([
  ...GENERIC_BRAND_WORDS,
  'and',
  'for',
  'with',
  'of',
  'in',
  'to',
  'on',
  'by',
  'at',
  'or',
  'from',
  'skin',
  'kit',
  'piece',
  'box',
  'bag',
  'bottle',
  'can',
  'bar',
  'pk',
  'pc',
  'ply',
  'block',
  'strip',
  'tube',
  'jar',
  'tub',
  'roll',
  'sheet',
  'tablet',
  'capsule',
  'liquid',
  'spray',
  'cream',
  'white',
  'black',
  'blue',
  'red',
  'green'
]);

type ExtractedBrand = {
  key: string;
  label: string;
};

type PreparedKnownBrand = {
  key: string;
  label: string;
  norm: string;
  compact: string;
};

const PREPARED_MULTI_WORD_BRANDS: readonly PreparedKnownBrand[] = KNOWN_MULTI_WORD_BRANDS.map(
  (label) => ({
    key: compactSearchText(label),
    label,
    norm: normalizeSearchText(label),
    compact: compactSearchText(label)
  })
);

function isMeasurementToken(token: string): boolean {
  return /^\d+(?:ml|l|g|kg|pk|pc|m|cm|mm|v|ah|w|oz)?$/.test(token);
}

/**
 * Clamp a reason to the max length (40 chars) on a word boundary when possible.
 */
export function clampReason(raw: string, maxLen = MAX_REASON_LENGTH): string {
  const clean = raw.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const slice = clean.slice(0, maxLen).trimEnd();
  const lastSpace = slice.lastIndexOf(' ');
  if (lastSpace >= Math.floor(maxLen * 0.6)) {
    return slice.slice(0, lastSpace).trimEnd();
  }
  return slice;
}

/**
 * Extract the leading product brand (first 1–2 words) from a product name.
 * Normalises spacing and apostrophes so "HotWheels" matches "Hot Wheels" and
 * "Arnotts" matches "Arnott's". Skips generic words and shop house brands.
 */
export function extractBrand(name: string): ExtractedBrand | null {
  const trimmed = name.trim();
  if (!trimmed) return null;

  const norm = normalizeSearchText(trimmed);
  if (!norm) return null;
  const compact = compactSearchText(trimmed);

  // 1. Check known multi-word / hyphenated brands at the start of the title.
  for (const brand of PREPARED_MULTI_WORD_BRANDS) {
    if (
      norm === brand.norm ||
      norm.startsWith(`${brand.norm} `) ||
      compact.startsWith(brand.compact)
    ) {
      return { key: brand.key, label: brand.label };
    }
  }

  // 2. Fall back to the first word (skipping a single leading numeric/generic modifier if needed).
  const rawWords = trimmed.split(/\s+/);
  for (let i = 0; i < Math.min(rawWords.length, 2); i += 1) {
    const rawWord = rawWords[i].replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9']+$/g, '');
    if (!rawWord) continue;
    const key = compactSearchText(rawWord);
    if (!key) continue;

    // If the second word starts a known multi-word brand (e.g. "New Hot Wheels Car"), catch it.
    if (i > 0) {
      const restNorm = normalizeSearchText(rawWords.slice(i).join(' '));
      const restCompact = compactSearchText(rawWords.slice(i).join(' '));
      for (const brand of PREPARED_MULTI_WORD_BRANDS) {
        if (
          restNorm === brand.norm ||
          restNorm.startsWith(`${brand.norm} `) ||
          restCompact.startsWith(brand.compact)
        ) {
          return { key: brand.key, label: brand.label };
        }
      }
    }

    if (GENERIC_BRAND_WORDS.has(key) || isMeasurementToken(key)) {
      continue;
    }
    if (key.length < 3 && key !== 'a2') {
      continue;
    }

    const canonical = CANONICAL_SINGLE_BRANDS.get(key);
    return { key, label: canonical ?? rawWord };
  }

  return null;
}

function meaningfulTokens(field: PreparedField): string[] {
  return field.foldedTokens.filter(
    (token) => token.length >= 3 && !STOP_TOKENS.has(token) && !isMeasurementToken(token)
  );
}

type IndexedItem = {
  item: CatalogueItem;
  index: number;
  brand: ExtractedBrand | null;
  field: PreparedField;
  tokens: Set<string>;
  candidate: PreparedCandidate;
};

function addCount(map: Map<string, number>, key: string, delta: number): void {
  map.set(key, (map.get(key) ?? 0) + delta);
}

/**
 * Pure, deterministic rule-based catalogue recommendations.
 *
 * Priority:
 * 1. Shared brand with a tracked product ("You track <Brand>")
 * 2. Packs the user already tracks items from ("More from <Pack>")
 * 3. Popular everyday packs (dairy, paper, pantry, household) ("Popular staple")
 */
export function rulePicks({
  products,
  items,
  packs = getPacks(),
  limit = 8
}: RulePicksOptions): RulePick[] {
  if (limit <= 0 || items.length === 0) return [];

  const packById = new Map<string, CataloguePack>(packs.map((pack) => [pack.id, pack]));

  // All tracked URLs across the user's list (normalised with cleanHttpUrl via normaliseTrackedUrls).
  const trackedUrlKeys = normaliseTrackedUrls(products.flatMap((product) => product.urls));

  // Pre-index catalogue items once.
  const indexed: IndexedItem[] = items.map((item, index) => {
    const field = prepareField(item.name);
    const packNames = item.packIds
      .map((id) => packById.get(id)?.name ?? '')
      .filter(Boolean);
    return {
      item,
      index,
      brand: extractBrand(item.name),
      field,
      tokens: new Set(meaningfulTokens(field)),
      candidate: prepareCandidate({ name: item.name, groups: packNames })
    };
  });

  // Track which brands and packs the user is already into.
  const brandHits = new Map<string, { label: string; count: number }>();
  const packHits = new Map<string, number>();

  for (const product of products) {
    const productUrlKeys = normaliseTrackedUrls(product.urls);
    const productBrand = extractBrand(product.name);
    if (productBrand) {
      const existing = brandHits.get(productBrand.key);
      if (existing) {
        existing.count += 1;
      } else {
        brandHits.set(productBrand.key, { label: productBrand.label, count: 1 });
      }
    }

    // 1. Direct URL match against catalogue items.
    let matchedDirect = false;
    for (const entry of indexed) {
      if (productUrlKeys.size > 0 && isItemTracked(entry.item, productUrlKeys)) {
        matchedDirect = true;
        for (const packId of entry.item.packIds) {
          addCount(packHits, packId, 2);
        }
        if (entry.brand && !productBrand) {
          const existing = brandHits.get(entry.brand.key);
          if (existing) existing.count += 1;
          else brandHits.set(entry.brand.key, { label: entry.brand.label, count: 1 });
        }
      }
    }
    if (matchedDirect) continue;

    // 2. Near-identical name match against a catalogue item (same product at a different shop/URL).
    let matchedExactName = false;
    for (const entry of indexed) {
      if (isNearIdenticalName(product.name, entry.item.name)) {
        matchedExactName = true;
        for (const packId of entry.item.packIds) {
          addCount(packHits, packId, 2);
        }
        if (entry.brand && !productBrand) {
          const existing = brandHits.get(entry.brand.key);
          if (existing) existing.count += 1;
          else brandHits.set(entry.brand.key, { label: entry.brand.label, count: 1 });
        }
      }
    }
    if (matchedExactName) continue;

    // 3. Name similarity using searchMatch helpers: brand match, token overlap, or query match.
    const productField = prepareField(product.name);
    const productTokens = meaningfulTokens(productField);
    const matchedPacksForProduct = new Set<string>();

    // 3a. Brand matches any catalogue item's brand -> attribute that item's pack(s).
    if (productBrand) {
      for (const entry of indexed) {
        if (entry.brand && entry.brand.key === productBrand.key) {
          for (const packId of entry.item.packIds) {
            matchedPacksForProduct.add(packId);
          }
        }
      }
    }

    // 3b. Search-match the product's core tokens against catalogue items (handles typos, spacing, singular/plural).
    if (matchedPacksForProduct.size === 0 && productTokens.length > 0) {
      const coreQuery = prepareQuery(productTokens.slice(0, 4).join(' '));
      for (const entry of indexed) {
        let shared = 0;
        for (const token of productTokens) {
          if (entry.tokens.has(token)) shared += 1;
        }
        const strongOverlap = shared >= 2 || (shared === 1 && productTokens.length === 1);
        const searchHit =
          !strongOverlap && coreQuery ? matchPreparedCandidate(coreQuery, entry.candidate) : null;
        if (strongOverlap || (searchHit && searchHit.score >= 70)) {
          for (const packId of entry.item.packIds) {
            matchedPacksForProduct.add(packId);
          }
        }
      }
    }

    for (const packId of matchedPacksForProduct) {
      addCount(packHits, packId, 1);
    }
  }

  // Pre-compute round-robin rank for popular everyday packs so new users get a balanced mix.
  const everydayRank = new Map<string, number>();
  const everydayBuckets = EVERYDAY_PACK_ORDER.map((packId) =>
    indexed.filter((entry) => entry.item.packIds.includes(packId))
  );
  const maxBucketLen = Math.max(0, ...everydayBuckets.map((b) => b.length));
  let rrOrder = 0;
  for (let round = 0; round < maxBucketLen; round += 1) {
    for (const bucket of everydayBuckets) {
      const entry = bucket[round];
      if (entry && !everydayRank.has(entry.item.id)) {
        everydayRank.set(entry.item.id, rrOrder);
        rrOrder += 1;
      }
    }
  }

  // Score every untracked catalogue item.
  const scored: Array<{ itemId: string; reason: string; score: number; order: number }> = [];

  for (const entry of indexed) {
    const { item } = entry;
    // Skip items already tracked by URL (after cleanHttpUrl) or near-identical product name.
    if (isItemTracked(item, trackedUrlKeys)) continue;
    if (products.some((product) => isNearIdenticalName(product.name, item.name))) continue;

    const brandMatch = entry.brand ? brandHits.get(entry.brand.key) : undefined;
    let bestPackId: string | null = null;
    let bestPackCount = 0;
    for (const packId of item.packIds) {
      const count = packHits.get(packId) ?? 0;
      if (count > bestPackCount) {
        bestPackCount = count;
        bestPackId = packId;
      }
    }

    const multiShopBonus = item.links.length > 1 ? 2 : 0;
    let score = 0;
    let reason = '';
    let order = entry.index;

    if (brandMatch) {
      const brandLabel = entry.brand?.label ?? brandMatch.label;
      score =
        100 +
        Math.min(brandMatch.count, 3) * 10 +
        (bestPackCount > 0 ? 20 + Math.min(bestPackCount, 3) * 5 : 0) +
        multiShopBonus;
      reason = clampReason(`You track ${brandLabel}`);
    } else if (bestPackId && bestPackCount > 0) {
      const packName = packById.get(bestPackId)?.name;
      score = 50 + Math.min(bestPackCount, 5) * 5 + multiShopBonus;
      reason = clampReason(packName ? `More from ${packName}` : 'Matches your list');
    } else if (everydayRank.has(item.id)) {
      const rank = everydayRank.get(item.id) ?? entry.index;
      score = 10 - rank * 0.01;
      reason = 'Popular staple';
      order = rank;
    }

    if (score > 0 && reason) {
      scored.push({ itemId: item.id, reason, score, order });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.order !== b.order) return a.order - b.order;
    return a.itemId.localeCompare(b.itemId);
  });

  return scored.slice(0, limit).map(({ itemId, reason }) => ({ itemId, reason }));
}
