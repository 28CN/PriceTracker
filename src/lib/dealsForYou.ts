import type { SupabaseClient } from '@supabase/supabase-js';

import { filterOutArchived, loadArchivedProductIds } from '@/lib/archivedProducts';
import {
  isNewFor,
  matchDeals,
  newSince,
  type BrandPref,
  type BrandState,
  type MatchableProduct
} from '@/lib/dealMatch';
import { isDealLive, priceFromTitle, type DealRow } from '@/lib/deals';

export const DEALS_SEEN_KEY = 'deals_seen';
export const DEAL_ROW_COLUMNS =
  'node_id, title, deal_url, shop, tab, votes_pos, votes_neg, posted_at, starts_at, expires_at, first_seen_at, image_url';
const BRAND_PREFS_LIMIT = 200;
const MATCH_PRODUCTS_LIMIT = 500;

export async function loadBrandPrefs(supabase: SupabaseClient, userId: string): Promise<BrandPref[]> {
  const { data, error } = await supabase
    .from('deal_brand_prefs')
    .select('brand_key, label, state')
    .eq('user_id', userId)
    .limit(BRAND_PREFS_LIMIT);
  if (error) {
    console.error('[deals] brand prefs not loaded:', error.message);
    return [];
  }
  return (data ?? []).map((row) => ({ key: row.brand_key, label: row.label, state: row.state as BrandState }));
}

/** When this person last opened Deals; null if never. */
export async function loadDealsSeenAt(supabase: SupabaseClient, userId: string): Promise<string | null> {
  const { data } = await supabase
    .from('user_preferences')
    .select('value')
    .eq('user_id', userId)
    .eq('key', DEALS_SEEN_KEY)
    .maybeSingle();
  const at = (data?.value as { at?: unknown } | null)?.at;
  return typeof at === 'string' ? at : null;
}

export async function markDealsSeen(supabase: SupabaseClient, userId: string): Promise<void> {
  const now = new Date().toISOString();
  const { error } = await supabase
    .from('user_preferences')
    .upsert({ user_id: userId, key: DEALS_SEEN_KEY, value: { at: now }, updated_at: now });
  if (error) console.warn('[deals] visit not saved:', error.message);
}

export type ForYouItem = {
  id: number;
  title: string;
  url: string;
  shop: string;
  image: string | null;
  price: string | null;
  label: string;
  kind: 'item' | 'brand';
};

type RawMatchProduct = {
  id: string;
  name: string;
  categories: { name: string } | { name: string }[] | null;
  tracked_links: { url: string | null }[] | null;
};

/** Lightweight product fields for deal/brand matching: skips prices, crawl events and crawl jobs. */
async function loadProductsForDealMatching(
  supabase: SupabaseClient,
  userId: string
): Promise<MatchableProduct[]> {
  const [{ data, error }, archivedIds] = await Promise.all([
    supabase
      .from('products')
      .select('id, name, categories(name), tracked_links(url, removed_at)')
      .eq('owner_id', userId)
      .order('name', { ascending: true })
      .limit(MATCH_PRODUCTS_LIMIT),
    loadArchivedProductIds(supabase, userId)
  ]);
  if (error) {
    console.error('[deals] tracked products not loaded:', error.message);
    return [];
  }
  return filterOutArchived((data ?? []) as unknown as RawMatchProduct[], archivedIds).map((row) => {
    const cat = Array.isArray(row.categories) ? row.categories[0] : row.categories;
    const links = (row.tracked_links ?? [])
      .filter((link) => !(link as { removed_at?: string | null }).removed_at)
      .filter((link): link is { url: string } => typeof link.url === 'string' && link.url.length > 0);
    return {
      id: row.id,
      name: row.name,
      categoryName: cat?.name ?? null,
      links
    };
  });
}

/** Deals for this person that arrived since their last Deals visit, newest first. */
export async function loadForYou(
  supabase: SupabaseClient,
  userId: string,
  now = Date.now()
): Promise<{ count: number; items: ForYouItem[] }> {
  const [seenAt, products, prefs] = await Promise.all([
    loadDealsSeenAt(supabase, userId),
    loadProductsForDealMatching(supabase, userId),
    loadBrandPrefs(supabase, userId)
  ]);
  if (products.length === 0 && !prefs.some((pref) => pref.state === 'follow')) {
    return { count: 0, items: [] };
  }
  const sinceMs = newSince(seenAt, now);
  const since = new Date(sinceMs).toISOString();
  const dealsResult = await supabase
    .from('ozb_deals')
    .select(DEAL_ROW_COLUMNS)
    .eq('is_expired', false)
    .gt('first_seen_at', since)
    .order('first_seen_at', { ascending: false })
    .limit(200);
  const rows = ((dealsResult.data ?? []) as DealRow[]).filter(
    (deal) => isDealLive(deal, now) && isNewFor(deal, sinceMs)
  );
  const matches = matchDeals(rows, products, prefs);
  const items = rows.flatMap((deal): ForYouItem[] => {
    const match = matches.get(deal.node_id);
    if (!match) return [];
    return [
      {
        id: deal.node_id,
        title: deal.title,
        url: deal.deal_url,
        shop: deal.shop,
        image: deal.image_url,
        price: priceFromTitle(deal.title),
        label: match.label,
        kind: match.kind
      }
    ];
  });
  // Exact items first, then newest.
  items.sort((a, b) => Number(b.kind === 'item') - Number(a.kind === 'item'));
  return { count: items.length, items: items.slice(0, 3) };
}
