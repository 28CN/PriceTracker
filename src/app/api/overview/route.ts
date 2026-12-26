import { NextResponse } from 'next/server';

import { filterOutArchived, loadArchivedProductIds } from '@/lib/archivedProducts';
import { getApiAuth } from '@/lib/auth';
import { isFindTracked, NEW_FIND_BADGE_DAYS, normaliseTrackedUrlSet } from '@/lib/follows';
import { toNumber } from '@/lib/format';
import {
  computeOverview,
  OVERVIEW_LOOKBACK_DAYS,
  type OverviewDailyRow,
  type OverviewProduct
} from '@/lib/overview';
import { MAX_DAILY_ROWS, PAGE_SIZE } from '@/lib/priceInsight';
import type { StockStatus } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

const DAY_MS = 86_400_000;
const NO_STORE_HEADERS = { 'Cache-Control': 'private, no-store' };

type RawProduct = {
  id: string;
  name: string;
  target_price: number | string | null;
};

type RawLink = {
  id: string;
  product_id: string;
  url?: string | null;
  retailer: string | null;
  is_active: boolean | null;
  stock_status?: string | null;
};

type DailyRow = {
  link_id: string;
  day: string;
  min_price: number | string;
  last_at: string;
};

type Db = NonNullable<Awaited<ReturnType<typeof getApiAuth>>>['supabase'];

function parseStockStatus(value: string | null | undefined): StockStatus {
  if (value === 'unavailable' || value === 'in_stock') return value;
  return 'unknown';
}

async function loadDaily(
  db: Db,
  linkIds: string[],
  fromDay: string
): Promise<DailyRow[] | 'error' | 'too_many'> {
  const rows: DailyRow[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    if (offset >= MAX_DAILY_ROWS) return 'too_many';
    const { data, error } = await db
      .from('price_link_daily')
      .select('link_id, day, min_price, last_at')
      .in('link_id', linkIds)
      .gte('day', fromDay)
      .order('day', { ascending: true })
      .order('link_id', { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);
    if (error) return 'error';
    const page = (data ?? []) as DailyRow[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
  }
}

async function countNewFindsThisWeek(
  db: Db,
  userId: string,
  trackedUrls: readonly string[],
  nowMs: number
): Promise<number> {
  try {
    const { data: prefData, error: prefError } = await db
      .from('deal_brand_prefs')
      .select('brand_key')
      .eq('user_id', userId)
      .eq('state', 'follow')
      .limit(100);

    if (prefError || !prefData || prefData.length === 0) return 0;

    const keys = (prefData as Array<{ brand_key?: unknown }>)
      .map((row) => (typeof row.brand_key === 'string' ? row.brand_key : ''))
      .filter(Boolean);
    if (keys.length === 0) return 0;

    const sinceIso = new Date(nowMs - NEW_FIND_BADGE_DAYS * DAY_MS).toISOString();
    const { data: findsData, error: findsError } = await db
      .from('series_finds')
      .select('url')
      .in('follow_key', keys)
      .gte('first_seen_at', sinceIso)
      .limit(100);

    if (findsError || !findsData || findsData.length === 0) return 0;

    const trackedSet = normaliseTrackedUrlSet(trackedUrls);
    let count = 0;
    for (const row of findsData as Array<{ url?: unknown }>) {
      const url = typeof row.url === 'string' ? row.url : '';
      if (!url) continue;
      if (!isFindTracked(url, trackedSet)) count += 1;
    }
    return count;
  } catch {
    return 0;
  }
}

/**
 * GET /api/overview
 *
 * Non-blocking dashboard summary: 8-week sparklines, weekly drop count,
 * and "This week" highlights (Biggest drops, Newly below Goal, Usual price went up).
 * Uses the caller's session client so RLS applies, scoped to the caller's own products.
 */
export async function GET() {
  const auth = await getApiAuth();
  if (!auth) {
    return NextResponse.json({ error: 'Sign in required.' }, { status: 401, headers: NO_STORE_HEADERS });
  }
  const db = auth.supabase;

  const [{ data: rawProducts, error: productsError }, archivedIds] = await Promise.all([
    db
      .from('products')
      .select('id, name, target_price')
      .eq('owner_id', auth.userId)
      .order('name', { ascending: true }),
    loadArchivedProductIds(db, auth.userId)
  ]);

  if (productsError) {
    return NextResponse.json({ error: 'Could not load overview.' }, { status: 500, headers: NO_STORE_HEADERS });
  }

  const productList = filterOutArchived((rawProducts ?? []) as RawProduct[], archivedIds);
  if (productList.length === 0) {
    return NextResponse.json(computeOverview([], []), {
      headers: { 'Cache-Control': 'private, max-age=60' }
    });
  }

  const productIds = productList.map((p) => p.id);
  const { data: rawLinks, error: linksError } = await db
    .from('tracked_links')
    .select('id, product_id, url, retailer, is_active, stock_status, removed_at')
    .in('product_id', productIds);

  if (linksError) {
    return NextResponse.json({ error: 'Could not load links.' }, { status: 500, headers: NO_STORE_HEADERS });
  }
  const linkRows = ((rawLinks || []) as Array<RawLink & { removed_at?: string | null }>).filter(
    (link) => !link.removed_at
  );

  const linksByProduct = new Map<string, RawLink[]>();
  const linkIds: string[] = [];
  for (const link of linkRows) {
    if (link.is_active !== false) {
      linkIds.push(link.id);
    }
    const bucket = linksByProduct.get(link.product_id);
    if (bucket) bucket.push(link);
    else linksByProduct.set(link.product_id, [link]);
  }

  const now = new Date();
  const fromDay = new Date(now.getTime() - OVERVIEW_LOOKBACK_DAYS * DAY_MS).toISOString().slice(0, 10);
  const trackedUrls = linkRows
    .map((link) => (typeof link.url === 'string' ? link.url : ''))
    .filter(Boolean);

  const [dailyLoaded, newFindsThisWeekCount] = await Promise.all([
    linkIds.length > 0 ? loadDaily(db, linkIds, fromDay) : Promise.resolve([] as DailyRow[]),
    countNewFindsThisWeek(db, auth.userId, trackedUrls, now.getTime())
  ]);

  if (dailyLoaded === 'too_many') {
    return NextResponse.json({ error: 'Too much price history to load.' }, { status: 500, headers: NO_STORE_HEADERS });
  }
  if (dailyLoaded === 'error') {
    return NextResponse.json({ error: 'Could not load price history.' }, { status: 500, headers: NO_STORE_HEADERS });
  }
  const dailyRows = dailyLoaded;

  const overviewProducts: OverviewProduct[] = productList.map((p) => ({
    id: p.id,
    name: p.name,
    targetPrice: toNumber(p.target_price),
    links: (linksByProduct.get(p.id) ?? []).map((l) => ({
      id: l.id,
      retailer: l.retailer || 'Unknown shop',
      isActive: l.is_active !== false,
      stockStatus: parseStockStatus(l.stock_status)
    }))
  }));

  const overviewDaily: OverviewDailyRow[] = [];
  for (const r of dailyRows) {
    const minPrice = toNumber(r.min_price);
    if (minPrice === null) continue;
    overviewDaily.push({
      linkId: r.link_id,
      day: r.day,
      minPrice,
      lastAt: r.last_at
    });
  }

  const body = {
    ...computeOverview(overviewProducts, overviewDaily, { now }),
    newFindsThisWeekCount
  };
  return NextResponse.json(body, {
    headers: { 'Cache-Control': 'private, max-age=60' }
  });
}
