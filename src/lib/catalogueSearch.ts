import { getPack, isCatalogueItemPausedOnly, type CatalogueItem } from '@/lib/catalogue';
import { isLinkPaused, type PausedShopEntry } from '@/lib/pausedShops';
import {
  compactSearchText,
  matchPreparedCandidate,
  prepareCandidate,
  prepareQuery,
  type MatchKind,
  type PreparedCandidate,
  type SearchMatchResult
} from '@/lib/searchMatch';

const MIN_QUERY_CHARS = 2;
const DEFAULT_LIMIT = 8;

const KIND_RANK: Record<MatchKind, number> = {
  exact: 2,
  prefix: 1,
  fuzzy: 0
};

const preparedItemCache = new WeakMap<CatalogueItem, PreparedCandidate>();

// Strictly equivalent everyday terms for local catalogue search (zero false-positive expansion).
const CATALOGUE_SYNONYMS: readonly [RegExp, string][] = [
  [/\bdiapers?\b/gi, 'nappies'],
  [/\bcoke\b/gi, 'coca cola'],
  [/\b(?:toilet\s+rolls?|loo\s+paper)\b/gi, 'toilet tissue'],
  [/\bdishwashing\b/gi, 'dishwasher'],
  [/\bdishwasher\b/gi, 'dishwashing']
];

function expandCatalogueQueries(query: string): string[] {
  const queries = [query];
  const seen = new Set([compactSearchText(query)]);
  for (const [pattern, replacement] of CATALOGUE_SYNONYMS) {
    if (!pattern.test(query)) continue;
    pattern.lastIndex = 0;
    const alt = query.replace(pattern, replacement).trim();
    const key = compactSearchText(alt);
    if (key && !seen.has(key)) {
      seen.add(key);
      queries.push(alt);
    }
  }
  return queries;
}

function getPreparedItem(item: CatalogueItem): PreparedCandidate {
  const cached = preparedItemCache.get(item);
  if (cached) return cached;

  const packNames = item.packIds
    .map((packId) => getPack(packId)?.name)
    .filter((name): name is string => Boolean(name));

  const activeShops = [...new Set(item.links.filter((link) => !isLinkPaused(link)).map((link) => link.retailer))];

  const prepared = prepareCandidate({
    name: item.name,
    groups: packNames,
    shops: activeShops
  });
  preparedItemCache.set(item, prepared);
  return prepared;
}

export function searchCatalogue(
  query: string,
  items: readonly CatalogueItem[],
  limit = DEFAULT_LIMIT
): CatalogueItem[] {
  if (limit <= 0) return [];
  if (compactSearchText(query).length < MIN_QUERY_CHARS) return [];

  const variants = expandCatalogueQueries(query);
  const bestById = new Map<string, { item: CatalogueItem; match: SearchMatchResult; isPrimary: boolean }>();

  for (let idx = 0; idx < variants.length; idx += 1) {
    const preparedQuery = prepareQuery(variants[idx]);
    if (!preparedQuery) continue;
    const isPrimary = idx === 0;

    for (const item of items) {
      const match = matchPreparedCandidate(preparedQuery, getPreparedItem(item));
      if (!match) continue;
      const existing = bestById.get(item.id);
      if (
        !existing ||
        (isPrimary && !existing.isPrimary) ||
        (isPrimary === existing.isPrimary && match.score > existing.match.score)
      ) {
        bestById.set(item.id, { item, match, isPrimary });
      }
    }
  }

  const matched = [...bestById.values()];

  matched.sort((a, b) => {
    const aDirect = a.match.kind === 'fuzzy' ? 0 : 1;
    const bDirect = b.match.kind === 'fuzzy' ? 0 : 1;
    if (bDirect !== aDirect) return bDirect - aDirect;
    const aShopOnly = a.match.matchedIn === 'shop' ? 0 : 1;
    const bShopOnly = b.match.matchedIn === 'shop' ? 0 : 1;
    if (bShopOnly !== aShopOnly) return bShopOnly - aShopOnly;
    if (b.match.score !== a.match.score) return b.match.score - a.match.score;
    const aActive = isCatalogueItemPausedOnly(a.item) ? 0 : 1;
    const bActive = isCatalogueItemPausedOnly(b.item) ? 0 : 1;
    if (bActive !== aActive) return bActive - aActive;
    return KIND_RANK[b.match.kind] - KIND_RANK[a.match.kind];
  });

  return matched.slice(0, limit).map((entry) => entry.item);
}

export type LowestCataloguePrice = {
  price: number;
  retailer: string;
  paused: boolean;
};

/**
 * Pick the lowest catalogue price for display.
 * Active (non-paused) shops always beat paused shops so a paused shop is never
 * presented as the live price source when another shop has a price.
 */
export function lowestCataloguePrice(
  item: CatalogueItem,
  entries?: readonly PausedShopEntry[]
): LowestCataloguePrice | null {
  let bestActive: LowestCataloguePrice | null = null;
  let bestPaused: LowestCataloguePrice | null = null;
  for (const link of item.links) {
    if (typeof link.price !== 'number' || !Number.isFinite(link.price) || link.price < 0) {
      continue;
    }
    const paused = isLinkPaused(link, entries);
    if (!paused) {
      if (!bestActive || link.price < bestActive.price) {
        bestActive = { price: link.price, retailer: link.retailer, paused: false };
      }
    } else if (!bestPaused || link.price < bestPaused.price) {
      bestPaused = { price: link.price, retailer: link.retailer, paused: true };
    }
  }
  return bestActive ?? bestPaused;
}
