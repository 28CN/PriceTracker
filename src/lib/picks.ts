import {
  getPacks,
  isItemTracked,
  normaliseTrackedUrls,
  type CatalogueItem,
  type CatalogueLink,
  type CataloguePack
} from '@/lib/catalogue';
import { isLinkPaused, PAUSED_SHOPS, type PausedShopEntry } from '@/lib/pausedShops';
import { normaliseShopKey } from '@/lib/pickAttach';
import {
  compactSearchText,
  damerauLevenshtein,
  fuzzyLimitFor,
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
  id?: string;
  name: string;
  categoryName?: string | null;
  urls: readonly string[];
  retailers?: readonly string[];
};

export type RulePick = {
  itemId: string;
  reason: string;
  relatedProductId?: string | null;
  relatedProductName?: string | null;
};

export type RulePicksOptions = {
  products: readonly TrackedProductInput[];
  items: readonly CatalogueItem[];
  packs?: readonly CataloguePack[];
  limit?: number;
  dismissedItemIds?: ReadonlySet<string> | readonly string[];
  pausedShops?: readonly PausedShopEntry[];
};

export const MAX_REASON_LENGTH = 40;

const EVERYDAY_PACK_ORDER = [
  'dairy',
  'paper',
  'pantry',
  'household',
  'snacks',
  'drinks',
  'health',
  'baby',
  'pet'
] as const;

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
  'Monster Jam',
  'Glen 20',
  'Pine-O-Cleen',
  'Mount Franklin',
  'Red Bull',
  'Head & Shoulders',
  'Tommee Tippee',
  'Fancy Feast',
  'My Dog',
  'Banana Boat',
  'Uncle Tobys'
];

/** Canonical apostrophe/punctuation spellings for single-word brands. */
const CANONICAL_SINGLE_BRANDS = new Map<string, string>([
  ['arnotts', "Arnott's"],
  ['smiths', "Smith's"],
  ['allens', "Allen's"],
  ['meguiars', "Meguiar's"],
  ['johnsons', "Johnson's"],
  ['reeses', "Reese's"],
  ['mms', "M&M's"],
  ['dewalt', 'DeWalt'],
  ['lego', 'LEGO'],
  ['omo', 'OMO'],
  ['uno', 'UNO'],
  ['sunrice', 'SunRice'],
  ['nescafe', 'Nescafé'],
  ['tresemme', 'TRESemmé'],
  ['milklab', 'MILKLAB'],
  ['milo', 'MILO']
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

/** Narrower stop list for related-listing matching so product words like "basic", "classic", "medium" still help. */
const RELATED_STOP_TOKENS = new Set([
  'the',
  'a',
  'an',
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
  'assorted',
  'pack',
  'set',
  'pk',
  'pc',
  'piece',
  'coles',
  'woolworths',
  'kmart',
  'target',
  'bigw',
  'aldi',
  'bunnings',
  'repco',
  'supercheap',
  'autobarn',
  'toyworld',
  'toymate',
  'amazon',
  'ebay',
  'myer',
  'catch',
  'reject',
  'shop',
  'au',
  'australia'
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

function extractNumericQuantities(field: PreparedField): string[] {
  const quantities: string[] = [];
  for (const token of field.tokens) {
    const match = /^(\d+)(ml|l|g|kg|pk|pc|v|ah|w|oz)?$/.exec(token);
    if (!match) continue;
    const [, num, unit] = match;
    if (unit === 'pk' || unit === 'pc') {
      quantities.push(num);
    } else if (unit) {
      quantities.push(`${num}${unit}`);
    } else {
      quantities.push(num);
    }
  }
  return [...new Set(quantities)];
}

function numericLead(token: string): string {
  const m = /^\d+/.exec(token);
  return m ? m[0] : token;
}

function relatedKeywords(field: PreparedField, brand: ExtractedBrand | null): string[] {
  const brandWords = brand ? new Set(prepareField(brand.label).foldedTokens) : new Set<string>();
  const brandCompact = brand?.key ?? '';
  const out: string[] = [];
  for (const token of field.foldedTokens) {
    if (token.length < 3) continue;
    if (RELATED_STOP_TOKENS.has(token)) continue;
    if (isMeasurementToken(token)) continue;
    if (brandWords.has(token) || (brandCompact && token === brandCompact)) continue;
    out.push(token);
  }
  return [...new Set(out)];
}

function tokensFuzzyMatch(a: string, b: string): boolean {
  if (a === b) return true;
  const minLen = Math.min(a.length, b.length);
  const limit = fuzzyLimitFor(minLen);
  if (limit === 0) return false;
  return damerauLevenshtein(a, b, limit) <= limit;
}

function countMatchedTokens(a: readonly string[], b: readonly string[]): number {
  let matched = 0;
  for (const tokenA of a) {
    if (b.some((tokenB) => tokensFuzzyMatch(tokenA, tokenB))) {
      matched += 1;
    }
  }
  return matched;
}

/**
 * Scores how closely a catalogue listing matches a tracked product across stores
 * when names differ slightly (brand + distinctive keywords + pack/size agreement,
 * with light fuzzy tolerance from searchMatch). Returns 0 when not related, or
 * a score in (0, 1] when similar.
 */
export function relatedListingScore(trackedName: string, candidateName: string): number {
  if (isNearIdenticalName(trackedName, candidateName)) {
    return 1;
  }

  const brandA = extractBrand(trackedName);
  const brandB = extractBrand(candidateName);
  if (brandA && brandB && brandA.key !== brandB.key) {
    return 0;
  }

  const fieldA = prepareField(trackedName);
  const fieldB = prepareField(candidateName);
  const numsA = extractNumericQuantities(fieldA);
  const numsB = extractNumericQuantities(fieldB);

  let sharedNumbers = 0;
  if (numsA.length > 0 && numsB.length > 0) {
    const exactMatch = numsA.filter((n) => numsB.includes(n));
    // Also allow "60pk" vs "60" (already normalised to "60"), or "5" vs "5"
    if (exactMatch.length > 0) {
      sharedNumbers = exactMatch.length;
    } else {
      // Check if they share a leading number only when neither specifies conflicting units (e.g. 2l vs 3l fails).
      const leadMatch = numsA.filter((a) =>
        numsB.some((b) => {
          if (numericLead(a) !== numericLead(b)) return false;
          const unitA = a.replace(/^\d+/, '');
          const unitB = b.replace(/^\d+/, '');
          return !unitA || !unitB || unitA === unitB;
        })
      );
      if (leadMatch.length === 0) {
        return 0;
      }
      sharedNumbers = leadMatch.length;
    }
  }

  const sameBrand = Boolean(brandA && brandB && brandA.key === brandB.key);
  const kwA = relatedKeywords(fieldA, brandA);
  const kwB = relatedKeywords(fieldB, brandB);

  if (sameBrand) {
    const matchedKw = countMatchedTokens(kwA, kwB);
    const minKw = Math.min(kwA.length, kwB.length);

    // Example: "Hot Wheels 5-Pack Cars" vs "Hot Wheels 5-Pack" (brand + shared pack number, one side has no extra keywords)
    if (minKw === 0 && sharedNumbers > 0) {
      return 0.85;
    }

    if (matchedKw === 0 && sharedNumbers === 0) {
      return 0;
    }

    // Don't treat a shared voltage alone (e.g. "18V" on Makita Drill vs Makita Battery) as the same product.
    if (matchedKw === 0) {
      const nonVoltageShared = numsA.some(
        (n) => numsB.includes(n) && !/^\d+(?:v|ah|w)$/.test(n)
      );
      if (!nonVoltageShared || minKw > 1) {
        return 0;
      }
      return 0.72;
    }

    const ratio = minKw > 0 ? matchedKw / minKw : 0;
    if (ratio >= 0.5) {
      return Math.min(0.95, 0.6 + ratio * 0.25 + (sharedNumbers > 0 ? 0.1 : 0));
    }
    return 0;
  }

  // No shared brand: require stronger keyword overlap so generic items don't false-positive.
  const matchedKw = countMatchedTokens(kwA, kwB);
  const minKw = Math.min(kwA.length, kwB.length);
  if (matchedKw < 2 || minKw < 2) {
    return 0;
  }
  const ratio = matchedKw / minKw;
  if (ratio >= 0.65) {
    return Math.min(0.9, 0.55 + ratio * 0.25 + (sharedNumbers > 0 ? 0.08 : 0));
  }
  return 0;
}

type IndexedItem = {
  item: CatalogueItem;
  activeLinks: CatalogueLink[];
  activeShopKeys: Set<string>;
  index: number;
  brand: ExtractedBrand | null;
  field: PreparedField;
  tokens: Set<string>;
  candidate: PreparedCandidate;
};

type PreparedTrackedProduct = {
  product: TrackedProductInput;
  shopKeys: Set<string>;
};

type ShopperDomain = 'grocery_everyday' | 'diy_auto' | 'toys_collectibles';

const PACK_DOMAIN: Record<string, ShopperDomain> = {
  household: 'grocery_everyday',
  paper: 'grocery_everyday',
  dairy: 'grocery_everyday',
  drinks: 'grocery_everyday',
  snacks: 'grocery_everyday',
  pantry: 'grocery_everyday',
  health: 'grocery_everyday',
  baby: 'grocery_everyday',
  pet: 'grocery_everyday',
  garden: 'diy_auto',
  makita: 'diy_auto',
  dewalt: 'diy_auto',
  car: 'diy_auto',
  diecast: 'toys_collectibles',
  toys: 'toys_collectibles'
};

const SHOP_DOMAIN_HINTS: Record<string, ShopperDomain> = {
  woolworths: 'grocery_everyday',
  coles: 'grocery_everyday',
  aldi: 'grocery_everyday',
  iga: 'grocery_everyday',
  chemistwarehouse: 'grocery_everyday',
  priceline: 'grocery_everyday',
  rejectshop: 'grocery_everyday',
  therejectshop: 'grocery_everyday',
  bunnings: 'diy_auto',
  supercheap: 'diy_auto',
  supercheapauto: 'diy_auto',
  autobarn: 'diy_auto',
  repco: 'diy_auto',
  mitre10: 'diy_auto',
  toyworld: 'toys_collectibles',
  toymate: 'toys_collectibles'
};

const PACK_KEYWORD_HINTS: ReadonlyArray<{ packId: string; keywords: readonly string[] }> = [
  {
    packId: 'dairy',
    keywords: [
      'milk',
      'almond milk',
      'oat milk',
      'soy milk',
      'yoghurt',
      'yogurt',
      'cheese',
      'butter',
      'margarine',
      'cream',
      'dairy'
    ]
  },
  {
    packId: 'drinks',
    keywords: [
      'coffee',
      'espresso',
      'latte',
      'tea',
      'soft drink',
      'soda',
      'cola',
      'pepsi',
      'coke',
      'schweppes',
      'solo',
      'energy drink',
      'red bull',
      'monster',
      'powerade',
      'gatorade',
      'spring water',
      'sparkling water',
      'juice',
      'kombucha',
      'drinks'
    ]
  },
  {
    packId: 'snacks',
    keywords: [
      'chips',
      'crisps',
      'chocolate',
      'biscuit',
      'biscuits',
      'cookie',
      'cookies',
      'cracker',
      'crackers',
      'lollies',
      'lolly',
      'popcorn',
      'muesli bar',
      'tim tam',
      'shapes',
      'doritos',
      'maltesers',
      'snickers',
      'oreo',
      'snacks'
    ]
  },
  {
    packId: 'pantry',
    keywords: [
      'rice',
      'pasta',
      'spaghetti',
      'noodle',
      'noodles',
      'cereal',
      'oats',
      'weet bix',
      'flour',
      'sugar',
      'honey',
      'jam',
      'vegemite',
      'nutella',
      'peanut butter',
      'baked beans',
      'lentils',
      'chickpeas',
      'tofu',
      'tempeh',
      'soy sauce',
      'tomato sauce',
      'mustard',
      'olive oil',
      'vinegar',
      'pantry'
    ]
  },
  {
    packId: 'household',
    keywords: [
      'dishwashing',
      'dishwasher',
      'detergent',
      'laundry',
      'fabric conditioner',
      'fabric softener',
      'stain remover',
      'sanitiser',
      'disinfectant',
      'bleach',
      'cling wrap',
      'baking paper',
      'aluminium foil',
      'bin liner',
      'garbage bag',
      'air freshener',
      'batteries',
      'battery',
      'aa',
      'aaa',
      'household',
      'cleaning'
    ]
  },
  {
    packId: 'paper',
    keywords: [
      'toilet paper',
      'toilet tissue',
      'facial tissue',
      'tissues',
      'paper towel',
      'kitchen towel',
      'flushable wipes',
      'serviette',
      'napkin',
      'paper goods'
    ]
  },
  {
    packId: 'health',
    keywords: [
      'paracetamol',
      'ibuprofen',
      'panadol',
      'nurofen',
      'vitamin',
      'sunscreen',
      'spf50',
      'toothpaste',
      'toothbrush',
      'mouthwash',
      'body wash',
      'soap',
      'shampoo',
      'conditioner',
      'deodorant',
      'antiperspirant',
      'band aid',
      'bandage',
      'lotion',
      'health',
      'pharmacy',
      'skincare'
    ]
  },
  {
    packId: 'baby',
    keywords: [
      'baby',
      'nappy',
      'nappies',
      'diaper',
      'baby wipes',
      'formula',
      'infant',
      'teat',
      'pacifier',
      'dummy',
      'wondersuit',
      'baby bottle'
    ]
  },
  {
    packId: 'pet',
    keywords: [
      'pet',
      'pets',
      'cat',
      'dog',
      'kitten',
      'puppy',
      'cat litter',
      'cat food',
      'dog food',
      'kibble',
      'pet treats',
      'whiskas',
      'pedigree',
      'schmackos',
      'fancy feast',
      'dine'
    ]
  },
  {
    packId: 'garden',
    keywords: [
      'garden',
      'plant food',
      'potting mix',
      'fertiliser',
      'fertilizer',
      'weedkiller',
      'hose',
      'soil',
      'mulch',
      'trimmer line'
    ]
  },
  { packId: 'makita', keywords: ['makita'] },
  { packId: 'dewalt', keywords: ['dewalt'] },
  {
    packId: 'car',
    keywords: [
      'car wash',
      'engine oil',
      'coolant',
      'oil filter',
      'wiper blade',
      'windscreen',
      'automotive',
      'car care'
    ]
  },
  { packId: 'diecast', keywords: ['hot wheels', 'matchbox', 'diecast'] },
  { packId: 'toys', keywords: ['lego', 'barbie', 'bluey', 'play doh', 'uno', 'board game', 'toys'] }
];

const GROCERY_GENERAL_KEYWORDS: readonly string[] = [
  'groceries',
  'grocery',
  'supermarket',
  'vegetarian',
  'vegan',
  'plant based',
  'organic',
  'produce',
  'fruit',
  'vegetable',
  'vegetables',
  'veggies',
  'salad',
  'bread',
  'bakery',
  'eggs',
  'food'
];

function containsHintKeyword(paddedHay: string, keyword: string): boolean {
  const norm = normalizeSearchText(keyword);
  return norm.length > 0 && paddedHay.includes(` ${norm} `);
}

function itemDomainFor(item: CatalogueItem): ShopperDomain | null {
  for (const packId of item.packIds) {
    const domain = PACK_DOMAIN[packId];
    if (domain) return domain;
  }
  return null;
}

function addCount(map: Map<string, number>, key: string, delta: number): void {
  map.set(key, (map.get(key) ?? 0) + delta);
}

function productShopKeysFor(product: TrackedProductInput): Set<string> {
  const keys = new Set<string>();
  for (const url of product.urls) {
    const key = normaliseShopKey(null, url);
    if (key) keys.add(key);
  }
  for (const retailer of product.retailers ?? []) {
    const key = normaliseShopKey(retailer, null);
    if (key) keys.add(key);
  }
  return keys;
}

/**
 * Pure, deterministic rule-based catalogue recommendations.
 *
 * Priority:
 * 1. Similar listings from OTHER shops for products the user already tracks ("Similar to <Product>")
 * 2. Shared brand with a tracked product ("You track <Brand>")
 * 3. Packs the user already tracks items from ("More from <Pack>")
 * 4. Popular everyday packs and remaining active packs ("Popular staple" / "Popular pick"),
 *    filtered toward the shopper's inferred domain when tracked items give a clear signal.
 *
 * Excludes items already tracked by URL, dismissed items, and paused shops.
 */
export function rulePicks({
  products,
  items,
  packs = getPacks(),
  limit = 28,
  dismissedItemIds,
  pausedShops = PAUSED_SHOPS
}: RulePicksOptions): RulePick[] {
  if (limit <= 0 || items.length === 0) return [];

  const packById = new Map<string, CataloguePack>(packs.map((pack) => [pack.id, pack]));
  const dismissedSet =
    dismissedItemIds instanceof Set
      ? dismissedItemIds
      : new Set<string>(dismissedItemIds ?? []);

  // All tracked URLs across the user's list (normalised with cleanHttpUrl via normaliseTrackedUrls).
  const trackedUrlKeys = normaliseTrackedUrls(products.flatMap((product) => product.urls));

  const preparedProducts: PreparedTrackedProduct[] = products.map((product) => ({
    product,
    shopKeys: productShopKeysFor(product)
  }));

  // Pre-index catalogue items once, keeping only active (non-paused) shop links for new recommendations.
  const indexed: IndexedItem[] = items.map((item, index) => {
    const field = prepareField(item.name);
    const packNames = item.packIds
      .map((id) => packById.get(id)?.name ?? '')
      .filter(Boolean);
    const activeLinks = item.links.filter((link) => !isLinkPaused(link, pausedShops));
    const activeShopKeys = new Set<string>();
    for (const link of activeLinks) {
      const key = normaliseShopKey(link.retailer, link.url);
      if (key) activeShopKeys.add(key);
    }
    return {
      item,
      activeLinks,
      activeShopKeys,
      index,
      brand: extractBrand(item.name),
      field,
      tokens: new Set(meaningfulTokens(field)),
      candidate: prepareCandidate({ name: item.name, groups: packNames })
    };
  });

  // Track which brands, packs, and high-level shopper domains the user is already into.
  const brandHits = new Map<string, { label: string; count: number }>();
  const packHits = new Map<string, number>();
  const userDomains = new Set<ShopperDomain>();

  const recordPackHit = (packId: string, delta: number) => {
    addCount(packHits, packId, delta);
    const domain = PACK_DOMAIN[packId];
    if (domain) userDomains.add(domain);
  };

  for (const { product, shopKeys } of preparedProducts) {
    for (const shopKey of shopKeys) {
      const domain = SHOP_DOMAIN_HINTS[shopKey];
      if (domain) userDomains.add(domain);
    }

    const paddedText = ` ${normalizeSearchText(`${product.name} ${product.categoryName ?? ''}`)} `;
    if (GROCERY_GENERAL_KEYWORDS.some((kw) => containsHintKeyword(paddedText, kw))) {
      userDomains.add('grocery_everyday');
    }

    const hintMatchedPacks = new Set<string>();
    for (const hint of PACK_KEYWORD_HINTS) {
      if (hint.keywords.some((kw) => containsHintKeyword(paddedText, kw))) {
        hintMatchedPacks.add(hint.packId);
        const domain = PACK_DOMAIN[hint.packId];
        if (domain) userDomains.add(domain);
      }
    }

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
          recordPackHit(packId, 2);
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
          recordPackHit(packId, 2);
        }
        if (entry.brand && !productBrand) {
          const existing = brandHits.get(entry.brand.key);
          if (existing) existing.count += 1;
          else brandHits.set(entry.brand.key, { label: entry.brand.label, count: 1 });
        }
      }
    }
    if (matchedExactName) continue;

    // 3. Name similarity using searchMatch helpers: brand match, token overlap, or keyword hint.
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

    // 3c. Category/keyword fallback when exact items aren't in the starter catalogue (e.g. Tofu, Almond Milk).
    if (matchedPacksForProduct.size === 0 && hintMatchedPacks.size > 0) {
      for (const packId of hintMatchedPacks) {
        matchedPacksForProduct.add(packId);
      }
    }

    for (const packId of matchedPacksForProduct) {
      recordPackHit(packId, 1);
    }
  }

  // Pre-compute round-robin rank for popular everyday packs, then remaining packs as fallback.
  const everydayRank = new Map<string, { rank: number; isEveryday: boolean }>();
  const everydaySet = new Set<string>(EVERYDAY_PACK_ORDER);
  const remainingPackIds = packs.map((pack) => pack.id).filter((id) => !everydaySet.has(id));
  const orderedFallbackPacks: Array<{ packId: string; isEveryday: boolean }> = [
    ...EVERYDAY_PACK_ORDER.map((packId) => ({ packId, isEveryday: true })),
    ...remainingPackIds.map((packId) => ({ packId, isEveryday: false }))
  ];

  const fallbackBuckets = orderedFallbackPacks.map(({ packId, isEveryday }) => ({
    isEveryday,
    entries: indexed.filter(
      (entry) => entry.activeLinks.length > 0 && entry.item.packIds.includes(packId)
    )
  }));

  let rrOrder = 0;
  // First round-robin the everyday packs.
  const everydayBuckets = fallbackBuckets.filter((b) => b.isEveryday);
  const maxEverydayLen = Math.max(0, ...everydayBuckets.map((b) => b.entries.length));
  for (let round = 0; round < maxEverydayLen; round += 1) {
    for (const bucket of everydayBuckets) {
      const entry = bucket.entries[round];
      if (entry && !everydayRank.has(entry.item.id)) {
        everydayRank.set(entry.item.id, { rank: rrOrder, isEveryday: true });
        rrOrder += 1;
      }
    }
  }
  // Then round-robin remaining active packs so paused grocery shops don't starve the feed.
  const otherBuckets = fallbackBuckets.filter((b) => !b.isEveryday);
  const maxOtherLen = Math.max(0, ...otherBuckets.map((b) => b.entries.length));
  for (let round = 0; round < maxOtherLen; round += 1) {
    for (const bucket of otherBuckets) {
      const entry = bucket.entries[round];
      if (entry && !everydayRank.has(entry.item.id)) {
        everydayRank.set(entry.item.id, { rank: rrOrder, isEveryday: false });
        rrOrder += 1;
      }
    }
  }

  // Score every untracked, non-dismissed, active-shop catalogue item.
  const scored: Array<{
    itemId: string;
    reason: string;
    relatedProductId: string | null;
    relatedProductName: string | null;
    score: number;
    order: number;
  }> = [];

  for (const entry of indexed) {
    const { item } = entry;
    // Skip items with no active (non-paused) shop links.
    if (entry.activeLinks.length === 0) continue;
    // Skip items the user dismissed.
    if (dismissedSet.has(item.id)) continue;
    // Skip items already tracked by URL (after cleanHttpUrl).
    if (isItemTracked(item, trackedUrlKeys)) continue;

    // Check for related listings from OTHER shops for products the user already tracks.
    let bestRelated: { product: TrackedProductInput; similarity: number } | null = null;
    let identicalSameShopsOnly = false;

    for (const tracked of preparedProducts) {
      const nearIdentical = isNearIdenticalName(tracked.product.name, item.name);
      const hasOtherShop =
        tracked.shopKeys.size === 0
          ? false
          : [...entry.activeShopKeys].some((key) => !tracked.shopKeys.has(key));

      if (nearIdentical && !hasOtherShop) {
        identicalSameShopsOnly = true;
        break;
      }

      if (!hasOtherShop) continue;

      const similarity = nearIdentical
        ? 1
        : relatedListingScore(tracked.product.name, item.name);
      if (similarity > 0 && (!bestRelated || similarity > bestRelated.similarity)) {
        bestRelated = { product: tracked.product, similarity };
      }
    }

    if (identicalSameShopsOnly) continue;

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

    const multiShopBonus = entry.activeLinks.length > 1 ? 2 : 0;
    let score = 0;
    let reason = '';
    let relatedProductId: string | null = null;
    let relatedProductName: string | null = null;
    let order = entry.index;

    if (bestRelated) {
      score = 160 + Math.round(bestRelated.similarity * 20) + multiShopBonus;
      reason = clampReason(`Similar to ${bestRelated.product.name}`);
      relatedProductId = bestRelated.product.id ?? null;
      relatedProductName = bestRelated.product.name;
    } else if (brandMatch) {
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
      const meta = everydayRank.get(item.id)!;
      if (userDomains.size > 0) {
        const domain = itemDomainFor(item);
        const inDomain = Boolean(domain && userDomains.has(domain));
        score = (inDomain ? (meta.isEveryday ? 14 : 11) : meta.isEveryday ? 3 : 1) - meta.rank * 0.01;
      } else {
        score = (meta.isEveryday ? 10 : 5) - meta.rank * 0.01;
      }
      reason = meta.isEveryday ? 'Popular staple' : 'Popular pick';
      order = meta.rank;
    }

    if (score > 0 && reason) {
      scored.push({
        itemId: item.id,
        reason,
        relatedProductId,
        relatedProductName,
        score,
        order
      });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.order !== b.order) return a.order - b.order;
    return a.itemId.localeCompare(b.itemId);
  });

  return scored
    .slice(0, limit)
    .map(({ itemId, reason, relatedProductId, relatedProductName }) => ({
      itemId,
      reason,
      ...(relatedProductId ? { relatedProductId, relatedProductName } : {})
    }));
}
