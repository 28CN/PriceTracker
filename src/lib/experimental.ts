export const EXPERIMENTAL_PREFERENCE_KEY = 'experimental';

export type ExperimentalFeatureKey =
  | 'diecastBoard'
  | 'collection'
  | 'atAShop'
  | 'perthFuel'
  | 'scanLookup'
  | 'savedCompare'
  | 'dealsWorthALook';

export type ExperimentalFeatures = Record<ExperimentalFeatureKey, boolean>;

export const EXPERIMENTAL_FEATURE_KEYS: readonly ExperimentalFeatureKey[] = [
  'diecastBoard',
  'collection',
  'atAShop',
  'perthFuel',
  'scanLookup',
  'savedCompare',
  'dealsWorthALook'
];

export const DEFAULT_EXPERIMENTAL_FEATURES: ExperimentalFeatures = {
  diecastBoard: false,
  collection: false,
  atAShop: false,
  perthFuel: false,
  scanLookup: false,
  savedCompare: false,
  dealsWorthALook: false
};

export type ExperimentalFeatureMeta = {
  key: ExperimentalFeatureKey;
  label: string;
  menuLabel: string;
  href: string;
  description: string;
  pinsToMainNav: boolean;
};

export const EXPERIMENTAL_FEATURE_META: readonly ExperimentalFeatureMeta[] = [
  {
    key: 'diecastBoard',
    label: 'Diecast hunt board',
    menuLabel: 'Hunt board',
    href: '/hunt',
    description: 'Show the Hunt tab in navigation for Hot Wheels, Matchbox and collector chases.',
    pinsToMainNav: true
  },
  {
    key: 'collection',
    label: 'Collection',
    menuLabel: 'Collection',
    href: '/collection',
    description: 'Mark items Owned or Wanted with case notes and price per car.',
    pinsToMainNav: false
  },
  {
    key: 'atAShop',
    label: 'At a shop',
    menuLabel: 'At a shop',
    href: '/today',
    description: 'In-store checklist filtered by shop with quick Bought and Owned buttons.',
    pinsToMainNav: false
  },
  {
    key: 'perthFuel',
    label: 'Perth fuel',
    menuLabel: 'Perth fuel',
    href: '/fuel',
    description: 'WA FuelWatch prices to see whether to fill up today or tomorrow.',
    pinsToMainNav: false
  },
  {
    key: 'scanLookup',
    label: 'Scan & compare',
    menuLabel: 'Scan & compare',
    href: '/scan',
    description: 'Scan a barcode or type a product name in store to compare across shops.',
    pinsToMainNav: false
  },
  {
    key: 'savedCompare',
    label: 'Saved comparisons',
    menuLabel: 'Saved comparisons',
    href: '/comparisons',
    description: 'Save side-by-side comparisons of any tracked items by price or per unit.',
    pinsToMainNav: false
  },
  {
    key: 'dealsWorthALook',
    label: 'Deals worth a look',
    menuLabel: 'Worth a look',
    href: '/worth-a-look',
    description: 'A quiet shortlist of saved deals matching your list or strong verified savings.',
    pinsToMainNav: false
  }
];

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function hasAnyExperimentalFeature(features: ExperimentalFeatures): boolean {
  return EXPERIMENTAL_FEATURE_KEYS.some((key) => features[key] === true);
}

/**
 * Safely parse the JSON value stored in `user_preferences` under key `experimental`.
 * Unknown keys and invalid shapes fall back to all features disabled.
 */
export function parseExperimentalPreferences(raw: unknown): ExperimentalFeatures {
  if (!isPlainObject(raw)) {
    return { ...DEFAULT_EXPERIMENTAL_FEATURES };
  }
  const parsed: ExperimentalFeatures = { ...DEFAULT_EXPERIMENTAL_FEATURES };
  for (const key of EXPERIMENTAL_FEATURE_KEYS) {
    parsed[key] = raw[key] === true;
  }
  return parsed;
}

/**
 * Validate a partial PUT payload for `/api/preferences/experimental`.
 * Returns `null` if the payload is not a plain object, contains a non-boolean
 * known key, or lacks any valid known boolean flag.
 */
export function parseExperimentalPatch(raw: unknown): Partial<ExperimentalFeatures> | null {
  if (!isPlainObject(raw)) {
    return null;
  }
  const patch: Partial<ExperimentalFeatures> = {};
  for (const key of EXPERIMENTAL_FEATURE_KEYS) {
    if (key in raw) {
      if (typeof raw[key] !== 'boolean') {
        return null;
      }
      patch[key] = raw[key];
    }
  }
  return Object.keys(patch).length > 0 ? patch : null;
}

export function mergeExperimentalFeatures(
  current: ExperimentalFeatures,
  patch: Partial<ExperimentalFeatures>
): ExperimentalFeatures {
  const next: ExperimentalFeatures = { ...current };
  for (const key of EXPERIMENTAL_FEATURE_KEYS) {
    if (typeof patch[key] === 'boolean') {
      next[key] = patch[key];
    }
  }
  return next;
}
