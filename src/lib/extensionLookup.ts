import { resolveCardPrice, type CardOffer } from '@/lib/cardState';
import { isStaleCheckedAt } from '@/lib/priceAge';
import { buildSeries } from '@/lib/priceInsight';
import { cleanHttpUrl } from '@/lib/productUrl';
import { shopDisplayName } from '@/lib/retailerMeta';
import { computeUsualPrice } from '@/lib/usualPrice';

export type ExtensionHistoryPoint = {
  d: string;
  p: number;
};

export type ExtensionTrackedSummary = {
  productId: string;
  name: string;
  categoryName: string | null;
  goal: number | null;
  current: number | null;
  lowest: number | null;
  usual: number | null;
  currency: 'AUD';
  history: ExtensionHistoryPoint[];
  linkId: string;
  retailer: string;
  openUrl: string;
};

export type LookupLinkCandidate = {
  id: string;
  product_id: string;
  url: string;
  retailer: string | null;
  is_active: boolean | null;
  stock_status?: string | null;
};

export type ExtensionStatsRow = {
  link_id: string;
  current_price: number | string | null;
  last_seen_at: string | null;
  all_time_low: number | string | null;
};

export type ExtensionDailyRow = {
  link_id: string;
  day: string;
  min_price: number | string;
  last_at: string;
};

const MAX_HISTORY_POINTS = 60;

function toNum(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Return a canonical URL with query params, hash, and trailing slash removed. */
export function stripQueryAndHash(rawUrl: string): string | null {
  const cleaned = cleanHttpUrl(rawUrl);
  if (!cleaned) return null;
  try {
    const parsed = new URL(cleaned);
    parsed.search = '';
    parsed.hash = '';
    if (parsed.pathname.length > 1 && parsed.pathname.endsWith('/')) {
      parsed.pathname = parsed.pathname.slice(0, -1);
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Match a shop URL against a user's tracked links:
 * 1. Exact cleaned URL equality (`cleanHttpUrl`).
 * 2. Fallback equality after removing query params and trailing slash.
 */
export function matchTrackedLink<T extends { url: string }>(
  links: readonly T[],
  targetUrl: string
): T | null {
  const cleanedTarget = cleanHttpUrl(targetUrl);
  if (!cleanedTarget) return null;

  for (const link of links) {
    if (cleanHttpUrl(link.url) === cleanedTarget) {
      return link;
    }
  }

  const bareTarget = stripQueryAndHash(cleanedTarget);
  if (!bareTarget) return null;

  for (const link of links) {
    if (stripQueryAndHash(link.url) === bareTarget) {
      return link;
    }
  }

  return null;
}

/**
 * Collapse per-link daily lows to the lowest price per day across all links,
 * sorted ascending by YYYY-MM-DD and capped at `maxPoints` (default 60).
 */
export function compactDailyHistory(
  rows: readonly { day: string; min_price: number | string }[],
  maxPoints = MAX_HISTORY_POINTS
): ExtensionHistoryPoint[] {
  const byDay = new Map<string, number>();
  for (const row of rows) {
    const day = typeof row.day === 'string' ? row.day.slice(0, 10) : '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
    const price = toNum(row.min_price);
    if (price === null || price <= 0) continue;
    const prev = byDay.get(day);
    if (prev === undefined || price < prev) {
      byDay.set(day, Math.round(price * 100) / 100);
    }
  }

  const points: ExtensionHistoryPoint[] = [...byDay.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([d, p]) => ({ d, p }));

  if (points.length <= maxPoints || maxPoints < 2) {
    return points.slice(0, Math.max(0, maxPoints));
  }

  const sampled: ExtensionHistoryPoint[] = [];
  const lastIndex = points.length - 1;
  for (let i = 0; i < maxPoints; i += 1) {
    const index = Math.round((i * lastIndex) / (maxPoints - 1));
    sampled.push(points[index]);
  }
  return sampled;
}

export function buildOpenProductUrl(siteUrl: string, productId: string): string {
  const base = siteUrl.replace(/\/+$/, '');
  return `${base}/#p-${encodeURIComponent(productId)}`;
}

/** Build the compact tracked product summary returned by /api/extension/lookup and /track. */
export function buildExtensionTrackedSummary(input: {
  product: { id: string; name: string; target_price: number | string | null };
  categoryName: string | null;
  matchedLink: { id: string; url: string; retailer: string | null };
  productLinks: readonly LookupLinkCandidate[];
  statsRows: readonly ExtensionStatsRow[];
  dailyRows: readonly ExtensionDailyRow[];
  siteUrl: string;
  now?: Date;
}): ExtensionTrackedSummary {
  const now = input.now ?? new Date();
  const statsByLink = new Map(input.statsRows.map((row) => [row.link_id, row]));

  const series = buildSeries(
    input.dailyRows.map((row) => ({
      linkId: row.link_id,
      price: row.min_price,
      createdAt: row.last_at
    }))
  );
  const seriesByLink = new Map(series.map((s) => [s.linkId, s.points]));

  const offers: CardOffer[] = input.productLinks.map((link) => {
    const stats = statsByLink.get(link.id);
    const linkPoints = seriesByLink.get(link.id) ?? [];
    const stockStatus =
      link.stock_status === 'unavailable' || link.stock_status === 'in_stock'
        ? link.stock_status
        : 'unknown';
    const latestPrice =
      stockStatus === 'unavailable'
        ? null
        : (toNum(stats?.current_price) ?? linkPoints.at(-1)?.price ?? null);
    const latestAt =
      (typeof stats?.last_seen_at === 'string' ? stats.last_seen_at : null) ??
      linkPoints.at(-1)?.at ??
      null;
    return {
      id: link.id,
      retailer: link.retailer ?? '',
      url: link.url,
      isActive: link.is_active !== false,
      stockStatus,
      latestPrice,
      priceStale: latestPrice !== null && isStaleCheckedAt(latestAt, now.getTime()),
      latestAt
    };
  });

  const resolved = resolveCardPrice({ links: offers });
  const current =
    resolved.headline.kind === 'price' || resolved.headline.kind === 'stale'
      ? resolved.headline.price
      : null;
  const leadingLinkId = resolved.headlineLink?.id ?? input.matchedLink.id;

  const history = compactDailyHistory(input.dailyRows, MAX_HISTORY_POINTS);

  let lowest: number | null = null;
  for (const row of input.statsRows) {
    const low = toNum(row.all_time_low);
    if (low !== null && low > 0 && (lowest === null || low < lowest)) {
      lowest = Math.round(low * 100) / 100;
    }
  }
  if (lowest === null) {
    for (const point of history) {
      if (lowest === null || point.p < lowest) {
        lowest = point.p;
      }
    }
  }

  const usualSourcePoints =
    seriesByLink.get(leadingLinkId) ??
    seriesByLink.get(input.matchedLink.id) ??
    history.map((h) => ({ at: `${h.d}T00:00:00Z`, price: h.p }));
  const usual = computeUsualPrice(usualSourcePoints, { now }).currentUsual;

  return {
    productId: input.product.id,
    name: input.product.name,
    categoryName: input.categoryName,
    goal: toNum(input.product.target_price),
    current,
    lowest,
    usual,
    currency: 'AUD',
    history,
    linkId: input.matchedLink.id,
    retailer: shopDisplayName(input.matchedLink.retailer, input.matchedLink.url) || 'Shop',
    openUrl: buildOpenProductUrl(input.siteUrl, input.product.id)
  };
}
