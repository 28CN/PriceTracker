// Pure found / missing collection progress summary derived strictly from existing
// collection_marks rows (owned = found, wanted = missing) and product case/wave info.
// Never invents dates or external counts.

import type { CaseGroupKey } from './caseWave';
import { COLLECTION_BRANDS, type CollectionBrand, type CollectionStatus } from './collection';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export type CollectionProgressRow = {
  productId: string;
  productName: string;
  status: CollectionStatus;
  quantity: number;
  brand: CollectionBrand;
  caseGroup: CaseGroupKey | null;
  freshPrice: number | null;
  belowGoal: boolean;
  updatedAt: string | null;
};

export type CollectionProgressGroup = {
  key: string;
  brand: CollectionBrand;
  caseLabel: string | null;
  label: string;
  foundCount: number;
  missingCount: number;
  totalCount: number;
  pctFound: number;
  complete: boolean;
  missingBelowGoalCount: number;
  missingCost: number;
  pricedMissingCount: number;
};

export type CollectionProgressSummary = {
  foundCount: number;
  missingCount: number;
  totalCount: number;
  pctFound: number;
  ownedCarsTotal: number;
  missingBelowGoalCount: number;
  firstBelowGoalProductId: string | null;
  missingCost: number;
  pricedMissingCount: number;
  updatedThisWeekCount: number;
  latestUpdatedAt: string | null;
  headline: string;
  groups: CollectionProgressGroup[];
  showBreakdown: boolean;
};

const cents = (value: number) => Math.round(value * 100) / 100;

function validPrice(value: number | null | undefined): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
  return value;
}

function parseTimestampMs(raw: string | null | undefined): number | null {
  if (!raw || typeof raw !== 'string') return null;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : null;
}

function groupPhaseRank(group: CollectionProgressGroup): number {
  if (group.foundCount > 0 && group.missingCount > 0) return 0; // In progress
  if (group.foundCount === 0 && group.missingCount > 0) return 1; // Missing only
  return 2; // Complete
}

function compareProgressGroups(a: CollectionProgressGroup, b: CollectionProgressGroup): number {
  const rankDiff = groupPhaseRank(a) - groupPhaseRank(b);
  if (rankDiff !== 0) return rankDiff;

  // In-progress sets: closest to completion first, then fewest missing.
  if (rankDiff === 0 && groupPhaseRank(a) === 0) {
    if (b.pctFound !== a.pctFound) return b.pctFound - a.pctFound;
    if (a.missingCount !== b.missingCount) return a.missingCount - b.missingCount;
  }

  if (b.missingBelowGoalCount !== a.missingBelowGoalCount) {
    return b.missingBelowGoalCount - a.missingBelowGoalCount;
  }
  if (b.totalCount !== a.totalCount) return b.totalCount - a.totalCount;
  return a.label.localeCompare(b.label);
}

function buildHeadline(foundCount: number, missingCount: number, totalCount: number): string {
  if (missingCount === 0 && foundCount > 0) {
    return `All ${foundCount} marked ${foundCount === 1 ? 'item' : 'items'} found`;
  }
  if (foundCount === 0 && missingCount > 0) {
    return `${missingCount} ${missingCount === 1 ? 'item' : 'items'} still missing`;
  }
  return `${foundCount} of ${totalCount} found`;
}

/**
 * Summarise overall and per-set (brand + case/wave) found vs missing progress from
 * existing collection_marks entries. Returns null when there are no marked items.
 */
export function summariseCollectionProgress(
  rows: readonly CollectionProgressRow[],
  nowMs: number = Date.now()
): CollectionProgressSummary | null {
  if (rows.length === 0) return null;

  let foundCount = 0;
  let missingCount = 0;
  let ownedCarsTotal = 0;
  let missingBelowGoalCount = 0;
  let missingCost = 0;
  let pricedMissingCount = 0;
  let updatedThisWeekCount = 0;
  let latestUpdatedMs: number | null = null;
  let latestUpdatedAt: string | null = null;

  const belowGoalWanted: Array<{ productId: string; price: number; name: string }> = [];
  const weekCutoffMs = nowMs - WEEK_MS;

  // Track which brands have any case/wave detected so brands without cases stay flat.
  const brandHasCase = new Set<CollectionBrand>();
  for (const row of rows) {
    if (row.caseGroup) brandHasCase.add(row.brand);
  }

  type GroupAccumulator = {
    key: string;
    brand: CollectionBrand;
    caseLabel: string | null;
    label: string;
    foundCount: number;
    missingCount: number;
    missingBelowGoalCount: number;
    missingCost: number;
    pricedMissingCount: number;
  };

  const buckets = new Map<string, GroupAccumulator>();

  for (const row of rows) {
    const price = validPrice(row.freshPrice);
    const updatedMs = parseTimestampMs(row.updatedAt);

    if (updatedMs !== null) {
      if (updatedMs >= weekCutoffMs && updatedMs <= nowMs + 60_000) {
        updatedThisWeekCount += 1;
      }
      if (latestUpdatedMs === null || updatedMs > latestUpdatedMs) {
        latestUpdatedMs = updatedMs;
        latestUpdatedAt = row.updatedAt;
      }
    }

    const useCases = brandHasCase.has(row.brand);
    const caseLabel = useCases ? (row.caseGroup ? row.caseGroup.label : 'Other items') : null;
    const key = useCases
      ? `${row.brand}::${row.caseGroup ? row.caseGroup.key : 'none'}`
      : `${row.brand}::all`;
    const label = caseLabel ? `${row.brand} · ${caseLabel}` : row.brand;

    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        key,
        brand: row.brand,
        caseLabel,
        label,
        foundCount: 0,
        missingCount: 0,
        missingBelowGoalCount: 0,
        missingCost: 0,
        pricedMissingCount: 0
      };
      buckets.set(key, bucket);
    }

    if (row.status === 'owned') {
      foundCount += 1;
      ownedCarsTotal += Math.max(1, Number.isFinite(row.quantity) ? Math.floor(row.quantity) : 1);
      bucket.foundCount += 1;
    } else {
      missingCount += 1;
      bucket.missingCount += 1;
      if (price !== null) {
        missingCost += price;
        pricedMissingCount += 1;
        bucket.missingCost += price;
        bucket.pricedMissingCount += 1;
      }
      if (row.belowGoal) {
        missingBelowGoalCount += 1;
        bucket.missingBelowGoalCount += 1;
        belowGoalWanted.push({
          productId: row.productId,
          price: price ?? Number.POSITIVE_INFINITY,
          name: row.productName
        });
      }
    }
  }

  belowGoalWanted.sort((a, b) => {
    if (a.price !== b.price) return a.price - b.price;
    return a.name.localeCompare(b.name);
  });

  const brandOrder = new Map<CollectionBrand, number>(
    COLLECTION_BRANDS.map((brand, idx) => [brand, idx])
  );

  const groups: CollectionProgressGroup[] = Array.from(buckets.values())
    .map((bucket) => {
      const totalCount = bucket.foundCount + bucket.missingCount;
      const pctFound = totalCount > 0 ? Math.round((bucket.foundCount / totalCount) * 100) : 0;
      return {
        key: bucket.key,
        brand: bucket.brand,
        caseLabel: bucket.caseLabel,
        label: bucket.label,
        foundCount: bucket.foundCount,
        missingCount: bucket.missingCount,
        totalCount,
        pctFound,
        complete: bucket.foundCount > 0 && bucket.missingCount === 0,
        missingBelowGoalCount: bucket.missingBelowGoalCount,
        missingCost: cents(bucket.missingCost),
        pricedMissingCount: bucket.pricedMissingCount
      };
    })
    .sort((a, b) => {
      const primary = compareProgressGroups(a, b);
      if (primary !== 0) return primary;
      return (brandOrder.get(a.brand) ?? 99) - (brandOrder.get(b.brand) ?? 99);
    });

  const totalCount = foundCount + missingCount;
  const pctFound = totalCount > 0 ? Math.round((foundCount / totalCount) * 100) : 0;
  const showBreakdown =
    groups.length >= 2 || (groups.length === 1 && groups[0].caseLabel !== null);

  return {
    foundCount,
    missingCount,
    totalCount,
    pctFound,
    ownedCarsTotal,
    missingBelowGoalCount,
    firstBelowGoalProductId: belowGoalWanted[0]?.productId ?? null,
    missingCost: cents(missingCost),
    pricedMissingCount,
    updatedThisWeekCount,
    latestUpdatedAt,
    headline: buildHeadline(foundCount, missingCount, totalCount),
    groups,
    showBreakdown
  };
}
