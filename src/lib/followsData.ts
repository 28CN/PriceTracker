import type { SupabaseClient } from '@supabase/supabase-js';

import { loadArchivedProductIds } from '@/lib/archivedProducts';
import {
  FINDS_MAX_RESULTS,
  FINDS_WINDOW_DAYS,
  isFindTracked,
  normaliseTrackedUrlSet,
  type FollowPref,
  type FollowsResponse,
  type SeriesFindView
} from '@/lib/follows';
import { toNumber } from '@/lib/format';

type PrefRow = {
  brand_key: string;
  label: string;
  auto_add?: boolean | null;
};

type FindRow = {
  id: string;
  follow_key: string;
  retailer: string;
  url: string;
  name: string;
  image_url: string | null;
  price: number | string | null;
  first_seen_at: string;
  last_seen_at: string;
};

export type FollowsLoadResult =
  | { ok: true; data: FollowsResponse }
  | { ok: false; error: string };

/** Load a user's followed series and recent matching shop finds (last 60 days, max 60). */
export async function loadFollows(
  supabase: SupabaseClient,
  userId: string
): Promise<FollowsLoadResult> {
  const { data: prefData, error: prefError } = await supabase
    .from('deal_brand_prefs')
    .select('brand_key, label, auto_add')
    .eq('user_id', userId)
    .eq('state', 'follow')
    .order('updated_at', { ascending: false })
    .limit(200);

  if (prefError) {
    return { ok: false, error: 'Could not load followed series.' };
  }

  const follows: FollowPref[] = ((prefData || []) as PrefRow[]).map((row) => ({
    key: row.brand_key,
    label: row.label,
    autoAdd: row.auto_add === true
  }));

  if (follows.length === 0) {
    return { ok: true, data: { follows: [], finds: [] } };
  }

  const cutoffIso = new Date(Date.now() - FINDS_WINDOW_DAYS * 86_400_000).toISOString();
  const keys = follows.map((follow) => follow.key);

  const [findsRes, trackedRes, archivedIds] = await Promise.all([
    supabase
      .from('series_finds')
      .select('id, follow_key, retailer, url, name, image_url, price, first_seen_at, last_seen_at')
      .in('follow_key', keys)
      .gte('first_seen_at', cutoffIso)
      .order('first_seen_at', { ascending: false })
      .limit(FINDS_MAX_RESULTS),
    supabase
      .from('tracked_links')
      .select('url, product_id, removed_at, products!inner(owner_id)')
      .eq('products.owner_id', userId)
      .limit(2000),
    loadArchivedProductIds(supabase, userId)
  ]);

  if (findsRes.error) {
    return { ok: false, error: 'Could not load shop finds.' };
  }
  if (trackedRes.error) {
    return { ok: false, error: 'Could not check your tracked list.' };
  }

  const trackedUrls = ((trackedRes.data || []) as Array<{ url?: unknown; product_id?: unknown }>)
    .filter((row) => !(row as { removed_at?: unknown }).removed_at)
    .filter((row) => !(typeof row.product_id === 'string' && archivedIds.has(row.product_id)))
    .map((row) => (typeof row.url === 'string' ? row.url : ''))
    .filter(Boolean);
  const trackedSet = normaliseTrackedUrlSet(trackedUrls);

  const finds: SeriesFindView[] = ((findsRes.data || []) as FindRow[]).map((row) => ({
    id: row.id,
    followKey: row.follow_key,
    retailer: row.retailer,
    url: row.url,
    name: row.name,
    imageUrl: row.image_url,
    price: toNumber(row.price),
    firstSeenAt: row.first_seen_at,
    lastSeenAt: row.last_seen_at,
    tracked: isFindTracked(row.url, trackedSet)
  }));

  return { ok: true, data: { follows, finds } };
}
