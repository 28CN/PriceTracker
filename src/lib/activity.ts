// Pure activity feed logic: price drops, goals reached, new series finds, and back in stock.
// No I/O: src/lib/activityData.ts loads rows under RLS and passes them in.
import { formatMoney } from '@/lib/format';
import { PRICE_FRESH_DAYS } from '@/lib/priceAge';
import { cleanHttpUrl } from '@/lib/productUrl';
import type { LinkView, ProductView } from '@/lib/types';

const DAY_MS = 86_400_000;
const PRICE_FRESH_MS = PRICE_FRESH_DAYS * DAY_MS;

export const ACTIVITY_WINDOW_DAYS = 30;
/** Extra lookback before the 30-day window so the first day in-window has a prior baseline. */
export const ACTIVITY_LOOKBACK_DAYS = 60;
export const MAX_ACTIVITY_ENTRIES = 100;

export const ACTIVITY_RULES = {
  /** Minimum relative fall vs the previous distinct day's price (3%). */
  minDropPct: 0.03,
  /** Minimum dollar fall vs the previous distinct day's price ($0.20). */
  minDropDollars: 0.2
} as const;

export type ActivityKind = 'drop' | 'goal' | 'find' | 'restock';
export type ActivityFilter = 'all' | ActivityKind;

export type ActivityEntry = {
  id: string;
  kind: ActivityKind;
  at: string;
  productId?: string;
  title: string;
  detail: string;
  price?: number;
  was?: number;
  url?: string;
  shop?: string;
};

export type ActivityDailyRow = {
  linkId: string;
  day: string;
  minPrice: number;
  lastAt: string;
};

export type ActivityFind = {
  id: string;
  series: string;
  title: string;
  retailer: string;
  url: string | null;
  price: number | null;
  createdAt: string;
};

export type ActivityInput = {
  products: readonly ProductView[];
  dailyRows: readonly ActivityDailyRow[];
  finds?: readonly ActivityFind[];
  /** Latest out-of-stock crawl event timestamp per link id (same rule as watchData). */
  lastOutOfStock?: ReadonlyMap<string, string> | Record<string, string>;
};

export type ActivityDayGroup = {
  /** YYYY-MM-DD in Australia/Perth. */
  day: string;
  /** 'Today', 'Yesterday', or 'd MMM' in Australia/Perth. */
  label: string;
  entries: ActivityEntry[];
};

const KIND_PRIORITY: Record<ActivityKind, number> = {
  goal: 0,
  drop: 1,
  restock: 2,
  find: 3
};

const perthDatePartsFormatter = new Intl.DateTimeFormat('en-AU', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  timeZone: 'Australia/Perth'
});

const perthShortDateFormatter = new Intl.DateTimeFormat('en-AU', {
  day: 'numeric',
  month: 'short',
  timeZone: 'Australia/Perth'
});

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

type PerthDayInfo = {
  key: string;
  dayNumber: number;
};

function perthDayInfo(date: Date): PerthDayInfo {
  const parts = perthDatePartsFormatter.formatToParts(date);
  const year = parts.find((part) => part.type === 'year')?.value ?? '1970';
  const month = parts.find((part) => part.type === 'month')?.value ?? '01';
  const day = parts.find((part) => part.type === 'day')?.value ?? '01';
  return {
    key: `${year}-${month}-${day}`,
    dayNumber: Math.floor(Date.UTC(Number(year), Number(month) - 1, Number(day)) / DAY_MS)
  };
}

/** Calendar day key (YYYY-MM-DD) in Australia/Perth. */
export function perthDayKey(iso: string): string | null {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return perthDayInfo(new Date(ms)).key;
}

/** Human day heading in Australia/Perth: 'Today', 'Yesterday', then 'd MMM'. */
export function formatActivityDay(iso: string, now: Date = new Date()): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const eventDate = new Date(ms);
  const diff = perthDayInfo(now).dayNumber - perthDayInfo(eventDate).dayNumber;
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return perthShortDateFormatter.format(eventDate);
}

/** Parse ?kind= query parameter safely on the server. */
export function parseActivityKind(raw: string | string[] | undefined): ActivityFilter {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value === 'drop' || value === 'goal' || value === 'find' || value === 'restock') {
    return value;
  }
  return 'all';
}

export function filterActivity(
  entries: readonly ActivityEntry[],
  filter: ActivityFilter
): ActivityEntry[] {
  if (filter === 'all') return [...entries];
  return entries.filter((entry) => entry.kind === filter);
}

export function countActivityByKind(
  entries: readonly ActivityEntry[]
): Record<ActivityFilter, number> {
  const counts: Record<ActivityFilter, number> = {
    all: entries.length,
    drop: 0,
    goal: 0,
    find: 0,
    restock: 0
  };
  for (const entry of entries) {
    counts[entry.kind] += 1;
  }
  return counts;
}

/** Group already-sorted entries by Australia/Perth calendar day. */
export function groupActivityByDay(
  entries: readonly ActivityEntry[],
  now: Date = new Date()
): ActivityDayGroup[] {
  const groups = new Map<string, ActivityDayGroup>();
  for (const entry of entries) {
    const day = perthDayKey(entry.at);
    if (!day) continue;
    const existing = groups.get(day);
    if (existing) {
      existing.entries.push(entry);
    } else {
      groups.set(day, {
        day,
        label: formatActivityDay(entry.at, now),
        entries: [entry]
      });
    }
  }
  return [...groups.values()];
}

function toOutOfStockMap(
  source: ActivityInput['lastOutOfStock']
): ReadonlyMap<string, string> {
  if (!source) return new Map();
  if (source instanceof Map) return source;
  return new Map(Object.entries(source));
}

function parseRowTime(row: ActivityDailyRow): { ms: number; at: string } | null {
  const fromLast = Date.parse(row.lastAt);
  if (Number.isFinite(fromLast)) {
    return { ms: fromLast, at: row.lastAt };
  }
  const fallbackAt = `${row.day}T12:00:00.000Z`;
  const fromDay = Date.parse(fallbackAt);
  return Number.isFinite(fromDay) ? { ms: fromDay, at: fallbackAt } : null;
}

type DayObs = {
  price: number;
  ms: number;
  at: string;
};

type DailyBest = {
  day: string;
  at: string;
  ms: number;
  price: number;
  link: LinkView;
};

function normaliseWords(raw: string): string[] {
  const cleaned = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\bhotwheels\b/g, 'hot wheels')
    .trim();
  return cleaned ? cleaned.split(/\s+/) : [];
}

function wordMatchesTitle(word: string, titleWords: ReadonlySet<string>): boolean {
  if (titleWords.has(word)) return true;
  if (
    word.length > 3 &&
    word.endsWith('s') &&
    !word.endsWith('ss') &&
    titleWords.has(word.slice(0, -1))
  ) {
    return true;
  }
  if (word.length > 2 && !word.endsWith('s') && titleWords.has(`${word}s`)) {
    return true;
  }
  return false;
}

/**
 * True when every word of `series` is already conveyed by `title` (ignoring case,
 * accents, punctuation, word order, simple pluralisation, and joined 2-word names
 * like HotWheels / PlayDoh), or when `series` adds no useful label.
 */
export function titleImpliesSeries(title: string, series: string): boolean {
  const seriesWords = normaliseWords(series);
  if (seriesWords.length === 0) return true;
  if (seriesWords.length === 1 && seriesWords[0] === 'followed') return true;

  const titleList = normaliseWords(title);
  if (titleList.length === 0) return false;

  const titleWords = new Set(titleList);
  const titlePairs = new Set<string>();
  for (let i = 0; i < titleList.length - 1; i += 1) {
    titlePairs.add(`${titleList[i]}${titleList[i + 1]}`);
  }

  for (let i = 0; i < seriesWords.length; i += 1) {
    const word = seriesWords[i];
    if (wordMatchesTitle(word, titleWords) || titlePairs.has(word)) {
      continue;
    }
    if (i + 1 < seriesWords.length) {
      const joined = `${word}${seriesWords[i + 1]}`;
      if (wordMatchesTitle(joined, titleWords)) {
        i += 1;
        continue;
      }
    }
    return false;
  }

  return true;
}

/** True when a find's series adds info beyond the product title and shop name. */
export function shouldShowFindSeries(
  title: string,
  series: string,
  shop?: string | null
): boolean {
  const trimmed = series.trim();
  if (!trimmed) return false;
  if (shop) {
    const normSeries = normaliseWords(trimmed).join(' ');
    const normShop = normaliseWords(shop).join(' ');
    if (normSeries && normSeries === normShop) return false;
  }
  return !titleImpliesSeries(title, trimmed);
}

/**
 * Derive up to 100 activity entries over the last 30 days, newest first:
 * - drop: cheapest fresh product price fell by >= 3% AND >= $0.20 vs previous distinct day
 * - goal: cheapest fresh product price crossed from above to at/below product.targetPrice
 * - find: new series_finds rows created in the 30-day window
 * - restock: link was out of stock and now has a fresh in-stock price (same rule as watchData)
 */
export function buildActivity(input: ActivityInput, now: Date = new Date()): ActivityEntry[] {
  const nowMs = now.getTime();
  if (!Number.isFinite(nowMs)) return [];
  const windowStartMs = nowMs - ACTIVITY_WINDOW_DAYS * DAY_MS;

  // Collapse daily lows per (linkId, Perth day), taking the day's min price and latest timestamp.
  const obsByLinkAndDay = new Map<string, Map<string, DayObs>>();
  for (const row of input.dailyRows) {
    if (!Number.isFinite(row.minPrice) || row.minPrice <= 0) continue;
    const parsed = parseRowTime(row);
    if (!parsed || parsed.ms > nowMs) continue;
    const day = perthDayInfo(new Date(parsed.ms)).key;
    const price = roundMoney(row.minPrice);

    let byDay = obsByLinkAndDay.get(row.linkId);
    if (!byDay) {
      byDay = new Map<string, DayObs>();
      obsByLinkAndDay.set(row.linkId, byDay);
    }
    const prev = byDay.get(day);
    if (!prev) {
      byDay.set(day, { price, ms: parsed.ms, at: parsed.at });
    } else {
      byDay.set(day, {
        price: Math.min(prev.price, price),
        ms: Math.max(prev.ms, parsed.ms),
        at: parsed.ms >= prev.ms ? parsed.at : prev.at
      });
    }
  }

  const outOfStockMap = toOutOfStockMap(input.lastOutOfStock);
  const entries: ActivityEntry[] = [];

  for (const product of input.products) {
    const activeLinks = product.links.filter((link) => link.isActive);

    // Build daily cheapest fresh series across active links for this product.
    const daysSet = new Set<string>();
    for (const link of activeLinks) {
      const byDay = obsByLinkAndDay.get(link.id);
      if (!byDay) continue;
      for (const day of byDay.keys()) {
        daysSet.add(day);
      }
    }

    const sortedDays = [...daysSet].sort((a, b) => a.localeCompare(b));
    const latestByLink = new Map<string, { price: number; ms: number; at: string; link: LinkView }>();
    const dailyBest: DailyBest[] = [];

    for (const day of sortedDays) {
      let dayMs = -Infinity;
      let dayAt = '';
      const observedToday = new Set<string>();

      for (const link of activeLinks) {
        const obs = obsByLinkAndDay.get(link.id)?.get(day);
        if (!obs) continue;
        latestByLink.set(link.id, { price: obs.price, ms: obs.ms, at: obs.at, link });
        observedToday.add(link.id);
        if (obs.ms >= dayMs) {
          dayMs = obs.ms;
          dayAt = obs.at;
        }
      }

      if (!Number.isFinite(dayMs)) continue;

      let best: { price: number; ms: number; at: string; link: LinkView } | null = null;
      for (const candidate of latestByLink.values()) {
        if (dayMs - candidate.ms > PRICE_FRESH_MS) continue;
        if (!best || candidate.price < best.price) {
          best = candidate;
        } else if (candidate.price === best.price) {
          const candToday = observedToday.has(candidate.link.id);
          const bestToday = observedToday.has(best.link.id);
          if (candToday !== bestToday ? candToday : candidate.ms > best.ms) {
            best = candidate;
          }
        }
      }

      if (best) {
        dailyBest.push({
          day,
          at: observedToday.has(best.link.id) ? best.at : dayAt,
          ms: dayMs,
          price: best.price,
          link: best.link
        });
      }
    }

    for (let i = 1; i < dailyBest.length; i += 1) {
      const prev = dailyBest[i - 1];
      const curr = dailyBest[i];
      if (curr.ms < windowStartMs || curr.ms > nowMs) continue;

      const absDrop = roundMoney(prev.price - curr.price);
      const pctDrop = prev.price > 0 ? absDrop / prev.price : 0;
      const safeUrl = cleanHttpUrl(curr.link.url) ?? undefined;

      if (
        absDrop >= ACTIVITY_RULES.minDropDollars &&
        pctDrop >= ACTIVITY_RULES.minDropPct - 1e-9
      ) {
        entries.push({
          id: `drop:${product.id}:${curr.day}`,
          kind: 'drop',
          at: curr.at,
          productId: product.id,
          title: product.name,
          detail: `${formatMoney(prev.price)} → ${formatMoney(curr.price)}`,
          price: curr.price,
          was: prev.price,
          url: safeUrl,
          shop: curr.link.retailer
        });
      }

      if (
        product.targetPrice !== null &&
        product.targetPrice > 0 &&
        prev.price > product.targetPrice &&
        curr.price <= product.targetPrice
      ) {
        entries.push({
          id: `goal:${product.id}:${curr.day}`,
          kind: 'goal',
          at: curr.at,
          productId: product.id,
          title: product.name,
          detail: `Reached your ${formatMoney(product.targetPrice)} goal`,
          price: curr.price,
          was: prev.price,
          url: safeUrl,
          shop: curr.link.retailer
        });
      }
    }

    // Back in stock: same rule as watchData's backInStock.
    const back = product.links.find((link) => {
      const out = outOfStockMap.get(link.id);
      if (!out || link.stockStatus !== 'in_stock' || link.latestPrice === null || link.priceStale) {
        return false;
      }
      if (!link.latestAt) return false;
      const outMs = Date.parse(out);
      const latestMs = Date.parse(link.latestAt);
      if (!Number.isFinite(outMs) || !Number.isFinite(latestMs)) return false;
      return latestMs > outMs && latestMs >= windowStartMs && latestMs <= nowMs;
    });

    if (back && back.latestAt && back.latestPrice !== null) {
      entries.push({
        id: `restock:${product.id}:${back.id}`,
        kind: 'restock',
        at: back.latestAt,
        productId: product.id,
        title: product.name,
        detail: `${back.retailer} has it again`,
        price: roundMoney(back.latestPrice),
        url: cleanHttpUrl(back.url) ?? undefined,
        shop: back.retailer
      });
    }
  }

  for (const find of input.finds ?? []) {
    const ms = Date.parse(find.createdAt);
    if (!Number.isFinite(ms) || ms < windowStartMs || ms > nowMs) continue;
    const name = find.title.trim();
    if (!name) continue;
    const series = find.series.trim();
    const retailer = find.retailer.trim();
    const safeUrl = find.url ? cleanHttpUrl(find.url) ?? undefined : undefined;
    const price =
      find.price !== null && Number.isFinite(find.price) && find.price > 0
        ? roundMoney(find.price)
        : undefined;

    entries.push({
      id: `find:${find.id}`,
      kind: 'find',
      at: find.createdAt,
      title: name,
      detail: shouldShowFindSeries(name, series, retailer) ? series : '',
      price,
      url: safeUrl,
      shop: retailer || undefined
    });
  }

  entries.sort((a, b) => {
    const timeDiff = Date.parse(b.at) - Date.parse(a.at);
    if (timeDiff !== 0) return timeDiff;
    const kindDiff = KIND_PRIORITY[a.kind] - KIND_PRIORITY[b.kind];
    if (kindDiff !== 0) return kindDiff;
    return a.id.localeCompare(b.id);
  });

  return entries.slice(0, MAX_ACTIVITY_ENTRIES);
}
