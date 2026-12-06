// Woolworths half-price cycle predictor.
// Pure logic over existing price history, Woolworths Wed-Tue promo periods,
// and usual-price series. Conservative: returns null when history is sparse,
// stale, irregular, not half price, or not Woolworths. Never invents dates.
import type { PricePoint } from '@/lib/priceInsight';
import { buildPromoPeriods, DEFAULT_PROMO, type PromoCycle } from '@/lib/promoPeriods';
import { retailerKey } from '@/lib/retailer';
import { computeUsualPrice, type UsualPriceResult } from '@/lib/usualPrice';

const DAY_MS = 86_400_000;
const MAX_LOOKBACK_DAYS = 730;

export const WOOLWORTHS_PROMO_CYCLE: PromoCycle = {
  retailer: 'Woolworths',
  ...DEFAULT_PROMO,
  isDefault: false
};

export const WOOLWORTHS_CYCLE_RULES = {
  /** Minimum discount vs usual price to count as half price (45%, matching PriceWatch). */
  minDiscount: 0.45,
  /** Upper bound so extreme clearance or scraper outliers are not treated as half-price specials. */
  maxDiscount: 0.6,
  /** Distinct half-price events required before predicting a cycle. */
  minEvents: 3,
  /** Allowed cycle lengths in Woolworths Wed-Tue promo weeks. */
  minCycleWeeks: 3,
  maxCycleWeeks: 5,
  /** Max deviation (in weeks) any gap may have from the estimated cycle length. */
  maxGapJitterWeeks: 1,
  /** Series with no price check within this many days is treated as stale. */
  maxStaleDays: 14,
  /** A predicted half-price week starting within this many days (or underway) counts as due. */
  dueWithinDays: 2,
  /** Small floating-point tolerance at the discount boundaries. */
  discountEpsilon: 1e-9
} as const;

export type WoolworthsCycleRules = typeof WOOLWORTHS_CYCLE_RULES;

export type WoolworthsHalfPriceEvent = {
  /** Sydney calendar date (YYYY-MM-DD) of the Wednesday starting this half-price promo week. */
  weekStart: string;
  /** Sydney calendar date (YYYY-MM-DD) of the Tuesday ending this half-price event. */
  weekEnd: string;
  /** Lowest price seen during this half-price event. */
  price: number;
  /** Usual price in force at that observation. */
  usualPrice: number;
  /** Discount share vs usual price, e.g. 0.5 = 50% off. */
  discount: number;
};

export type WoolworthsHalfPriceStatus = 'on_now' | 'due' | 'upcoming';

export type WoolworthsHalfPriceCycle = {
  /** Estimated cycle length in whole weeks (3, 4, or 5). */
  cycleWeeks: number;
  /** Shortest and longest observed gaps in weeks. */
  gapRangeWeeks: { min: number; max: number };
  /** Number of distinct half-price events used (>= 3). */
  eventsCount: number;
  /** Observed half-price events, oldest first. */
  events: WoolworthsHalfPriceEvent[];
  /** Typical (median) discount across observed half-price events. */
  typicalDiscount: number;
  /** Next likely Woolworths promo week start (Wednesday, YYYY-MM-DD in Australia/Sydney). */
  nextWindowStart: string;
  /** Next likely Woolworths promo week end (Tuesday, YYYY-MM-DD in Australia/Sydney). */
  nextWindowEnd: string;
  /** Whether the item is half price now, due now/shortly, or upcoming later. */
  status: WoolworthsHalfPriceStatus;
};

export type WoolworthsCycleInput = {
  shop: string | null | undefined;
  url?: string | null | undefined;
  points: readonly PricePoint[];
  /** Optional precomputed usual-price result to avoid recomputing when already known. */
  usual?: UsualPriceResult;
};

export type WoolworthsCycleHintCopy = {
  label: string;
  tipLabel: string;
  tipText: string;
};

const sydneyDayFormatter = new Intl.DateTimeFormat('en-CA', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  timeZone: 'Australia/Sydney'
});

const shortDateFormatter = new Intl.DateTimeFormat('en-AU', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC'
});

function sydneyIsoDay(date: Date): string {
  return sydneyDayFormatter.format(date);
}

function addIsoDays(isoDay: string, days: number): string {
  const [y, m, d] = isoDay.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function isoDaysBetween(fromIsoDay: string, toIsoDay: string): number {
  const [fy, fm, fd] = fromIsoDay.split('-').map(Number);
  const [ty, tm, td] = toIsoDay.split('-').map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / DAY_MS);
}

function median(values: number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function round4(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

/**
 * True only when the link belongs to Woolworths.
 * When a valid URL is supplied, its hostname is authoritative so mismatched
 * shop labels cannot misclassify another retailer as Woolworths.
 */
export function isWoolworthsLink(
  shop: string | null | undefined,
  url?: string | null | undefined
): boolean {
  const rawUrl = (url ?? '').trim();
  if (rawUrl) {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return retailerKey(rawUrl) === 'woolworths';
      }
    } catch {
      // Non-URL string: fall through to shop label check.
    }
  }
  return retailerKey(shop) === 'woolworths';
}

function isHalfPriceDiscount(discount: number, rules: WoolworthsCycleRules): boolean {
  return (
    discount >= rules.minDiscount - rules.discountEpsilon &&
    discount <= rules.maxDiscount + rules.discountEpsilon
  );
}

/**
 * Estimate a clear 3-5 week cycle length from integer week gaps.
 * Uses the mode; adjacent ties (e.g. [3, 4] or [4, 5]) resolve deterministically
 * to the longer gap (conservative). Irregular or out-of-range gaps return null.
 */
function resolveCycleWeeks(gaps: readonly number[], rules: WoolworthsCycleRules): number | null {
  if (gaps.length < rules.minEvents - 1) return null;
  const minGap = Math.min(...gaps);
  const maxGap = Math.max(...gaps);

  for (const gap of gaps) {
    if (gap < rules.minCycleWeeks || gap > rules.maxCycleWeeks) return null;
  }

  const counts = new Map<number, number>();
  for (const gap of gaps) {
    counts.set(gap, (counts.get(gap) ?? 0) + 1);
  }

  let maxCount = 0;
  for (const count of counts.values()) {
    if (count > maxCount) maxCount = count;
  }

  const modes: number[] = [];
  for (const [gap, count] of counts.entries()) {
    if (count === maxCount) modes.push(gap);
  }

  let cycleWeeks: number;
  if (modes.length === 1) {
    cycleWeeks = modes[0];
  } else {
    if (maxGap - minGap > rules.maxGapJitterWeeks) return null;
    // Adjacent tie (e.g. 3 vs 4, or 4 vs 5): pick the longer, more conservative cycle.
    cycleWeeks = Math.max(...modes);
  }

  if (cycleWeeks < rules.minCycleWeeks || cycleWeeks > rules.maxCycleWeeks) return null;
  if (gaps.some((gap) => Math.abs(gap - cycleWeeks) > rules.maxGapJitterWeeks)) return null;

  const tightSpread = maxGap - minGap <= rules.maxGapJitterWeeks;
  const majorityAtCycle = (counts.get(cycleWeeks) ?? 0) * 2 >= gaps.length;
  if (!tightSpread && !majorityAtCycle) return null;

  return cycleWeeks;
}

/**
 * Predict the next Woolworths half-price window from existing price history.
 * Conservative: returns null if not Woolworths, stale, fewer than 3 clear
 * half-price events, irregular gaps, or if the expected window already passed.
 */
export function predictWoolworthsHalfPrice(
  input: WoolworthsCycleInput,
  now = new Date(),
  rules: WoolworthsCycleRules = WOOLWORTHS_CYCLE_RULES
): WoolworthsHalfPriceCycle | null {
  if (!isWoolworthsLink(input.shop, input.url)) return null;

  const nowMs = now.getTime();
  if (!Number.isFinite(nowMs)) return null;

  const sorted = input.points
    .map((point) => ({ at: point.at, ms: Date.parse(point.at), price: point.price }))
    .filter((point) => Number.isFinite(point.ms) && Number.isFinite(point.price) && point.price > 0 && point.ms <= nowMs)
    .sort((a, b) => a.ms - b.ms || a.price - b.price || a.at.localeCompare(b.at));

  if (sorted.length === 0) return null;

  const latest = sorted[sorted.length - 1];
  if (nowMs - latest.ms > rules.maxStaleDays * DAY_MS) return null;

  const usual = input.usual ?? computeUsualPrice(sorted, { now });
  if (usual.lowConfidence || usual.series.length === 0) return null;

  const usualSteps = usual.series
    .map((step) => ({ ms: Date.parse(step.from), price: step.price }))
    .filter((step) => Number.isFinite(step.ms) && Number.isFinite(step.price) && step.price > 0);
  if (usualSteps.length === 0) return null;

  const usualAtMs = (ms: number): number => {
    let price = usualSteps[0].price;
    for (const step of usualSteps) {
      if (step.ms <= ms) price = step.price;
      else break;
    }
    return price;
  };

  const lookbackStartMs = Math.max(sorted[0].ms, nowMs - MAX_LOOKBACK_DAYS * DAY_MS);
  const fromIso = new Date(lookbackStartMs).toISOString();
  const { periods } = buildPromoPeriods(sorted, WOOLWORTHS_PROMO_CYCLE, fromIso, now.toISOString());
  if (periods.length === 0) return null;

  type InternalEvent = WoolworthsHalfPriceEvent & {
    startPeriodIndex: number;
    lastPeriodIndex: number;
  };

  const events: InternalEvent[] = [];
  let obsIndex = 0;

  for (let periodIndex = 0; periodIndex < periods.length; periodIndex += 1) {
    const period = periods[periodIndex];
    const startMs = Date.parse(period.start);
    const endMs = Date.parse(period.end);

    while (obsIndex < sorted.length && sorted[obsIndex].ms < startMs) obsIndex += 1;

    let best: { price: number; usualPrice: number; discount: number } | null = null;
    let cursor = obsIndex;
    while (cursor < sorted.length && sorted[cursor].ms < endMs) {
      const obs = sorted[cursor];
      const base = usualAtMs(obs.ms);
      if (base > 0) {
        const discount = (base - obs.price) / base;
        if (
          isHalfPriceDiscount(discount, rules) &&
          (!best || obs.price < best.price)
        ) {
          best = { price: obs.price, usualPrice: base, discount };
        }
      }
      cursor += 1;
    }
    obsIndex = cursor;

    if (!best) continue;

    const weekStart = period.start.slice(0, 10);
    const weekEnd = addIsoDays(weekStart, 6);
    const prev = events.at(-1);

    if (prev && periodIndex === prev.lastPeriodIndex + 1) {
      prev.lastPeriodIndex = periodIndex;
      prev.weekEnd = weekEnd;
      if (best.price < prev.price) {
        prev.price = best.price;
        prev.usualPrice = best.usualPrice;
        prev.discount = round4(best.discount);
      }
    } else {
      events.push({
        startPeriodIndex: periodIndex,
        lastPeriodIndex: periodIndex,
        weekStart,
        weekEnd,
        price: best.price,
        usualPrice: best.usualPrice,
        discount: round4(best.discount)
      });
    }
  }

  if (events.length < rules.minEvents) return null;

  const gaps = events.slice(1).map((event, index) => event.startPeriodIndex - events[index].startPeriodIndex);
  const cycleWeeks = resolveCycleWeeks(gaps, rules);
  if (cycleWeeks === null) return null;

  const lastEvent = events[events.length - 1];
  const todaySydney = sydneyIsoDay(now);
  const nextWindowStart = addIsoDays(lastEvent.weekStart, cycleWeeks * 7);
  const nextWindowEnd = addIsoDays(nextWindowStart, 6);

  // Conservative: never fast-forward past a missed half-price window.
  if (todaySydney > nextWindowEnd) return null;

  const latestUsual = usualAtMs(latest.ms);
  const latestDiscount = latestUsual > 0 ? (latestUsual - latest.price) / latestUsual : 0;
  const inLastEventWeek = todaySydney >= lastEvent.weekStart && todaySydney <= lastEvent.weekEnd;

  let status: WoolworthsHalfPriceStatus;
  if (inLastEventWeek && isHalfPriceDiscount(latestDiscount, rules)) {
    status = 'on_now';
  } else if (isoDaysBetween(todaySydney, nextWindowStart) <= rules.dueWithinDays) {
    status = 'due';
  } else {
    status = 'upcoming';
  }

  return {
    cycleWeeks,
    gapRangeWeeks: {
      min: Math.min(...gaps),
      max: Math.max(...gaps)
    },
    eventsCount: events.length,
    events: events.map(({ weekStart, weekEnd, price, usualPrice, discount }) => ({
      weekStart,
      weekEnd,
      price,
      usualPrice,
      discount
    })),
    typicalDiscount: round4(median(events.map((event) => event.discount))),
    nextWindowStart,
    nextWindowEnd,
    status
  };
}

function formatIsoShortDate(isoDay: string): string {
  const date = new Date(`${isoDay}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return isoDay;
  return shortDateFormatter.format(date);
}

function formatWindowRange(startIsoDay: string, endIsoDay: string): string {
  const startLabel = formatIsoShortDate(startIsoDay);
  const endLabel = formatIsoShortDate(endIsoDay);
  if (startIsoDay.slice(0, 7) === endIsoDay.slice(0, 7)) {
    const startDayNum = Number(startIsoDay.slice(8, 10));
    return `${startDayNum}–${endLabel}`;
  }
  return `${startLabel}–${endLabel}`;
}

/** Plain-language chip label and InfoTip text for Price watch. */
export function formatWoolworthsCycleHint(cycle: WoolworthsHalfPriceCycle): WoolworthsCycleHintCopy {
  const startLabel = formatIsoShortDate(cycle.nextWindowStart);
  const windowRange = formatWindowRange(cycle.nextWindowStart, cycle.nextWindowEnd);
  const cadence =
    cycle.gapRangeWeeks.min === cycle.gapRangeWeeks.max
      ? `every ${cycle.cycleWeeks} weeks`
      : `every ${cycle.gapRangeWeeks.min}–${cycle.gapRangeWeeks.max} weeks`;
  const tipLabel = 'About Woolworths half-price cycle';

  if (cycle.status === 'due') {
    return {
      label: 'Half price due',
      tipLabel,
      tipText: `Usually half price ${cadence} at Woolworths (seen ${cycle.eventsCount} times). Next likely week: ${windowRange}.`
    };
  }

  if (cycle.status === 'on_now') {
    return {
      label: `Half price often around ${startLabel}`,
      tipLabel,
      tipText: `Half price this week at Woolworths. Usually repeats ${cadence} (seen ${cycle.eventsCount} times); next likely week: ${windowRange}.`
    };
  }

  return {
    label: `Half price often around ${startLabel}`,
    tipLabel,
    tipText: `Usually half price ${cadence} at Woolworths (seen ${cycle.eventsCount} times). Next likely week: ${windowRange}.`
  };
}
