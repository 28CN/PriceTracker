import { NextRequest, NextResponse } from 'next/server';

import { assertSameOrigin, getApiAuth } from '@/lib/auth';
import { isDemoUser, type SupabaseLike } from '@/lib/demo';
import {
  cacheKeyForQuery,
  consumeSearchQuota,
  fetchKmartSearchHits,
  fetchShopHits,
  mergeShopHits,
  normalizeQuery,
  readFreshQueryCache,
  searchSharedCache,
  serpApiKey,
  shopHitSupportTier,
  writeCache
} from '@/lib/productSearch';

export const dynamic = 'force-dynamic';

async function supplementWithFreeKmart(query: string, base: Awaited<ReturnType<typeof searchSharedCache>>) {
  const activeSupported = base.filter((hit) => shopHitSupportTier(hit) === 2).length;
  if (query.length < 3 || activeSupported >= 2) {
    return { shops: base, addedKmart: false };
  }
  const kmartHits = await fetchKmartSearchHits(query, 6);
  if (kmartHits.length === 0) {
    return { shops: base, addedKmart: false };
  }
  return { shops: mergeShopHits(base, kmartHits), addedKmart: true };
}

/**
 * Free search against shared `product_search_cache` plus live Kmart Constructor
 * when active supported cache hits are sparse. Never spends SerpApi quota.
 */
export async function GET(request: NextRequest) {
  const auth = await getApiAuth();
  if (!auth) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });

  const raw = (request.nextUrl.searchParams.get('q') || '').trim();
  const query = normalizeQuery(raw);
  if (!query || raw.length > 120) {
    return NextResponse.json({ error: 'Type what you are looking for.' }, { status: 400 });
  }

  const cached = await searchSharedCache(raw);
  const { shops, addedKmart } = await supplementWithFreeKmart(query, cached);
  return NextResponse.json({ query, shops, cached: !addedKmart });
}

/** Explicit live shop search (checks fresh 24h cache first, then SerpApi within quota). */
export async function POST(request: NextRequest) {
  if (!assertSameOrigin(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }
  const auth = await getApiAuth();
  if (!auth) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const raw = typeof body?.query === 'string' ? body.query.trim() : '';
  const query = normalizeQuery(raw);
  if (!query || raw.length > 120) {
    return NextResponse.json({ error: 'Type what you are looking for.' }, { status: 400 });
  }

  // 1. Fresh 24h cache hit avoids spending SerpApi quota; still supplement sparse hits with free Kmart.
  const fresh = await readFreshQueryCache(raw);
  if (fresh) {
    const { shops } = await supplementWithFreeKmart(query, fresh.hits);
    return NextResponse.json({ query, shops, cached: true });
  }

  // 2. Live call, signed-in real accounts only, within quota.
  const demo = await isDemoUser(auth.supabase as unknown as SupabaseLike, auth.userId);
  if (demo) {
    const fallback = await searchSharedCache(raw);
    const { shops, addedKmart } = await supplementWithFreeKmart(query, fallback);
    return NextResponse.json({
      query,
      shops,
      cached: fallback.length > 0 && !addedKmart,
      limited: 'demo'
    });
  }
  if (!serpApiKey()) {
    const [fallback, kmartHits] = await Promise.all([
      searchSharedCache(raw),
      fetchKmartSearchHits(query)
    ]);
    const shops = mergeShopHits(kmartHits, fallback);
    return NextResponse.json({
      query,
      shops,
      cached: fallback.length > 0 && kmartHits.length === 0,
      limited: kmartHits.length > 0 ? null : 'off'
    });
  }
  const quota = await consumeSearchQuota(auth.userId);
  if (quota !== 'ok') {
    const fallback = await searchSharedCache(raw);
    const { shops, addedKmart } = await supplementWithFreeKmart(query, fallback);
    return NextResponse.json({
      query,
      shops,
      cached: fallback.length > 0 && !addedKmart,
      limited: quota
    });
  }

  try {
    let shops = await fetchShopHits(query);
    const activeSupportedCount = shops.filter((hit) => shopHitSupportTier(hit) === 2).length;
    if (activeSupportedCount < 2) {
      const kmartHits = await fetchKmartSearchHits(query);
      if (kmartHits.length > 0) {
        shops = mergeShopHits(shops, kmartHits);
      }
    }
    const cacheKey = cacheKeyForQuery(raw);
    const fetchedAt = new Date().toISOString();
    await writeCache(cacheKey, shops);
    return NextResponse.json({
      query,
      shops: shops.map((hit) => ({ ...hit, fetchedAt, stale: false })),
      cached: false
    });
  } catch (error) {
    console.error('[search] provider failed:', error instanceof Error ? error.message : error);
    const [fallback, kmartHits] = await Promise.all([
      searchSharedCache(raw),
      fetchKmartSearchHits(query, 6)
    ]);
    const shops = mergeShopHits(kmartHits, fallback);
    return NextResponse.json({ query, shops, limited: 'error' });
  }
}
