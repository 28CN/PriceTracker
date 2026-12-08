// In-Store Pocket View (/today): groups actionable items (Below goal, Buy now,
// Restock due, Wanted) by canonical shop slug for quick aisle-side checks.
// Pure helpers; the /today page loads the data under the viewer's RLS session.

import { resolveCardPrice } from '@/lib/cardState';
import { brandOf, type CollectionMark, type CollectionStatus } from '@/lib/collection';
import { formatMoney } from '@/lib/format';
import type { PricePoint } from '@/lib/priceInsight';
import { productThumb, type ThumbSource } from '@/lib/productImage';
import type { Suggestion } from '@/lib/restock';
import { retailerKey, SUPPORTED_RETAILERS } from '@/lib/retailer';
import type { LinkView, ProductView } from '@/lib/types';
import { unitPriceFor, type UnitPrice } from '@/lib/unitPrice';
import type { WatchItem } from '@/lib/watch';

const DAY_MS = 86_400_000;
const LOW_WINDOW_DAYS = 90;

/** Preferred physical AU/Perth shop order used as tie-breaker between equally tracked shops. */
const SHOP_PRIORITY: readonly string[] = [
  'woolworths',
  'coles',
  'kmart',
  'target',
  'bigw',
  'bunnings',
  'supercheapauto',
  'repco',
  'autobarn',
  'chemistwarehouse',
  'priceline',
  'terrywhite',
  'therejectshop',
  'toymate',
  'toyworld',
  'toysrus',
  'bestandless',
  'myer',
  'davidjones',
  'amazon',
  'ebay',
  'catch'
];

const SHOP_PRIORITY_INDEX = new Map(SHOP_PRIORITY.map((slug, index) => [slug, index]));

const CANONICAL_SHOP_NAMES: ReadonlyMap<string, string> = new Map([
  ...SUPPORTED_RETAILERS.map((entry) => [retailerKey(entry.name) ?? '', entry.name] as const).filter(
    ([slug]) => slug !== ''
  ),
  ['amazon', 'Amazon AU'],
  ['ebay', 'eBay AU'],
  ['myer', 'Myer'],
  ['davidjones', 'David Jones'],
  ['catch', 'Catch']
]);

export type PocketReason = 'below_goal' | 'buy_now' | 'restock_due' | 'wanted';

const REASON_ORDER: Record<PocketReason, number> = {
  below_goal: 0,
  buy_now: 1,
  restock_due: 2,
  wanted: 3
};

export type PocketRow = {
  /** Stable key unique per (productId, shopKey). */
  key: string;
  productId: string;
  name: string;
  categoryName: string | null;
  thumb: ThumbSource | null;
  /** Canonical shop slug (retailerKey) or deterministic fallback for custom shops. */
  shopKey: string;
  /** Canonical shop slug when known (matches [data-shop] CSS tokens), otherwise null. */
  knownShopKey: string | null;
  shopName: string;
  shopUrl: string | null;
  /** Fresh price at this shop, or null when stale/unavailable/unchecked. */
  freshPrice: number | null;
  /** Current or last-seen price at this shop (never hides stale price). */
  displayPrice: number | null;
  isStale: boolean;
  staleAt: string | null;
  isUnavailable: boolean;
  unitPrice: UnitPrice | null;
  packSize: string | null;
  usual: number | null;
  low90: number | null;
  goal: number | null;
  reasons: PocketReason[];
  savingPct: number | null;
  restockDaysOverdue: number | null;
  restockEveryDays: number | null;
  collectionStatus: CollectionStatus | null;
  collectionQuantity: number;
  collectionNote: string | null;
  showOwnedAction: boolean;
};

export type PocketShopGroup = {
  key: string;
  knownShopKey: string | null;
  name: string;
  sampleUrl: string | null;
  /** Total tracked products the user has at this shop (drives pill ordering). */
  trackedCount: number;
  items: PocketRow[];
};

export type PocketViewModel = {
  /** Deduplicated actionable items across all shops (one best row per product). */
  allItems: PocketRow[];
  /** Actionable items grouped by canonical shop slug, ordered by the user's tracked shops. */
  shops: PocketShopGroup[];
  /** Total count of distinct tracked products with at least one actionable reason. */
  totalCount: number;
};

export type PocketViewInput = {
  products: readonly ProductView[];
  watchItems: readonly WatchItem[];
  restockSuggestions: readonly Suggestion[];
  collectionMarks: readonly CollectionMark[];
  now?: Date;
};

function customShopKey(retailer: string): string {
  const slug = retailer
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug ? `other:${slug}` : 'other';
}

export function resolveShopIdentity(link: Pick<LinkView, 'retailer' | 'url'>): {
  key: string;
  knownShopKey: string | null;
  name: string;
} {
  const known = retailerKey(link.url) ?? retailerKey(link.retailer);
  if (known) {
    return {
      key: known,
      knownShopKey: known,
      name: CANONICAL_SHOP_NAMES.get(known) ?? (link.retailer.trim() || known)
    };
  }
  const trimmed = link.retailer.trim();
  return {
    key: customShopKey(trimmed),
    knownShopKey: null,
    name: trimmed || 'Other'
  };
}

/**
 * Lowest daily price observed within the last 90 days.
 * Returns null when there is not enough history (e.g. only today's single check).
 */
export function ninetyDayLow(
  points: readonly PricePoint[],
  currentPrice: number | null = null,
  now: Date = new Date()
): number | null {
  const cutoffMs = now.getTime() - LOW_WINDOW_DAYS * DAY_MS;
  const maxMs = now.getTime() + DAY_MS;
  const days = new Set<string>();
  let min: number | null = null;

  for (const point of points) {
    if (!Number.isFinite(point.price) || point.price < 0) continue;
    const ts = Date.parse(point.at);
    if (Number.isNaN(ts) || ts < cutoffMs || ts > maxMs) continue;
    days.add(point.at.slice(0, 10));
    if (min === null || point.price < min) {
      min = point.price;
    }
  }

  if (min === null) return null;
  // Avoid repeating today's lone check as a "90-day low" when only one day is recorded.
  if (days.size < 2 && currentPrice !== null && Math.abs(min - currentPrice) < 0.005) {
    return null;
  }
  return min;
}

function isWatchBuyNow(item: WatchItem | undefined): boolean {
  if (!item || item.price === null) return false;
  return item.verdict === 'real_discount' || (item.isLow && item.verdict !== 'insufficient_data');
}

function sortReasons(reasons: PocketReason[]): PocketReason[] {
  return [...reasons].sort((a, b) => REASON_ORDER[a] - REASON_ORDER[b]);
}

function topReasonRank(row: PocketRow): number {
  return row.reasons.length > 0 ? REASON_ORDER[row.reasons[0]] : 99;
}

function comparePocketRows(a: PocketRow, b: PocketRow): number {
  const rankDiff = topReasonRank(a) - topReasonRank(b);
  if (rankDiff !== 0) return rankDiff;

  const top = a.reasons[0];
  if (top === 'below_goal' || top === 'buy_now') {
    const savingDiff = (b.savingPct ?? 0) - (a.savingPct ?? 0);
    if (Math.abs(savingDiff) > 0.001) return savingDiff;
  } else if (top === 'restock_due') {
    const overdueDiff = (b.restockDaysOverdue ?? -999) - (a.restockDaysOverdue ?? -999);
    if (overdueDiff !== 0) return overdueDiff;
  }

  // Fresh prices ahead of stale/unavailable within the same tier.
  const freshDiff = Number(b.freshPrice !== null) - Number(a.freshPrice !== null);
  if (freshDiff !== 0) return freshDiff;

  if (top === 'wanted') {
    const priceA = a.displayPrice ?? Number.POSITIVE_INFINITY;
    const priceB = b.displayPrice ?? Number.POSITIVE_INFINITY;
    if (priceA !== priceB) return priceA - priceB;
  }

  return a.name.localeCompare(b.name) || a.productId.localeCompare(b.productId);
}

function compareShopGroups(a: PocketShopGroup, b: PocketShopGroup): number {
  // Known shops before generic 'other'.
  const otherDiff = Number(a.key === 'other') - Number(b.key === 'other');
  if (otherDiff !== 0) return otherDiff;

  // Order primarily by how many products the user tracks at each shop.
  if (b.trackedCount !== a.trackedCount) return b.trackedCount - a.trackedCount;

  // Tie-break by preferred AU in-store shop order, then actionable count, then name.
  const prioA = SHOP_PRIORITY_INDEX.get(a.key) ?? 999;
  const prioB = SHOP_PRIORITY_INDEX.get(b.key) ?? 999;
  if (prioA !== prioB) return prioA - prioB;

  if (b.items.length !== a.items.length) return b.items.length - a.items.length;
  return a.name.localeCompare(b.name);
}

function pickBestRowForProduct(rows: PocketRow[]): PocketRow {
  return [...rows].sort((a, b) => {
    const cmp = comparePocketRows(a, b);
    if (cmp !== 0) return cmp;
    const priceA = a.freshPrice ?? a.displayPrice ?? Number.POSITIVE_INFINITY;
    const priceB = b.freshPrice ?? b.displayPrice ?? Number.POSITIVE_INFINITY;
    if (priceA !== priceB) return priceA - priceB;
    return a.shopName.localeCompare(b.shopName);
  })[0];
}

function computeUnitPrice(link: LinkView | null, productName: string, price: number | null): UnitPrice | null {
  if (price === null) return null;
  if (link?.packSize) {
    const fromPack = unitPriceFor(link.packSize, price);
    if (fromPack) return fromPack;
  }
  return unitPriceFor(productName, price);
}

export function buildPocketView(input: PocketViewInput): PocketViewModel {
  const now = input.now ?? new Date();
  const watchByProduct = new Map(input.watchItems.map((item) => [item.id, item]));
  const restockByProduct = new Map<string, Suggestion>();
  for (const suggestion of input.restockSuggestions) {
    if (suggestion.productId && !restockByProduct.has(suggestion.productId)) {
      restockByProduct.set(suggestion.productId, suggestion);
    }
  }
  const markByProduct = new Map(input.collectionMarks.map((mark) => [mark.productId, mark]));

  // Count how many distinct products the user tracks at each shop (for shop pill ordering).
  const trackedProductsByShop = new Map<string, Set<string>>();
  for (const product of input.products) {
    for (const link of product.links) {
      if (!link.isActive) continue;
      const { key } = resolveShopIdentity(link);
      let set = trackedProductsByShop.get(key);
      if (!set) {
        set = new Set();
        trackedProductsByShop.set(key, set);
      }
      set.add(product.id);
    }
  }

  const shopBuckets = new Map<
    string,
    {
      key: string;
      knownShopKey: string | null;
      name: string;
      sampleUrl: string | null;
      items: PocketRow[];
    }
  >();
  const rowsByProduct = new Map<string, PocketRow[]>();

  for (const product of input.products) {
    const watch = watchByProduct.get(product.id);
    const restock = restockByProduct.get(product.id) ?? null;
    const mark = markByProduct.get(product.id) ?? null;
    const isWanted = mark?.status === 'wanted';
    const watchBuyNow = isWatchBuyNow(watch);
    const watchShopKey =
      watch && (watch.url || watch.shop)
        ? resolveShopIdentity({ retailer: watch.shop ?? '', url: watch.url ?? '' }).key
        : null;

    const activeLinks = product.links.filter((link) => link.isActive);
    const linksByShop = new Map<
      string,
      { identity: ReturnType<typeof resolveShopIdentity>; links: LinkView[] }
    >();
    for (const link of activeLinks) {
      const identity = resolveShopIdentity(link);
      const bucket = linksByShop.get(identity.key);
      if (bucket) {
        bucket.links.push(link);
      } else {
        linksByShop.set(identity.key, { identity, links: [link] });
      }
    }

    const thumb = productThumb(product);
    const goal = product.targetPrice !== null && product.targetPrice > 0 ? product.targetPrice : null;
    const showOwnedAction = isWanted || mark !== null || brandOf(product.name) !== 'Other';

    // Handle products with no active shop links when still Restock due or Wanted.
    if (linksByShop.size === 0) {
      const reasons: PocketReason[] = [];
      if (restock) reasons.push('restock_due');
      if (isWanted) reasons.push('wanted');
      if (reasons.length === 0) continue;

      const row: PocketRow = {
        key: `${product.id}:other`,
        productId: product.id,
        name: product.name,
        categoryName: product.categoryName,
        thumb,
        shopKey: 'other',
        knownShopKey: null,
        shopName: 'Other',
        shopUrl: null,
        freshPrice: null,
        displayPrice: null,
        isStale: false,
        staleAt: null,
        isUnavailable: false,
        unitPrice: null,
        packSize: null,
        usual: watch?.usual ?? null,
        low90: watch ? ninetyDayLow(watch.points, null, now) : null,
        goal,
        reasons: sortReasons(reasons),
        savingPct: null,
        restockDaysOverdue: restock?.daysOverdue ?? null,
        restockEveryDays: restock?.everyDays ?? null,
        collectionStatus: mark?.status ?? null,
        collectionQuantity: mark?.quantity ?? 1,
        collectionNote: mark?.note ?? null,
        showOwnedAction
      };
      addRow(row);
      continue;
    }

    for (const { identity, links } of linksByShop.values()) {
      const decision = resolveCardPrice({ links, checkState: product.checkState });
      const leadLink = decision.cheapestFreshLink ?? decision.headlineLink ?? links[0] ?? null;
      const freshPrice = decision.cheapestFreshLink?.latestPrice ?? null;
      const isStale = freshPrice === null && decision.headline.kind === 'stale';
      const displayPrice =
        freshPrice !== null
          ? freshPrice
          : decision.headline.kind === 'stale'
            ? decision.headline.price
            : null;
      const staleAt = decision.headline.kind === 'stale' ? decision.headline.lastSeenAt : null;

      const matchesWatchShop = Boolean(watch && watchShopKey && watchShopKey === identity.key);
      const belowGoal = freshPrice !== null && goal !== null && freshPrice <= goal;
      const buyNowHere = watchBuyNow && matchesWatchShop;

      const reasons: PocketReason[] = [];
      if (belowGoal) reasons.push('below_goal');
      if (buyNowHere) reasons.push('buy_now');
      if (restock) reasons.push('restock_due');
      if (isWanted) reasons.push('wanted');

      if (reasons.length === 0) continue;

      const usual = matchesWatchShop ? (watch?.usual ?? null) : null;
      const low90 = matchesWatchShop && watch ? ninetyDayLow(watch.points, freshPrice, now) : null;
      const savingPct =
        matchesWatchShop && watch?.saving !== null && watch?.saving !== undefined
          ? watch.saving
          : belowGoal && goal !== null && freshPrice !== null && goal > 0
            ? Math.max(0, (goal - freshPrice) / goal)
            : null;

      const row: PocketRow = {
        key: `${product.id}:${identity.key}`,
        productId: product.id,
        name: product.name,
        categoryName: product.categoryName,
        thumb,
        shopKey: identity.key,
        knownShopKey: identity.knownShopKey,
        shopName: identity.name,
        shopUrl: leadLink?.url ?? null,
        freshPrice,
        displayPrice,
        isStale,
        staleAt,
        isUnavailable: decision.allUnavailable,
        unitPrice: computeUnitPrice(leadLink, product.name, displayPrice),
        packSize: leadLink?.packSize ?? null,
        usual,
        low90,
        goal,
        reasons: sortReasons(reasons),
        savingPct,
        restockDaysOverdue: restock?.daysOverdue ?? null,
        restockEveryDays: restock?.everyDays ?? null,
        collectionStatus: mark?.status ?? null,
        collectionQuantity: mark?.quantity ?? 1,
        collectionNote: mark?.note ?? null,
        showOwnedAction
      };
      addRow(row);
    }
  }

  function addRow(row: PocketRow) {
    let bucket = shopBuckets.get(row.shopKey);
    if (!bucket) {
      bucket = {
        key: row.shopKey,
        knownShopKey: row.knownShopKey,
        name: row.shopName,
        sampleUrl: row.shopUrl,
        items: []
      };
      shopBuckets.set(row.shopKey, bucket);
    } else if (!bucket.sampleUrl && row.shopUrl) {
      bucket.sampleUrl = row.shopUrl;
    }
    bucket.items.push(row);

    const list = rowsByProduct.get(row.productId);
    if (list) list.push(row);
    else rowsByProduct.set(row.productId, [row]);
  }

  const shops: PocketShopGroup[] = [...shopBuckets.values()]
    .map((bucket) => ({
      ...bucket,
      trackedCount: trackedProductsByShop.get(bucket.key)?.size ?? bucket.items.length,
      items: bucket.items.sort(comparePocketRows)
    }))
    .sort(compareShopGroups);

  const allItems = [...rowsByProduct.values()]
    .map(pickBestRowForProduct)
    .sort(comparePocketRows);

  return {
    allItems,
    shops,
    totalCount: allItems.length
  };
}

/**
 * Compact secondary facts shown under a Pocket row: unit price, Usual, 90d low, and Goal.
 * Omits Usual or 90d low when it equals the currently shown price so the same number is not repeated.
 */
export function buildPocketFacts(
  row: Pick<PocketRow, 'freshPrice' | 'displayPrice' | 'isStale' | 'unitPrice' | 'usual' | 'low90' | 'goal'>,
  formatPrice: (value: number) => string,
  formatUnit: (unit: UnitPrice) => string
): string[] {
  const shownPrice =
    row.freshPrice !== null ? row.freshPrice : row.isStale ? row.displayPrice : null;
  const shownLabel = shownPrice !== null ? formatPrice(shownPrice) : null;
  const differsFromShown = (value: number): boolean => {
    if (shownPrice === null) return true;
    if (Math.round(value * 100) === Math.round(shownPrice * 100)) return false;
    return formatPrice(value) !== shownLabel;
  };

  const facts: string[] = [];
  if (row.unitPrice) facts.push(formatUnit(row.unitPrice));
  if (row.usual !== null && differsFromShown(row.usual)) {
    facts.push(`Usual ${formatPrice(row.usual)}`);
  }
  if (row.low90 !== null && differsFromShown(row.low90)) {
    facts.push(`90d low ${formatPrice(row.low90)}`);
  }
  if (row.goal !== null) {
    facts.push(`Goal ${formatMoney(row.goal)}`);
  }
  return facts;
}
