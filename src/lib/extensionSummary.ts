import type { SupabaseClient } from '@supabase/supabase-js';

import { filterOutArchived, loadArchivedProductIds } from '@/lib/archivedProducts';
import {
  buildExtensionTrackedSummary,
  matchTrackedLink,
  type ExtensionDailyRow,
  type ExtensionStatsRow,
  type ExtensionTrackedSummary,
  type LookupLinkCandidate
} from '@/lib/extensionLookup';
import { getSiteUrl } from '@/lib/siteUrl';

const DAY_MS = 86_400_000;
const HISTORY_LOOKBACK_DAYS = 180;

export type OwnedProductRow = {
  id: string;
  name: string;
  target_price: number | string | null;
  category_id: string | null;
  tracked_links: LookupLinkCandidate[] | null;
};

export type MatchedUserProduct = {
  product: OwnedProductRow;
  matchedLink: LookupLinkCandidate;
  productLinks: LookupLinkCandidate[];
};

/**
 * Find whether any of `userId`'s tracked links match `targetUrl`.
 * Explicitly filters by `products.owner_id = userId` (required when using admin client).
 */
export async function findUserTrackedLink(
  admin: SupabaseClient,
  userId: string,
  targetUrl: string
): Promise<MatchedUserProduct | null> {
  const [{ data, error }, archivedIds] = await Promise.all([
    admin
      .from('products')
      .select(
        'id, name, target_price, category_id, tracked_links(id, product_id, url, retailer, is_active, stock_status, removed_at)'
      )
      .eq('owner_id', userId)
      .order('created_at', { ascending: false })
      .limit(500),
    loadArchivedProductIds(admin, userId)
  ]);

  if (error) {
    throw new Error(`Could not load tracked links: ${error.message}`);
  }

  const products = filterOutArchived((data ?? []) as unknown as OwnedProductRow[], archivedIds);
  const productById = new Map<string, OwnedProductRow>();
  const allLinks: LookupLinkCandidate[] = [];

  for (const product of products) {
    productById.set(product.id, product);
    for (const link of product.tracked_links ?? []) {
      if (link && typeof link.url === 'string' && link.url && !(link as { removed_at?: string | null }).removed_at) {
        allLinks.push({ ...link, product_id: link.product_id || product.id });
      }
    }
  }

  const matchedLink = matchTrackedLink(allLinks, targetUrl);
  if (!matchedLink) return null;

  const product = productById.get(matchedLink.product_id);
  if (!product) return null;

  return {
    product,
    matchedLink,
    productLinks: (product.tracked_links ?? []).filter((l) => Boolean(l?.url))
  };
}

/**
 * Load lightweight price stats + 180-day daily history for one owned product
 * and build the extension lookup summary. Read-only; never touches price_history.
 */
export async function loadTrackedSummaryForProduct(
  admin: SupabaseClient,
  userId: string,
  match: MatchedUserProduct,
  options?: { siteUrl?: string; now?: Date }
): Promise<ExtensionTrackedSummary> {
  const now = options?.now ?? new Date();
  const siteUrl = options?.siteUrl ?? getSiteUrl();
  const fromDay = new Date(now.getTime() - HISTORY_LOOKBACK_DAYS * DAY_MS)
    .toISOString()
    .slice(0, 10);
  const linkIds = match.productLinks.map((l) => l.id).filter(Boolean);

  const [categoryRes, statsRes, dailyRes] = await Promise.all([
    match.product.category_id
      ? admin
          .from('categories')
          .select('name')
          .eq('id', match.product.category_id)
          .eq('owner_id', userId)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    linkIds.length > 0
      ? admin
          .from('price_link_stats')
          .select('link_id, current_price, last_seen_at, all_time_low')
          .eq('product_id', match.product.id)
      : Promise.resolve({ data: [], error: null }),
    linkIds.length > 0
      ? admin
          .from('price_link_daily')
          .select('link_id, day, min_price, last_at')
          .in('link_id', linkIds)
          .gte('day', fromDay)
          .order('day', { ascending: true })
          .limit(2000)
      : Promise.resolve({ data: [], error: null })
  ]);

  const categoryName =
    categoryRes.data && typeof categoryRes.data.name === 'string'
      ? categoryRes.data.name
      : null;

  return buildExtensionTrackedSummary({
    product: match.product,
    categoryName,
    matchedLink: match.matchedLink,
    productLinks: match.productLinks,
    statsRows: ((statsRes.data ?? []) as unknown as ExtensionStatsRow[]),
    dailyRows: ((dailyRes.data ?? []) as unknown as ExtensionDailyRow[]),
    siteUrl,
    now
  });
}
