import type { OverviewResponse } from '@/lib/overview';
import type { ProductView } from '@/lib/types';

export type ProductSortMode = 'default' | 'biggest-drop' | 'vs-usual';

export const PRODUCT_SORT_STORAGE_KEY = 'pt-sort';

export type ProductPriceMetrics = {
  /** (previousPrice - currentPrice) / previousPrice, e.g. 0.25 = 25% drop. */
  dropPct?: number | null;
  /** (usualPrice - currentPrice) / usualPrice, e.g. 0.25 = 25% below usual. */
  discountVsUsual?: number | null;
  /** Previous lowest price, used if dropPct is omitted. */
  previousPrice?: number | null;
  /** Current usual price, used if discountVsUsual is omitted. */
  usualPrice?: number | null;
};

export type ProductPriceMetricsMap = Readonly<Record<string, ProductPriceMetrics>>;

export function parseProductSortMode(value: unknown): ProductSortMode {
  if (value === 'biggest-drop' || value === 'vs-usual') {
    return value;
  }
  return 'default';
}

export function metricsFromOverview(
  overview: OverviewResponse | null | undefined
): ProductPriceMetricsMap {
  if (!overview) return {};
  if (overview.productMetrics) return overview.productMetrics;
  const fallback: Record<string, ProductPriceMetrics> = {};
  for (const entry of overview.biggestDrops) {
    if (Number.isFinite(entry.oldPrice) && entry.oldPrice > 0 && Number.isFinite(entry.newPrice)) {
      fallback[entry.productId] = {
        previousPrice: entry.oldPrice,
        dropPct: Math.round(((entry.oldPrice - entry.newPrice) / entry.oldPrice) * 10_000) / 10_000
      };
    }
  }
  return fallback;
}

function roundRatio(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

export function productDropPct(
  product: ProductView,
  metrics?: ProductPriceMetricsMap
): number | null {
  if (product.lowestPrice === null || !Number.isFinite(product.lowestPrice)) {
    return null;
  }
  const entry = metrics?.[product.id];
  if (!entry) return null;
  if (typeof entry.dropPct === 'number' && Number.isFinite(entry.dropPct)) {
    return entry.dropPct;
  }
  if (
    typeof entry.previousPrice === 'number' &&
    Number.isFinite(entry.previousPrice) &&
    entry.previousPrice > 0
  ) {
    return roundRatio((entry.previousPrice - product.lowestPrice) / entry.previousPrice);
  }
  return null;
}

export function productDiscountVsUsual(
  product: ProductView,
  metrics?: ProductPriceMetricsMap
): number | null {
  if (product.lowestPrice === null || !Number.isFinite(product.lowestPrice)) {
    return null;
  }
  const entry = metrics?.[product.id];
  if (!entry) return null;
  if (typeof entry.discountVsUsual === 'number' && Number.isFinite(entry.discountVsUsual)) {
    return entry.discountVsUsual;
  }
  if (
    typeof entry.usualPrice === 'number' &&
    Number.isFinite(entry.usualPrice) &&
    entry.usualPrice > 0
  ) {
    return roundRatio((entry.usualPrice - product.lowestPrice) / entry.usualPrice);
  }
  return null;
}

function sortMetric(
  product: ProductView,
  mode: ProductSortMode,
  metrics?: ProductPriceMetricsMap
): number | null {
  if (mode === 'biggest-drop') return productDropPct(product, metrics);
  if (mode === 'vs-usual') return productDiscountVsUsual(product, metrics);
  return null;
}

function compareDefault(a: ProductView, b: ProductView): number {
  const hitDelta = Number(hitsTarget(b)) - Number(hitsTarget(a));
  if (hitDelta !== 0) {
    return hitDelta;
  }
  return a.name.localeCompare(b.name);
}

export function hitsTarget(product: ProductView): boolean {
  return (
    product.targetPrice !== null &&
    product.lowestPrice !== null &&
    product.lowestPrice <= product.targetPrice
  );
}

export function sortProducts(
  products: ProductView[],
  mode: ProductSortMode = 'default',
  metrics?: ProductPriceMetricsMap
): ProductView[] {
  if (mode === 'default') {
    return [...products].sort(compareDefault);
  }

  return [...products].sort((a, b) => {
    const aScore = sortMetric(a, mode, metrics);
    const bScore = sortMetric(b, mode, metrics);
    if (aScore !== null && bScore !== null) {
      if (aScore !== bScore) {
        return bScore - aScore;
      }
      return compareDefault(a, b);
    }
    if (aScore !== null) return -1;
    if (bScore !== null) return 1;
    return compareDefault(a, b);
  });
}

export type CategoryGroup = {
  category: string;
  categoryId?: string | null;
  products: ProductView[];
};

const CATEGORY_TONES = [
  'tone-mint',
  'tone-sky',
  'tone-peach',
  'tone-lilac',
  'tone-sand',
  'tone-rose',
  'tone-teal'
] as const;

/** Deterministic accent tone class for a category name. */
export function categoryTone(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return CATEGORY_TONES[hash % CATEGORY_TONES.length];
}

/** Group products by category (defaulting to 'Uncategorised') with items sorted per group. */
export function groupProductsByCategory(
  products: ProductView[],
  mode: ProductSortMode = 'default',
  metrics?: ProductPriceMetricsMap
): CategoryGroup[] {
  const grouped = new Map<string, ProductView[]>();
  for (const product of products) {
    const key = product.categoryName || 'Uncategorised';
    const bucket = grouped.get(key);
    if (bucket) {
      bucket.push(product);
    } else {
      grouped.set(key, [product]);
    }
  }
  return [...grouped.entries()].map(([category, items]) => ({
    category,
    categoryId: category === 'Uncategorised' ? null : (items[0]?.categoryId ?? null),
    products: sortProducts(items, mode, metrics)
  }));
}

function groupBestMetric(
  group: CategoryGroup,
  mode: ProductSortMode,
  metrics?: ProductPriceMetricsMap
): number | null {
  if (mode === 'default') return null;
  let best: number | null = null;
  for (const product of group.products) {
    const score = sortMetric(product, mode, metrics);
    if (score !== null && (best === null || score > best)) {
      best = score;
    }
  }
  return best;
}

/** Pinned keep their saved order; others use otherOrder, then active sort signal / deals, then name. */
export function sortCategoryGroups(
  groups: CategoryGroup[],
  pinned: string[],
  otherOrder: string[] = [],
  mode: ProductSortMode = 'default',
  metrics?: ProductPriceMetricsMap
): CategoryGroup[] {
  const pinRank = new Map(pinned.map((name, index) => [name, index]));
  const otherRank = new Map(otherOrder.map((name, index) => [name, index]));

  return [...groups].sort((a, b) => {
    const aPinned = pinRank.has(a.category);
    const bPinned = pinRank.has(b.category);
    if (aPinned && bPinned) {
      return (pinRank.get(a.category) ?? 0) - (pinRank.get(b.category) ?? 0);
    }
    if (aPinned !== bPinned) {
      return aPinned ? -1 : 1;
    }

    const aOther = otherRank.has(a.category);
    const bOther = otherRank.has(b.category);
    if (aOther && bOther) {
      return (otherRank.get(a.category) ?? 0) - (otherRank.get(b.category) ?? 0);
    }
    if (aOther !== bOther) {
      return aOther ? -1 : 1;
    }

    if (mode !== 'default') {
      const aBest = groupBestMetric(a, mode, metrics);
      const bBest = groupBestMetric(b, mode, metrics);
      if (aBest !== null && bBest !== null && aBest !== bBest) {
        return bBest - aBest;
      }
      if (aBest !== null && bBest === null) return -1;
      if (aBest === null && bBest !== null) return 1;
    }

    const aHit = a.products.some(hitsTarget);
    const bHit = b.products.some(hitsTarget);
    if (aHit !== bHit) {
      return aHit ? -1 : 1;
    }

    if (a.category === 'Uncategorised') return 1;
    if (b.category === 'Uncategorised') return -1;
    return a.category.localeCompare(b.category);
  });
}

export function moveItem<T>(items: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) {
    return items;
  }
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export function syncOrderList(preferred: string[], present: string[]): string[] {
  const presentSet = new Set(present);
  const kept = preferred.filter((name) => presentSet.has(name));
  const missing = present.filter((name) => !kept.includes(name));
  return [...kept, ...missing];
}
