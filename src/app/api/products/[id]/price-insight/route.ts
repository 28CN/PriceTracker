import { NextResponse } from 'next/server';

import { isProductArchived } from '@/lib/archivedProducts';
import { getApiAuth } from '@/lib/auth';
import { resolveCardPrice, type CardOffer } from '@/lib/cardState';
import { isStaleCheckedAt } from '@/lib/priceAge';
import {
  buildSeries,
  judgeDiscount,
  lowestPriceSeries,
  MAX_DAILY_ROWS,
  PAGE_SIZE,
  type PricePoint
} from '@/lib/priceInsight';
import type { LinkStats, PriceInsightResponse } from '@/lib/priceInsightTypes';
import { buildPromoPeriods, resolveCycle, type CycleRow, type Observation } from '@/lib/promoPeriods';
import { computeUsualPrice, type UsualPriceResult } from '@/lib/usualPrice';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

/**
 * GET /api/products/:id/price-insight?days=180
 *
 * Read-only price trend + "real discount" verdict for one product, for
 * PriceChart.tsx. Uses the caller's session client, so RLS decides what is
 * visible (own products, plus public watchlists). The demo account can read.
 *
 * 200 -> PriceInsightResponse (below). 401 not signed in, 400 bad id/days,
 * 404 product not visible, 500 database error.
 *
 * `days` (1..365, default 180) limits the chart series only. The verdict
 * always uses the last 90 days, and `allTimeLow`/`stats` use full history.
 *
 * v1.1: each link also carries `promo` (its retailer's catalogue cycle from
 * retailer_promo_cycles, or the default Wed/7d/Sydney), `periods` (lowest raw
 * scrape per promo period over the chart range, local-time ISO with offset)
 * and `coverage`. Periods are per link because each link has its own retailer.
 */
export type { LinkStats, PriceInsightResponse } from '@/lib/priceInsightTypes';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY_MS = 86_400_000;
const NO_STORE_HEADERS = { 'Cache-Control': 'private, no-store' };

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: RouteContext) {
  const { id } = await params;
  if (!UUID.test(id)) {
    return NextResponse.json({ error: 'Invalid product id.' }, { status: 400, headers: NO_STORE_HEADERS });
  }
  const rawDays = new URL(request.url).searchParams.get('days');
  const days = rawDays === null ? 180 : Number(rawDays);
  if (!Number.isInteger(days) || days < 1 || days > 365) {
    return NextResponse.json({ error: 'days must be an integer from 1 to 365.' }, { status: 400, headers: NO_STORE_HEADERS });
  }

  const auth = await getApiAuth();
  if (!auth) {
    return NextResponse.json({ error: 'Sign in required.' }, { status: 401, headers: NO_STORE_HEADERS });
  }
  const db = auth.supabase;

  const { data: product, error: productError } = await db
    .from('products')
    .select('id, name, target_price')
    .eq('id', id)
    .maybeSingle();
  if (productError) return NextResponse.json({ error: 'Could not load product.' }, { status: 500, headers: NO_STORE_HEADERS });
  if (!product || (await isProductArchived(db, id))) {
    return NextResponse.json({ error: 'Product not found.' }, { status: 404, headers: NO_STORE_HEADERS });
  }

  type LinkRow = {
    id: string;
    retailer: string | null;
    url: string | null;
    stock_status: string | null;
    pack_size?: string | null;
    previous_pack_size?: string | null;
    pack_size_changed_at?: string | null;
  };
  let links: LinkRow[] | null = null;
  let linksError: { message: string } | null = null;
  {
    const res = await db
      .from('tracked_links')
      .select('id, retailer, url, stock_status, pack_size, previous_pack_size, pack_size_changed_at, removed_at')
      .eq('product_id', id)
      .order('created_at', { ascending: true });
    if (res.error && /does not exist|42703/.test(res.error.message)) {
      const fallback = await db
        .from('tracked_links')
        .select('id, retailer, url, stock_status')
        .eq('product_id', id)
        .order('created_at', { ascending: true });
      links = (fallback.data ?? null) as LinkRow[] | null;
      linksError = fallback.error;
    } else {
      links = (res.data ?? null) as LinkRow[] | null;
      linksError = res.error;
    }
    if (links) {
      // Hide softly removed shop links (no removed_at column yet = nothing removed).
      links = links.filter((l) => !(l as { removed_at?: string | null }).removed_at);
    }
  }
  if (linksError) return NextResponse.json({ error: 'Could not load links.' }, { status: 500, headers: NO_STORE_HEADERS });

  const linkIds = (links ?? []).map((l: { id: string }) => l.id as string);
  const now = new Date();
  // History for the verdict needs 90 days even when the chart asks for less.
  const historyFrom = new Date(now.getTime() - Math.max(days, 90) * DAY_MS).toISOString();
  const chartFrom = new Date(now.getTime() - days * DAY_MS).toISOString();

  let dailyRows: DailyRow[] = [];
  let statsRows: Array<Record<string, unknown>> = [];
  let rawRows: RawRow[] = [];
  let cycleRows: CycleRow[] = [];
  if (linkIds.length) {
    const [daily, stats, raw, cycles] = await Promise.all([
      loadDaily(db, linkIds, historyFrom.slice(0, 10)),
      db.from('price_link_stats').select('*').eq('product_id', id),
      loadRaw(db, linkIds, chartFrom),
      db.from('retailer_promo_cycles').select('retailer, anchor_weekday, cycle_days, timezone')
    ]);
    if (daily === 'too_many' || raw === 'too_many') {
      return NextResponse.json({ error: 'Too much price history to load.' }, { status: 500, headers: NO_STORE_HEADERS });
    }
    if (raw === 'error' || cycles.error) {
      return NextResponse.json({ error: 'Could not load price history.' }, { status: 500, headers: NO_STORE_HEADERS });
    }
    rawRows = raw;
    cycleRows = (cycles.data ?? []) as CycleRow[];
    if (daily === 'error' || stats.error) {
      return NextResponse.json({ error: 'Could not load price history.' }, { status: 500, headers: NO_STORE_HEADERS });
    }
    dailyRows = daily;
    statsRows = stats.data ?? [];
  }
  const statsByLink = new Map(statsRows.map((s) => [s.link_id as string, s]));

  // One point per link per UTC day: the day's lowest price, stamped with the
  // day's last observation. The link's newest day uses its live current price
  // (from price_link_stats), so the chart ends at the price shown elsewhere.
  const series = buildSeries(
    dailyRows.map((r) => ({ linkId: r.link_id, price: r.min_price, createdAt: r.last_at }))
  );
  for (const s of series) {
    const last = s.points.at(-1);
    const current = num(statsByLink.get(s.linkId)?.current_price);
    const lastSeen = statsByLink.get(s.linkId)?.last_seen_at;
    if (last && current !== null && typeof lastSeen === 'string' && lastSeen.slice(0, 10) === last.at.slice(0, 10)) {
      last.price = current;
      last.at = lastSeen;
    }
  }
  const lowestAll = lowestPriceSeries(series);
  const rawByLink = new Map<string, Observation[]>();
  for (const r of rawRows) {
    const list = rawByLink.get(r.link_id) ?? [];
    list.push({ at: r.created_at, price: Number(r.price) });
    rawByLink.set(r.link_id, list);
  }
  const seriesByLink = new Map(series.map((s) => [s.linkId, s.points]));

  // Compute per-shop usual price from already-fetched history (no extra DB query).
  const usualByLink = new Map<string, UsualPriceResult>();
  const linkOffers: CardOffer[] = [];
  for (const l of (links ?? []) as Array<{ id: string; retailer: string | null; url: string | null; stock_status: string | null }>) {
    const linkPoints = seriesByLink.get(l.id) ?? rawByLink.get(l.id) ?? [];
    usualByLink.set(l.id, computeUsualPrice(linkPoints, { now }));

    const s = statsByLink.get(l.id);
    const stockStatus =
      l.stock_status === 'unavailable' || l.stock_status === 'in_stock' ? l.stock_status : 'unknown';
    const latestPrice = stockStatus === 'unavailable' ? null : (num(s?.current_price) ?? linkPoints.at(-1)?.price ?? null);
    const latestAt =
      (typeof s?.last_seen_at === 'string' ? s.last_seen_at : null) ?? linkPoints.at(-1)?.at ?? null;
    linkOffers.push({
      id: l.id,
      retailer: l.retailer ?? '',
      isActive: true,
      stockStatus,
      latestPrice,
      priceStale: latestPrice !== null && isStaleCheckedAt(latestAt, now.getTime()),
      latestAt
    });
  }

  // Verdict compares the leading (cheapest fresh, or newest stale) shop's current price
  // against that shop's current usual price.
  const leadingLinkId = resolveCardPrice({ links: linkOffers }).headlineLink?.id ?? null;
  const leadingPoints = leadingLinkId ? (seriesByLink.get(leadingLinkId) ?? rawByLink.get(leadingLinkId) ?? []) : [];
  const leadingUsual = leadingLinkId ? usualByLink.get(leadingLinkId) ?? null : null;
  const insight =
    leadingPoints.length > 0
      ? judgeDiscount(leadingPoints, { now, usualPrice: leadingUsual?.currentUsual ?? null })
      : judgeDiscount(lowestPriceSeries(series, { collapse: false }), { now });

  // All-time low always comes from price_link_stats (full history), never
  // from the windowed rows. No stats -> no all-time low.
  let best: { at: string; price: number } | null = null;
  for (const s of statsRows) {
    const price = num(s.all_time_low);
    if (price === null || typeof s.all_time_low_at !== 'string') continue;
    if (!best || price < best.price) best = { at: s.all_time_low_at, price };
  }
  insight.allTimeLow = best;
  insight.isAllTimeLow = Boolean(best && insight.currentPrice !== null && insight.currentPrice <= best.price);
  insight.reasons = insight.reasons.filter((r) => r !== 'all_time_low');
  if (insight.isAllTimeLow && insight.verdict !== 'insufficient_data') insight.reasons.push('all_time_low');

  const inChart = (p: PricePoint) => p.at >= chartFrom;
  const toIso = now.toISOString();
  const body: PriceInsightResponse = {
    product: { id: product.id, name: product.name, targetPrice: num(product.target_price) },
    range: { days, from: chartFrom, to: toIso },
    lowest: lowestAll.filter(inChart),
    leadingLinkId,
    links: (links ?? []).map((l) => {
      const s = statsByLink.get(l.id);
      const promo = resolveCycle(l.retailer ?? '', cycleRows);
      const { periods, coverage } = buildPromoPeriods(rawByLink.get(l.id) ?? [], promo, chartFrom, toIso);
      const stats: LinkStats | null = s
          ? {
              currentPrice: num(s.current_price),
              lastSeenAt: (s.last_seen_at as string) ?? null,
              allTimeLow: num(s.all_time_low),
              allTimeLowAt: (s.all_time_low_at as string) ?? null,
              low30d: num(s.low_30d),
              avg30d: num(s.avg_30d),
              high30d: num(s.high_30d),
              low90d: num(s.low_90d),
              avg90d: num(s.avg_90d),
              high90d: num(s.high_90d),
              sampleCount: Number(s.sample_count ?? 0),
              sampleCount90d: Number(s.sample_count_90d ?? 0),
              lastChangeAt: (s.last_change_at as string) ?? null
            }
          : null;
      return {
        linkId: l.id,
        retailer: l.retailer ?? '',
        url: l.url ?? '',
        stockStatus: l.stock_status ?? 'unknown',
        packSize: l.pack_size ?? null,
        previousPackSize: l.previous_pack_size ?? null,
        packSizeChangedAt: l.pack_size_changed_at ?? null,
        points: (seriesByLink.get(l.id) ?? []).filter(inChart),
        stats,
        promo,
        periods,
        coverage,
        usual: usualByLink.get(l.id) ?? { series: [], currentUsual: null, shifts: [], lowConfidence: true }
      };
    }),
    insight
  };
  return NextResponse.json(body, {
    headers: { 'Cache-Control': 'private, max-age=60' }
  });
}

type DailyRow = { link_id: string; day: string; min_price: number | string; last_at: string };

type Db = NonNullable<Awaited<ReturnType<typeof getApiAuth>>>['supabase'];

/**
 * Read price_link_daily ascending, one PostgREST page at a time, until a
 * short page. Ordered by (day, link_id), which is unique, so pages are stable.
 * Returns 'too_many' past MAX_DAILY_ROWS instead of silently truncating.
 */
async function loadDaily(db: Db, linkIds: string[], fromDay: string): Promise<DailyRow[] | 'error' | 'too_many'> {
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

type RawRow = { link_id: string; price: number | string; created_at: string };

/**
 * Raw price_history scrapes in the chart range (read-only), paged by
 * (created_at, id). Same MAX_DAILY_ROWS cap: 'too_many' rather than truncating.
 */
async function loadRaw(db: Db, linkIds: string[], fromIso: string): Promise<RawRow[] | 'error' | 'too_many'> {
  const rows: RawRow[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    if (offset >= MAX_DAILY_ROWS) return 'too_many';
    const { data, error } = await db
      .from('price_history')
      .select('link_id, price, created_at')
      .in('link_id', linkIds)
      .gte('created_at', fromIso)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);
    if (error) return 'error';
    const page = (data ?? []) as RawRow[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
  }
}
