import { getPack, type CatalogueItem } from '@/lib/catalogue';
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

function getPreparedItem(item: CatalogueItem): PreparedCandidate {
  const cached = preparedItemCache.get(item);
  if (cached) return cached;

  const packNames = item.packIds
    .map((packId) => getPack(packId)?.name)
    .filter((name): name is string => Boolean(name));

  const prepared = prepareCandidate({
    name: item.name,
    groups: packNames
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

  const preparedQuery = prepareQuery(query);
  if (!preparedQuery) return [];

  const matched: { item: CatalogueItem; match: SearchMatchResult }[] = [];
  for (const item of items) {
    const match = matchPreparedCandidate(preparedQuery, getPreparedItem(item));
    if (match) {
      matched.push({ item, match });
    }
  }

  matched.sort((a, b) => {
    const aDirect = a.match.kind === 'fuzzy' ? 0 : 1;
    const bDirect = b.match.kind === 'fuzzy' ? 0 : 1;
    if (bDirect !== aDirect) return bDirect - aDirect;
    if (b.match.score !== a.match.score) return b.match.score - a.match.score;
    return KIND_RANK[b.match.kind] - KIND_RANK[a.match.kind];
  });

  return matched.slice(0, limit).map((entry) => entry.item);
}

export type LowestCataloguePrice = {
  price: number;
  retailer: string;
};

export function lowestCataloguePrice(item: CatalogueItem): LowestCataloguePrice | null {
  let best: LowestCataloguePrice | null = null;
  for (const link of item.links) {
    if (typeof link.price !== 'number' || !Number.isFinite(link.price) || link.price < 0) {
      continue;
    }
    if (!best || link.price < best.price) {
      best = { price: link.price, retailer: link.retailer };
    }
  }
  return best;
}
