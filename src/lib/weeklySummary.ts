// Pure weekly "what changed" summary logic for the Tracking page header.
// Uses existing OverviewResponse and ProductView data (no I/O, no DB changes).
import { resolveCardPrice } from '@/lib/cardState';
import { formatLastSeen } from '@/lib/format';
import type { OverviewEntry, OverviewResponse } from '@/lib/overview';
import { isLinkPaused } from '@/lib/pausedShops';
import type { ProductView } from '@/lib/types';

export type WeeklyChangeFactKind = 'drops' | 'newly-below-goal' | 'below-goal' | 'finds' | 'usual-rise';

export type WeeklyChangeFact = {
  kind: WeeklyChangeFactKind;
  count: number;
  label: string;
  tone: 'success' | 'brand' | 'warn' | 'neutral';
};

export type WeeklyTopDrop = {
  productId: string;
  name: string;
  retailer: string;
  oldPrice: number;
  newPrice: number;
  savedAmount: number;
  pctDrop: number;
};

export type WeeklySummaryModel =
  | { kind: 'loading' }
  | {
      kind: 'ready';
      hasChanges: boolean;
      facts: WeeklyChangeFact[];
      topDrop: WeeklyTopDrop | null;
      belowGoalCount: number;
      latestCheckedLabel: string | null;
      latestCheckedAt: string | null;
    };

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function plural(count: number, singular: string, pluralWord: string): string {
  return `${count} ${count === 1 ? singular : pluralWord}`;
}

function countLiveBelowGoal(products: readonly ProductView[]): number {
  let count = 0;
  for (const product of products) {
    if (product.targetPrice === null) continue;
    const { cheapestFreshLink } = resolveCardPrice({
      links: product.links,
      checkState: product.checkState
    });
    if (
      cheapestFreshLink &&
      cheapestFreshLink.latestPrice !== null &&
      cheapestFreshLink.latestPrice <= product.targetPrice
    ) {
      count += 1;
    }
  }
  return count;
}

function findLatestCheckedAt(products: readonly ProductView[]): string | null {
  let latestMs = -Infinity;
  let latestIso: string | null = null;
  for (const product of products) {
    for (const link of product.links) {
      if (!link.isActive || !link.latestAt) continue;
      if (isLinkPaused({ url: link.url, retailer: link.retailer })) continue;
      const ms = Date.parse(link.latestAt);
      if (Number.isFinite(ms) && ms > latestMs) {
        latestMs = ms;
        latestIso = link.latestAt;
      }
    }
  }
  return latestIso;
}

function buildTopDrop(entries: readonly OverviewEntry[]): WeeklyTopDrop | null {
  for (const entry of entries) {
    if (!Number.isFinite(entry.oldPrice) || !Number.isFinite(entry.newPrice)) continue;
    if (entry.oldPrice <= 0 || entry.newPrice >= entry.oldPrice) continue;
    const savedAmount = roundMoney(entry.oldPrice - entry.newPrice);
    if (savedAmount < 0.01) continue;
    const pctDrop = Math.round((savedAmount / entry.oldPrice) * 100);
    return {
      productId: entry.productId,
      name: entry.name,
      retailer: entry.retailer,
      oldPrice: entry.oldPrice,
      newPrice: entry.newPrice,
      savedAmount,
      pctDrop
    };
  }
  return null;
}

/**
 * Build the compact weekly "what changed" header summary from existing
 * overview and product data. Returns null when nothing is tracked or when
 * overview loading failed.
 */
export function buildWeeklySummary({
  overview,
  status,
  products,
  nowMs = Date.now()
}: {
  overview: OverviewResponse | null;
  status: 'loading' | 'ready' | 'error';
  products: readonly ProductView[];
  nowMs?: number;
}): WeeklySummaryModel | null {
  if (products.length === 0) return null;
  if (status === 'loading') return { kind: 'loading' };
  if (!overview) return null;

  const dropsCount = Math.max(0, overview.droppedThisWeekCount);
  const newlyBelowCount = overview.newlyBelowGoal.length;
  const belowGoalCount = countLiveBelowGoal(products);
  const findsCount = Math.max(0, overview.newFindsThisWeekCount ?? 0);
  const usualRisesCount = overview.usualPriceRises.length;

  const facts: WeeklyChangeFact[] = [];

  if (dropsCount > 0) {
    facts.push({
      kind: 'drops',
      count: dropsCount,
      label: plural(dropsCount, 'price drop', 'price drops'),
      tone: 'success'
    });
  }

  if (newlyBelowCount > 0) {
    facts.push({
      kind: 'newly-below-goal',
      count: newlyBelowCount,
      label: `${newlyBelowCount} newly below goal`,
      tone: 'success'
    });
  } else if (belowGoalCount > 0) {
    facts.push({
      kind: 'below-goal',
      count: belowGoalCount,
      label: `${belowGoalCount} below goal`,
      tone: 'success'
    });
  }

  if (findsCount > 0) {
    facts.push({
      kind: 'finds',
      count: findsCount,
      label: plural(findsCount, 'new series find', 'new series finds'),
      tone: 'brand'
    });
  }

  if (usualRisesCount > 0) {
    facts.push({
      kind: 'usual-rise',
      count: usualRisesCount,
      label: plural(usualRisesCount, 'usual price up', 'usual prices up'),
      tone: 'warn'
    });
  }

  const topDrop = buildTopDrop(overview.biggestDrops);
  const latestCheckedAt = findLatestCheckedAt(products);
  const latestCheckedLabel = latestCheckedAt ? formatLastSeen(latestCheckedAt, new Date(nowMs)) || null : null;
  const hasChanges =
    dropsCount > 0 || newlyBelowCount > 0 || findsCount > 0 || usualRisesCount > 0;

  return {
    kind: 'ready',
    hasChanges,
    facts,
    topDrop,
    belowGoalCount,
    latestCheckedLabel,
    latestCheckedAt
  };
}
