import type { SupabaseClient } from '@supabase/supabase-js';

import { resolveCardPrice } from '@/lib/cardState';
import { smallerPackForView } from '@/lib/packSize';
import { MAX_DAILY_ROWS, PAGE_SIZE, type PricePoint } from '@/lib/priceInsight';
import { fetchProducts } from '@/lib/queries';
import type { DailyPriceRow } from '@/lib/sparkline';
import type { LinkView, ProductView } from '@/lib/types';
import {
  judgeItem,
  saleCalendar,
  watchSections,
  type SaleCalendarWeek,
  type WatchItem,
  type WatchSections
} from '@/lib/watch';

const DAY_MS = 86_400_000;
const HISTORY_DAYS = 180;
const BACK_IN_STOCK_DAYS = 14;
const OUT_OF_STOCK_LIMIT = 500;

export type DailyRow = { link_id: string; day: string; min_price: number | string; last_at: string };
export type ProductDailyRow = { product_id: string; day: string; min_price: number | string };
type StatsRow = { link_id: string; all_time_low: number | string | null; all_time_low_at: string | null };

export async function loadDaily(
  db: SupabaseClient,
  linkIds: string[],
  fromDay: string,
  maxRows = MAX_DAILY_ROWS
): Promise<DailyRow[]> {
  if (linkIds.length === 0) return [];
  const rows: DailyRow[] = [];
  for (let offset = 0; offset < maxRows; offset += PAGE_SIZE) {
    const { data, error } = await db
      .from('price_link_daily')
      .select('link_id, day, min_price, last_at')
      .in('link_id', linkIds)
      .gte('day', fromDay)
      .order('day', { ascending: true })
      .order('link_id', { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);
    if (error) throw new Error('Could not load price history.');
    const page = (data ?? []) as DailyRow[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
  }
  return rows;
}

async function loadProductDailyPages<T>(
  productIds: string[],
  maxRows: number,
  fetchPage: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>
): Promise<T[]> {
  if (productIds.length === 0) return [];
  const rows: T[] = [];
  for (let offset = 0; offset < maxRows; offset += PAGE_SIZE) {
    const { data, error } = await fetchPage(offset, offset + PAGE_SIZE - 1);
    if (error) return [];
    const page = (data ?? []) as T[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
  }
  return rows;
}

export function loadProductDailyForDeals(
  db: SupabaseClient,
  productIds: string[],
  fromDay: string,
  maxRows = MAX_DAILY_ROWS
): Promise<DailyPriceRow[]> {
  return loadProductDailyPages<DailyPriceRow>(productIds, maxRows, (from, to) =>
    db
      .from('price_link_daily')
      .select('link_id, product_id, day, min_price')
      .in('product_id', productIds)
      .gte('day', fromDay)
      .range(from, to)
  );
}

/** Keeps the single `.order('day', { ascending: true })` so intra-day order matches the prior query. */
export function loadProductDailyForWorthALook(
  db: SupabaseClient,
  productIds: string[],
  fromDay: string,
  maxRows = MAX_DAILY_ROWS
): Promise<ProductDailyRow[]> {
  return loadProductDailyPages<ProductDailyRow>(productIds, maxRows, (from, to) =>
    db
      .from('price_link_daily')
      .select('product_id, day, min_price')
      .in('product_id', productIds)
      .gte('day', fromDay)
      .order('day', { ascending: true })
      .range(from, to)
  );
}

export async function loadOutOfStockEvents(
  db: SupabaseClient,
  linkIds: string[],
  since: string
): Promise<Map<string, string>> {
  const lastOutOfStock = new Map<string, string>();
  if (linkIds.length === 0) return lastOutOfStock;
  const { data } = await db
    .from('crawl_events')
    .select('link_id, created_at')
    .in('link_id', linkIds)
    .ilike('message', '%currently unavailable%')
    .gte('created_at', since)
    .order('created_at', { ascending: false })
    .limit(OUT_OF_STOCK_LIMIT);
  for (const row of (data ?? []) as { link_id: string; created_at: string }[]) {
    if (!lastOutOfStock.has(row.link_id)) lastOutOfStock.set(row.link_id, row.created_at);
  }
  return lastOutOfStock;
}

export function findBackInStockLink(
  links: readonly LinkView[],
  lastOutOfStock: ReadonlyMap<string, string>
): LinkView | null {
  return (
    links.find((link) => {
      const out = lastOutOfStock.get(link.id);
      return (
        Boolean(out) &&
        link.stockStatus === 'in_stock' &&
        link.latestPrice !== null &&
        !link.priceStale &&
        (link.latestAt ?? '') > (out ?? '')
      );
    }) ?? null
  );
}

export type WatchView = {
  products: ProductView[];
  items: WatchItem[];
  sections: WatchSections;
  calendar: SaleCalendarWeek[];
};

/** Everything the Price watch page needs for one person, read-only. */
export async function loadWatch(db: SupabaseClient, userId: string, now = new Date()): Promise<WatchView> {
  const products = await fetchProducts(db, userId, { includeCheckStates: false });
  const linkIds = products.flatMap((product) => product.links.map((link) => link.id));
  if (linkIds.length === 0) return { products, items: [], sections: watchSections([], now), calendar: [] };

  const headByProductId = new Map<string, LinkView | null>();
  const headlineLinkIds: string[] = [];
  const seenHeadlineIds = new Set<string>();
  const backInStockCandidateIds: string[] = [];
  for (const product of products) {
    const head = resolveCardPrice({ links: product.links }).headlineLink ?? null;
    headByProductId.set(product.id, head);
    if (head && !seenHeadlineIds.has(head.id)) {
      seenHeadlineIds.add(head.id);
      headlineLinkIds.push(head.id);
    }
    for (const link of product.links) {
      if (link.stockStatus === 'in_stock' && link.latestPrice !== null && !link.priceStale) {
        backInStockCandidateIds.push(link.id);
      }
    }
  }

  const fromDay = new Date(now.getTime() - HISTORY_DAYS * DAY_MS).toISOString().slice(0, 10);
  const since = new Date(now.getTime() - BACK_IN_STOCK_DAYS * DAY_MS).toISOString();
  const [daily, stats, lastOutOfStock] = await Promise.all([
    loadDaily(db, headlineLinkIds, fromDay),
    db.from('price_link_stats').select('link_id, all_time_low, all_time_low_at').in('link_id', linkIds),
    loadOutOfStockEvents(db, backInStockCandidateIds, since)
  ]);

  const pointsByLink = new Map<string, PricePoint[]>();
  for (const row of daily) {
    const list = pointsByLink.get(row.link_id) ?? [];
    list.push({ at: row.last_at, price: Number(row.min_price) });
    pointsByLink.set(row.link_id, list);
  }
  const statsByLink = new Map(((stats.data ?? []) as StatsRow[]).map((row) => [row.link_id, row]));

  const items = products.map((product) => {
    const head = headByProductId.get(product.id) ?? null;
    let low: { price: number; at: string } | null = null;
    for (const link of product.links) {
      const row = statsByLink.get(link.id);
      const price = row?.all_time_low === null || row?.all_time_low === undefined ? null : Number(row.all_time_low);
      if (price !== null && row?.all_time_low_at && (!low || price < low.price)) low = { price, at: row.all_time_low_at };
    }
    const back = findBackInStockLink(product.links, lastOutOfStock);
    const price = head && !head.priceStale && head.stockStatus !== 'unavailable' ? head.latestPrice : null;
    // End the series at the price the card shows (the day's low can differ).
    const points = head ? [...(pointsByLink.get(head.id) ?? [])] : [];
    if (price !== null && head?.latestAt) {
      const last = points.at(-1);
      if (last && last.at.slice(0, 10) === head.latestAt.slice(0, 10)) points[points.length - 1] = { at: head.latestAt, price };
      else if (!last || last.at < head.latestAt) points.push({ at: head.latestAt, price });
    }
    const orderedLinks = head
      ? [head, ...product.links.filter((link) => link.id !== head.id)]
      : product.links;
    let shrunk: { shop: string; was: string; now: string; since: string } | null = null;
    for (const link of orderedLinks) {
      const info = smallerPackForView(link, now.getTime());
      if (info) {
        shrunk = { shop: link.retailer, ...info };
        break;
      }
    }
    return judgeItem(
      {
        id: product.id,
        name: product.name,
        shop: head?.retailer ?? null,
        url: head?.url ?? null,
        price,
        points,
        allTimeLow: low,
        backInStock: back ? { shop: back.retailer, at: back.latestAt ?? now.toISOString() } : null,
        smallerPack: shrunk
      },
      now
    );
  });
  return { products, items, sections: watchSections(items, now), calendar: saleCalendar(items, now) };
}
