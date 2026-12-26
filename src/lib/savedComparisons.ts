// Saved comparisons: compare any 2–8 tracked products side by side across
// different brands, pack sizes, or shops by price or per unit.
// Pure logic only; persisted per user in user_preferences (zero DB migration).

import { isLinkPaused } from './pausedShops';
import { productThumb, type ThumbSource } from './productImage';
import type { Verdict } from './priceInsight';
import type { LinkView, ProductView } from './types';
import { linkUnitPrice, unitKindFor, type UnitPrice } from './unitPrice';
import type { PricePosition } from './watch';

export const SAVED_COMPARISONS_PREFERENCE_KEY = 'saved_comparisons';
export const MAX_SAVED_COMPARISONS = 12;
export const MIN_COMPARISON_ITEMS = 2;
export const MAX_COMPARISON_ITEMS = 8;
export const MAX_COMPARISON_NAME_LENGTH = 60;

export type ComparisonMode = 'price' | 'unit';

export type SavedComparison = {
  id: string;
  name: string;
  compareBy: ComparisonMode;
  productIds: string[];
  updatedAt: string;
};

export type ComparisonWatchSnapshot = {
  id: string;
  usual: number | null;
  saving: number | null;
  verdict: Verdict;
  allTimeLow: { price: number; at: string } | null;
  position: PricePosition | null;
};

export type ComparisonOfferState = 'fresh' | 'stale' | 'paused' | 'unavailable' | 'no_price';

export type ComparisonRow = {
  product: ProductView;
  thumb: ThumbSource | null;
  state: ComparisonOfferState;
  price: number | null;
  shop: string | null;
  shopUrl: string | null;
  checkedAt: string | null;
  isPaused: boolean;
  packSize: string | null;
  unitPrice: UnitPrice | null;
  usual: number | null;
  allTimeLow: { price: number; at: string } | null;
  realSale: boolean;
  belowGoal: boolean;
  isWinner: boolean;
  /** Dollar difference above the cheapest fresh option (when ranked by sticker price). */
  extraAmount: number | null;
  /** Per-unit dollar difference above the cheapest fresh option (when ranked by unit). */
  unitExtraAmount: number | null;
  /** Whole percent dearer than the cheapest fresh option. */
  extraPct: number | null;
  /** True when this row has a fresh active price and participates in ranking. */
  compared: boolean;
};

export type UnitFallbackReason = 'missing_units' | 'mixed_units' | null;

export type ComparisonEvaluation = {
  comparison: SavedComparison;
  effectiveBy: ComparisonMode;
  unitFallbackReason: UnitFallbackReason;
  unitPer: UnitPrice['per'] | null;
  rows: ComparisonRow[];
  comparedCount: number;
  missingProductCount: number;
  winner: ComparisonRow | null;
  isTie: boolean;
  /** Dollar spread between dearest and cheapest fresh item (sticker price mode). */
  maxSpreadAmount: number | null;
  /** Whole percent spread between dearest and cheapest fresh item. */
  maxSpreadPct: number | null;
};

export type QuickComparisonDraft = {
  key: string;
  name: string;
  compareBy: ComparisonMode;
  productIds: string[];
};

const SAFE_ID_RE = /^[a-z0-9_-]{1,80}$/i;
const cents = (value: number) => Math.round(value * 100);
const unitKey = (value: number) => Math.round(value * 10_000);

function toTimestamp(iso: string | null | undefined): number {
  if (!iso) return -Infinity;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? -Infinity : ms;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function normaliseName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (!trimmed || trimmed.length > MAX_COMPARISON_NAME_LENGTH) return null;
  return trimmed;
}

function normaliseProductIds(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'string') return null;
    const trimmed = entry.trim();
    if (!SAFE_ID_RE.test(trimmed)) return null;
    if (seen.has(trimmed)) continue;
    seen.add(trimmed);
    ids.push(trimmed);
  }
  if (ids.length < MIN_COMPARISON_ITEMS || ids.length > MAX_COMPARISON_ITEMS) {
    return null;
  }
  return ids;
}

function normaliseTimestamp(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const ms = Date.parse(raw);
  return Number.isNaN(ms) ? fallback : new Date(ms).toISOString();
}

function parseSingleComparisonLenient(raw: unknown, fallbackIso: string): SavedComparison | null {
  if (!isPlainObject(raw)) return null;
  if (typeof raw.id !== 'string' || !SAFE_ID_RE.test(raw.id.trim())) return null;
  const name = normaliseName(raw.name);
  if (!name) return null;
  const compareBy: ComparisonMode = raw.compareBy === 'unit' ? 'unit' : 'price';
  if (!Array.isArray(raw.productIds)) return null;
  const seen = new Set<string>();
  const productIds: string[] = [];
  for (const entry of raw.productIds) {
    if (typeof entry !== 'string') continue;
    const trimmed = entry.trim();
    if (!SAFE_ID_RE.test(trimmed) || seen.has(trimmed)) continue;
    seen.add(trimmed);
    productIds.push(trimmed);
    if (productIds.length >= MAX_COMPARISON_ITEMS) break;
  }
  if (productIds.length < MIN_COMPARISON_ITEMS) return null;
  return {
    id: raw.id.trim(),
    name,
    compareBy,
    productIds,
    updatedAt: normaliseTimestamp(raw.updatedAt, fallbackIso)
  };
}

/**
 * Fault-tolerant parser for the `saved_comparisons` JSON stored in `user_preferences`.
 * Drops malformed entries silently so older or partial preference shapes never break the page.
 */
export function parseSavedComparisons(
  raw: unknown,
  fallbackIso = '2026-01-01T00:00:00.000Z'
): SavedComparison[] {
  const list = Array.isArray(raw)
    ? raw
    : isPlainObject(raw) && Array.isArray(raw.comparisons)
      ? raw.comparisons
      : null;
  if (!list) return [];

  const seenIds = new Set<string>();
  const result: SavedComparison[] = [];
  for (const entry of list) {
    const parsed = parseSingleComparisonLenient(entry, fallbackIso);
    if (!parsed || seenIds.has(parsed.id)) continue;
    seenIds.add(parsed.id);
    result.push(parsed);
    if (result.length >= MAX_SAVED_COMPARISONS) break;
  }
  return result;
}

/**
 * Strict validator for PUT `/api/preferences/saved-comparisons` body `{ comparisons: SavedComparison[] }`.
 * Returns `null` when any entry is invalid or limits are exceeded.
 */
export function parseSavedComparisonsBody(
  body: unknown,
  nowIso: string = new Date().toISOString()
): SavedComparison[] | null {
  if (!isPlainObject(body) || !Array.isArray(body.comparisons)) return null;
  if (body.comparisons.length > MAX_SAVED_COMPARISONS) return null;

  const seenIds = new Set<string>();
  const result: SavedComparison[] = [];

  for (const entry of body.comparisons) {
    if (!isPlainObject(entry)) return null;
    if (typeof entry.id !== 'string' || !SAFE_ID_RE.test(entry.id.trim())) return null;
    const id = entry.id.trim();
    if (seenIds.has(id)) return null;

    const name = normaliseName(entry.name);
    if (!name) return null;

    if (entry.compareBy !== 'price' && entry.compareBy !== 'unit') return null;

    const productIds = normaliseProductIds(entry.productIds);
    if (!productIds) return null;

    seenIds.add(id);
    result.push({
      id,
      name,
      compareBy: entry.compareBy,
      productIds,
      updatedAt: normaliseTimestamp(entry.updatedAt, nowIso)
    });
  }

  return result;
}

export function createComparisonId(existingIds: readonly string[] = []): string {
  const taken = new Set(existingIds);
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const suffix = Math.random().toString(36).slice(2, 8);
    const id = `cmp-${Date.now().toString(36)}-${suffix}`;
    if (!taken.has(id)) return id;
  }
  return `cmp-${Date.now().toString(36)}-${existingIds.length + 1}`;
}

function canCompareAllUnits(units: readonly (UnitPrice | null)[]): UnitPrice['per'] | null {
  if (units.length < 2) return null;
  const first = units[0];
  if (!first) return null;
  const kind = unitKindFor(first);
  if (!units.every((unit) => unit !== null && unitKindFor(unit) === kind)) {
    return null;
  }
  return first.per;
}

type ResolvedProductOffer = {
  state: ComparisonOfferState;
  price: number | null;
  shop: string | null;
  shopUrl: string | null;
  checkedAt: string | null;
  isPaused: boolean;
  packSize: string | null;
  unitPrice: UnitPrice | null;
};

/**
 * Pick the best display offer for one tracked product inside a comparison.
 * Active, fresh, non-paused offers always beat stale or paused offers.
 * Stale and paused prices are still shown honestly (never hidden), but never win Cheapest.
 */
export function resolveProductOfferForComparison(
  product: ProductView,
  compareBy: ComparisonMode
): ResolvedProductOffer {
  const active = product.links.filter((link) => link.isActive);
  if (active.length === 0) {
    return {
      state: 'no_price',
      price: null,
      shop: null,
      shopUrl: null,
      checkedAt: null,
      isPaused: false,
      packSize: null,
      unitPrice: null
    };
  }

  const freshActive: Array<{ link: LinkView; unitPrice: UnitPrice | null }> = [];
  let newestStale: LinkView | null = null;
  let newestPaused: LinkView | null = null;
  let hasActiveUnavailable = false;

  for (const link of active) {
    const paused = isLinkPaused(link);
    if (paused) {
      if (link.latestPrice !== null && Number.isFinite(link.latestPrice)) {
        if (
          !newestPaused ||
          toTimestamp(link.latestAt) > toTimestamp(newestPaused.latestAt) ||
          (toTimestamp(link.latestAt) === toTimestamp(newestPaused.latestAt) &&
            link.latestPrice < (newestPaused.latestPrice as number))
        ) {
          newestPaused = link;
        }
      }
      continue;
    }

    if (link.stockStatus === 'unavailable') {
      hasActiveUnavailable = true;
      continue;
    }

    if (link.latestPrice === null || !Number.isFinite(link.latestPrice)) {
      continue;
    }

    if (!link.priceStale) {
      freshActive.push({
        link,
        unitPrice: linkUnitPrice(link, product.name)
      });
    } else if (
      !newestStale ||
      toTimestamp(link.latestAt) > toTimestamp(newestStale.latestAt) ||
      (toTimestamp(link.latestAt) === toTimestamp(newestStale.latestAt) &&
        link.latestPrice < (newestStale.latestPrice as number))
    ) {
      newestStale = link;
    }
  }

  if (freshActive.length > 0) {
    const useUnit =
      compareBy === 'unit' &&
      freshActive.length > 1 &&
      canCompareAllUnits(freshActive.map((entry) => entry.unitPrice)) !== null;

    let best = freshActive[0];
    for (let i = 1; i < freshActive.length; i += 1) {
      const candidate = freshActive[i];
      if (useUnit && candidate.unitPrice && best.unitPrice) {
        const candScore = unitKey(candidate.unitPrice.value);
        const bestScore = unitKey(best.unitPrice.value);
        if (
          candScore < bestScore ||
          (candScore === bestScore &&
            (candidate.link.latestPrice as number) < (best.link.latestPrice as number))
        ) {
          best = candidate;
        }
      } else if (
        (candidate.link.latestPrice as number) < (best.link.latestPrice as number) ||
        (candidate.link.latestPrice === best.link.latestPrice &&
          toTimestamp(candidate.link.latestAt) > toTimestamp(best.link.latestAt))
      ) {
        best = candidate;
      }
    }

    return {
      state: 'fresh',
      price: best.link.latestPrice as number,
      shop: best.link.retailer,
      shopUrl: best.link.url,
      checkedAt: best.link.latestAt,
      isPaused: false,
      packSize: best.link.packSize?.trim() || null,
      unitPrice: best.unitPrice
    };
  }

  if (newestStale) {
    return {
      state: 'stale',
      price: newestStale.latestPrice as number,
      shop: newestStale.retailer,
      shopUrl: newestStale.url,
      checkedAt: newestStale.latestAt,
      isPaused: false,
      packSize: newestStale.packSize?.trim() || null,
      unitPrice: linkUnitPrice(newestStale, product.name)
    };
  }

  if (newestPaused) {
    return {
      state: 'paused',
      price: newestPaused.latestPrice as number,
      shop: newestPaused.retailer,
      shopUrl: newestPaused.url,
      checkedAt: newestPaused.latestAt,
      isPaused: true,
      packSize: newestPaused.packSize?.trim() || null,
      unitPrice: linkUnitPrice(newestPaused, product.name)
    };
  }

  if (hasActiveUnavailable) {
    return {
      state: 'unavailable',
      price: null,
      shop: null,
      shopUrl: null,
      checkedAt: null,
      isPaused: false,
      packSize: null,
      unitPrice: null
    };
  }

  return {
    state: 'no_price',
    price: null,
    shop: null,
    shopUrl: null,
    checkedAt: null,
    isPaused: false,
    packSize: null,
    unitPrice: null
  };
}

/**
 * Evaluate one saved comparison against the user's current products and watch snapshots.
 * Pure, deterministic, never hides stale or paused prices.
 */
export function evaluateSavedComparison(
  comparison: SavedComparison,
  products: readonly ProductView[],
  watchByProductId: ReadonlyMap<string, ComparisonWatchSnapshot> = new Map()
): ComparisonEvaluation {
  const productsById = new Map(products.map((product) => [product.id, product]));
  let missingProductCount = 0;

  const baseRows: ComparisonRow[] = [];
  for (const id of comparison.productIds) {
    const product = productsById.get(id);
    if (!product) {
      missingProductCount += 1;
      continue;
    }
    const offer = resolveProductOfferForComparison(product, comparison.compareBy);
    const watch = watchByProductId.get(product.id);
    const belowGoal = Boolean(
      offer.state === 'fresh' &&
        offer.price !== null &&
        product.targetPrice !== null &&
        offer.price <= product.targetPrice
    );
    const realSale = Boolean(offer.state === 'fresh' && watch?.verdict === 'real_discount');

    baseRows.push({
      product,
      thumb: productThumb(product),
      state: offer.state,
      price: offer.price,
      shop: offer.shop,
      shopUrl: offer.shopUrl,
      checkedAt: offer.checkedAt,
      isPaused: offer.isPaused,
      packSize: offer.packSize,
      unitPrice: offer.unitPrice,
      usual: watch?.usual ?? null,
      allTimeLow: watch?.allTimeLow ?? null,
      realSale,
      belowGoal,
      isWinner: false,
      extraAmount: null,
      extraPct: null,
      unitExtraAmount: null,
      compared: false
    });
  }

  const freshRows = baseRows.filter((row) => row.state === 'fresh' && row.price !== null);
  const comparedCount = freshRows.length;

  let effectiveBy: ComparisonMode = comparison.compareBy;
  let unitFallbackReason: UnitFallbackReason = null;
  let unitPer: UnitPrice['per'] | null = null;

  if (comparison.compareBy === 'unit') {
    if (freshRows.length >= 2) {
      const sharedPer = canCompareAllUnits(freshRows.map((row) => row.unitPrice));
      if (sharedPer) {
        effectiveBy = 'unit';
        unitPer = sharedPer;
      } else {
        effectiveBy = 'price';
        unitFallbackReason = freshRows.some((row) => row.unitPrice === null)
          ? 'missing_units'
          : 'mixed_units';
      }
    } else {
      effectiveBy = 'price';
    }
  }

  let winner: ComparisonRow | null = null;
  let isTie = false;
  let maxSpreadAmount: number | null = null;
  let maxSpreadPct: number | null = null;

  if (freshRows.length >= 2) {
    const scoreOf = (row: ComparisonRow) =>
      effectiveBy === 'unit' && row.unitPrice
        ? unitKey(row.unitPrice.value)
        : cents(row.price as number);

    const scores = freshRows.map(scoreOf);
    const lowScore = Math.min(...scores);
    const highScore = Math.max(...scores);
    const atLow = freshRows.filter((row) => scoreOf(row) === lowScore);
    const lowRow = atLow[0];

    if (atLow.length === 1) {
      winner = lowRow;
      lowRow.isWinner = true;
    } else {
      isTie = true;
    }

    for (const row of freshRows) {
      row.compared = true;
      const score = scoreOf(row);
      if (score <= lowScore) continue;
      const pct = lowScore > 0 ? Math.round(((score - lowScore) / lowScore) * 100) : null;
      row.extraPct = pct !== null && pct > 0 ? pct : null;
      if (effectiveBy === 'unit' && row.unitPrice && lowRow.unitPrice) {
        const diff = Math.round((row.unitPrice.value - lowRow.unitPrice.value) * 1000) / 1000;
        row.unitExtraAmount = diff > 0 ? diff : null;
      } else if (row.price !== null && lowRow.price !== null) {
        const diff = (cents(row.price) - cents(lowRow.price)) / 100;
        row.extraAmount = diff > 0 ? diff : null;
      }
    }

    if (highScore > lowScore && lowScore > 0) {
      maxSpreadPct = Math.round(((highScore - lowScore) / lowScore) * 100);
      if (effectiveBy === 'price') {
        maxSpreadAmount = (highScore - lowScore) / 100;
      }
    }
  }

  const stateRank: Record<ComparisonOfferState, number> = {
    fresh: 0,
    stale: 1,
    paused: 2,
    unavailable: 3,
    no_price: 4
  };

  const rows = [...baseRows].sort((a, b) => {
    const rankDiff = stateRank[a.state] - stateRank[b.state];
    if (rankDiff !== 0) return rankDiff;
    if (a.state === 'fresh' && b.state === 'fresh') {
      if (effectiveBy === 'unit' && a.unitPrice && b.unitPrice) {
        const unitDiff = unitKey(a.unitPrice.value) - unitKey(b.unitPrice.value);
        if (unitDiff !== 0) return unitDiff;
      }
      const priceDiff = cents(a.price ?? 0) - cents(b.price ?? 0);
      if (priceDiff !== 0) return priceDiff;
    } else if (a.price !== null && b.price !== null) {
      const priceDiff = cents(a.price) - cents(b.price);
      if (priceDiff !== 0) return priceDiff;
    }
    return a.product.name.localeCompare(b.product.name);
  });

  return {
    comparison,
    effectiveBy,
    unitFallbackReason,
    unitPer,
    rows,
    comparedCount,
    missingProductCount,
    winner,
    isTie,
    maxSpreadAmount,
    maxSpreadPct
  };
}

/**
 * Up to 3 honest starter drafts derived purely from the user's own tracked categories
 * (for one-tap prefill when no saved comparisons exist yet). Never auto-saves.
 */
export function suggestQuickComparisonDrafts(
  products: readonly ProductView[]
): QuickComparisonDraft[] {
  const byCategory = new Map<string, ProductView[]>();
  for (const product of products) {
    const category = product.categoryName?.trim();
    if (!category) continue;
    const list = byCategory.get(category) ?? [];
    list.push(product);
    byCategory.set(category, list);
  }

  const drafts: QuickComparisonDraft[] = [];
  for (const [category, list] of [...byCategory.entries()].sort(
    (a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0])
  )) {
    if (list.length < MIN_COMPARISON_ITEMS) continue;
    const picked = list.slice(0, 6);
    const units = picked.map((product) => {
      const offer = resolveProductOfferForComparison(product, 'unit');
      return offer.unitPrice;
    });
    const compareBy: ComparisonMode = canCompareAllUnits(units) ? 'unit' : 'price';
    drafts.push({
      key: category.toLowerCase(),
      name: category.slice(0, MAX_COMPARISON_NAME_LENGTH),
      compareBy,
      productIds: picked.map((product) => product.id)
    });
    if (drafts.length >= 3) break;
  }

  return drafts;
}
