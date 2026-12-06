// Shared weekend trip runs & read-only Partner view helpers.
// Pure logic only; DB loading lives in src/lib/tripRunData.ts.

import {
  planTrip,
  SHOP_GROUPS,
  summariseGroup,
  type CompareBy,
  type GroupRow,
  type GroupSummary,
  type ShopGroup,
  type TripPlan
} from './basket';
import { resolveCardPrice, type CardPriceDecision } from './cardState';
import {
  brandOf,
  COLLECTION_BRANDS,
  parseCarCount,
  pricePerCar,
  summariseCollection,
  type CollectionBrand,
  type CollectionMark,
  type CollectionSummary
} from './collection';
import type { Suggestion } from './restock';
import type { LinkView, ProductView } from './types';

export type TripRunStatus = 'active' | 'done';

export type TripRunItem = {
  productId: string;
  shopKey: string;
  checkedAt: string | null;
  checkedByLabel: string | null;
};

export type TripRun = {
  id: string;
  shopGroup: string;
  status: TripRunStatus;
  createdAt: string;
  updatedAt: string;
  items: TripRunItem[];
};

export type TripRunRow = {
  id: string;
  shop_group: string;
  status: string;
  created_at: string;
  updated_at: string;
};

export type TripRunItemRow = {
  trip_id: string;
  product_id: string;
  shop_key: string;
  checked_at: string | null;
  checked_by_label: string | null;
};

export type TripRunInput = {
  shopGroup: string;
  productIds: string[];
};

export type TripSuggestions = {
  buyNowIds: string[];
  restockDueIds: string[];
  recommendedIds: string[];
};

export type PartnerTab = 'list' | 'trip' | 'wanted';

export type SharedTripSection = {
  run: TripRun;
  group: ShopGroup;
  summary: GroupSummary;
  plan: TripPlan;
  checkedByProduct: Record<string, { checkedAt: string; checkedByLabel: string | null }>;
};

export type WantedEntry = {
  mark: CollectionMark;
  product: ProductView;
  brand: CollectionBrand;
  decision: CardPriceDecision<LinkView>;
  freshPrice: number | null;
  displayPrice: number | null;
  isStale: boolean;
  staleAt: string | null;
  shop: string | null;
  shopUrl: string | null;
  perCar: number | null;
  belowGoal: boolean;
};

export type WantedBrandGroup = {
  brand: CollectionBrand;
  items: WantedEntry[];
};

export type WantedCollectionView = {
  entries: WantedEntry[];
  groups: WantedBrandGroup[];
  summary: CollectionSummary;
};

export const MAX_TRIP_ITEMS = 200;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHOP_GROUP_BY_KEY = new Map<string, ShopGroup>(SHOP_GROUPS.map((group) => [group.key, group]));

export const isTripUuid = (value: unknown): value is string =>
  typeof value === 'string' && UUID_RE.test(value);

export const isValidShopGroup = (value: unknown): value is string =>
  typeof value === 'string' && SHOP_GROUP_BY_KEY.has(value);

export function shopGroupFor(key: string): ShopGroup | null {
  return SHOP_GROUP_BY_KEY.get(key) ?? null;
}

export function parseShopGroupParam(value: unknown): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  return isValidShopGroup(raw) ? raw : null;
}

export function parsePartnerTab(value: string | string[] | undefined): PartnerTab {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw === 'trip') return 'trip';
  if (raw === 'wanted') return 'wanted';
  return 'list';
}

export function parseTripRunInput(
  body: unknown
): { ok: true; value: TripRunInput } | { ok: false; error: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Send the trip details.' };
  }
  const raw = body as Record<string, unknown>;

  if (!isValidShopGroup(raw.shopGroup)) {
    return { ok: false, error: 'Shop group is not valid.' };
  }

  if (!Array.isArray(raw.productIds)) {
    return { ok: false, error: 'Pick at least one item for your trip.' };
  }

  const seen = new Set<string>();
  const productIds: string[] = [];
  for (const entry of raw.productIds) {
    if (!isTripUuid(entry)) {
      return { ok: false, error: 'One of the chosen items is not valid.' };
    }
    if (seen.has(entry)) continue;
    seen.add(entry);
    productIds.push(entry);
    if (productIds.length > MAX_TRIP_ITEMS) {
      return { ok: false, error: `A trip can have at most ${MAX_TRIP_ITEMS} items.` };
    }
  }

  if (productIds.length === 0) {
    return { ok: false, error: 'Pick at least one item for your trip.' };
  }

  return {
    ok: true,
    value: {
      shopGroup: raw.shopGroup,
      productIds
    }
  };
}

/** Combine trip_runs rows with their trip_run_items rows, newest updated first. */
export function assembleTripRuns(
  runRows: readonly TripRunRow[],
  itemRows: readonly TripRunItemRow[]
): TripRun[] {
  const itemsByTrip = new Map<string, TripRunItem[]>();
  for (const row of itemRows) {
    const list = itemsByTrip.get(row.trip_id) ?? [];
    list.push({
      productId: row.product_id,
      shopKey: row.shop_key,
      checkedAt: row.checked_at,
      checkedByLabel: row.checked_by_label
    });
    itemsByTrip.set(row.trip_id, list);
  }

  return runRows
    .map((row): TripRun => ({
      id: row.id,
      shopGroup: row.shop_group,
      status: row.status === 'done' ? 'done' : 'active',
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      items: itemsByTrip.get(row.id) ?? []
    }))
    .toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** Recompute a GroupSummary restricted strictly to the picked product IDs. */
export function filterSummaryForTrip(
  summary: GroupSummary,
  productIds: readonly string[]
): GroupSummary {
  const wanted = new Set(productIds);
  const pickedProducts = summary.rows
    .filter((row) => wanted.has(row.product.id))
    .map((row) => row.product);
  return summariseGroup(pickedProducts, summary.group, summary.compareBy);
}

/**
 * Resolve each picked product's planned shop_key within a shop group.
 * Drops IDs that are not tracked in that shop group (prevents stray/untracked items).
 */
export function resolveTripItemShops(
  products: readonly ProductView[],
  shopGroupKey: string,
  productIds: readonly string[],
  compareBy: CompareBy = 'price'
): Array<{ productId: string; shopKey: string }> {
  const group = shopGroupFor(shopGroupKey);
  if (!group || productIds.length === 0) return [];

  const wanted = new Set(productIds);
  const subset = products.filter((product) => wanted.has(product.id));
  if (subset.length === 0) return [];

  const summary = summariseGroup(subset, group, compareBy);
  const plan = planTrip(summary, compareBy);

  const shopByProduct = new Map<string, string>();
  for (const stop of plan.stops) {
    for (const item of stop.items) {
      shopByProduct.set(item.row.product.id, stop.shop.key);
    }
  }
  for (const row of plan.unpriced) {
    const trackedShop = group.shops.find((shop) => row.cells[shop.key]?.kind !== 'not_tracked');
    shopByProduct.set(row.product.id, trackedShop?.key ?? 'unpriced');
  }

  const ordered: Array<{ productId: string; shopKey: string }> = [];
  for (const id of productIds) {
    const shopKey = shopByProduct.get(id);
    if (shopKey) ordered.push({ productId: id, shopKey });
  }
  return ordered;
}

const normalizeName = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * Identify items in this shop group that are worth buying now or due for restock,
 * preserving group row order.
 */
export function suggestTripProductIds(input: {
  rows: readonly GroupRow[];
  buyNowProductIds: ReadonlySet<string>;
  restockSuggestions: readonly Suggestion[];
}): TripSuggestions {
  const restockById = new Set<string>();
  const restockByName = new Set<string>();
  for (const suggestion of input.restockSuggestions) {
    if (suggestion.productId) {
      restockById.add(suggestion.productId);
    } else if (suggestion.name.trim()) {
      restockByName.add(normalizeName(suggestion.name));
    }
  }

  const buyNowIds: string[] = [];
  const restockDueIds: string[] = [];
  const recommendedIds: string[] = [];

  for (const row of input.rows) {
    const id = row.product.id;
    const isBuyNow = input.buyNowProductIds.has(id);
    const isRestockDue =
      restockById.has(id) || restockByName.has(normalizeName(row.product.name));
    if (isBuyNow) buyNowIds.push(id);
    if (isRestockDue) restockDueIds.push(id);
    if (isBuyNow || isRestockDue) recommendedIds.push(id);
  }

  return { buyNowIds, restockDueIds, recommendedIds };
}

/** True when any fresh offer in this shop group is at or below the product's Goal price. */
export function isRowBelowGoal(row: GroupRow): boolean {
  const goal = row.product.targetPrice;
  if (goal === null || !Number.isFinite(goal)) return false;
  return Object.values(row.cells).some(
    (cell) => cell.kind === 'fresh' && cell.price <= goal
  );
}

/** Build read-only SharedTripSection entries for the Partner view (/s/[token]?tab=trip). */
export function buildSharedTrips(
  runs: readonly TripRun[],
  products: readonly ProductView[]
): SharedTripSection[] {
  const productMap = new Map(products.map((product) => [product.id, product]));
  const sections: SharedTripSection[] = [];

  const activeRuns = runs
    .filter((run) => run.status === 'active')
    .toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  for (const run of activeRuns) {
    const group = shopGroupFor(run.shopGroup);
    if (!group) continue;

    const pickedProducts: ProductView[] = [];
    const seen = new Set<string>();
    const checkedByProduct: SharedTripSection['checkedByProduct'] = {};

    for (const item of run.items) {
      const product = productMap.get(item.productId);
      if (!product || seen.has(product.id)) continue;
      seen.add(product.id);
      pickedProducts.push(product);
      if (item.checkedAt) {
        checkedByProduct[product.id] = {
          checkedAt: item.checkedAt,
          checkedByLabel: item.checkedByLabel
        };
      }
    }

    if (pickedProducts.length === 0) continue;

    const summary = summariseGroup(pickedProducts, group, 'price');
    if (summary.rows.length === 0) continue;

    const plan = planTrip(summary, 'price');
    sections.push({ run, group, summary, plan, checkedByProduct });
  }

  return sections;
}

/** Build read-only Wanted collection items grouped by brand for Partner view (/s/[token]?tab=wanted). */
export function buildWantedCollection(
  products: readonly ProductView[],
  marks: readonly CollectionMark[]
): WantedCollectionView {
  const productsById = new Map(products.map((product) => [product.id, product]));
  const entries: WantedEntry[] = [];

  for (const mark of marks) {
    if (mark.status !== 'wanted') continue;
    const product = productsById.get(mark.productId);
    if (!product) continue;

    const decision = resolveCardPrice({
      links: product.links,
      checkState: product.checkState
    });
    const freshPrice = decision.cheapestFreshLink?.latestPrice ?? null;
    const isStale = freshPrice === null && decision.headline.kind === 'stale';
    const displayPrice =
      freshPrice !== null
        ? freshPrice
        : decision.headline.kind === 'stale'
          ? decision.headline.price
          : null;
    const staleAt = decision.headline.kind === 'stale' ? decision.headline.lastSeenAt : null;
    const shop = decision.cheapestFreshLink?.retailer ?? decision.headlineLink?.retailer ?? null;
    const shopUrl = decision.cheapestFreshLink?.url ?? decision.headlineLink?.url ?? null;
    const carCount = parseCarCount(product.name);
    const perCar = carCount !== null && carCount > 1 ? pricePerCar(displayPrice, product.name) : null;
    const belowGoal =
      freshPrice !== null && product.targetPrice !== null && freshPrice <= product.targetPrice;

    entries.push({
      mark,
      product,
      brand: brandOf(product.name),
      decision,
      freshPrice,
      displayPrice,
      isStale,
      staleAt,
      shop,
      shopUrl,
      perCar,
      belowGoal
    });
  }

  const byBrand = new Map<CollectionBrand, WantedEntry[]>();
  for (const entry of entries) {
    const list = byBrand.get(entry.brand);
    if (list) list.push(entry);
    else byBrand.set(entry.brand, [entry]);
  }

  const groups: WantedBrandGroup[] = [];
  for (const brand of COLLECTION_BRANDS) {
    const items = byBrand.get(brand);
    if (!items || items.length === 0) continue;
    items.sort((a, b) => a.product.name.localeCompare(b.product.name));
    groups.push({ brand, items });
  }

  const summary = summariseCollection(
    entries.map((entry) => ({
      status: entry.mark.status,
      quantity: entry.mark.quantity,
      bestPrice: entry.freshPrice
    }))
  );

  return { entries, groups, summary };
}
