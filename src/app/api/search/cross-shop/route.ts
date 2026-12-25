import { NextRequest, NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';

import { filterOutArchived, loadArchivedProductIds } from '@/lib/archivedProducts';
import { assertSameOrigin, getApiAuth } from '@/lib/auth';
import { getCatalogue } from '@/lib/catalogue';
import {
  extractCrossShopQuery,
  findCatalogueMatchByUrl,
  findCrossShopSuggestions,
  type CrossShopInputLink,
  type CrossShopMode,
  type CrossShopOwnProduct
} from '@/lib/crossShopSuggestions';
import { normaliseShopKey } from '@/lib/pickAttach';
import { fetchKmartSearchHits, searchSharedCache } from '@/lib/productSearch';
import { cleanHttpUrl } from '@/lib/productUrl';

export const dynamic = 'force-dynamic';

const MAX_INPUT_LINKS = 20;

type RawOwnProduct = { id: string; name: string };
type RawOwnLink = {
  product_id: string;
  retailer: string | null;
  url: string | null;
  removed_at?: string | null;
};

async function loadOwnProducts(
  supabase: SupabaseClient,
  userId: string
): Promise<CrossShopOwnProduct[]> {
  try {
    const [{ data: products, error: prodError }, archivedIds] = await Promise.all([
      supabase.from('products').select('id, name').eq('owner_id', userId).limit(400),
      loadArchivedProductIds(supabase, userId)
    ]);

    if (prodError || !Array.isArray(products) || products.length === 0) {
      return [];
    }

    const activeProducts = filterOutArchived(products as RawOwnProduct[], archivedIds);
    if (activeProducts.length === 0) return [];

    const ids = activeProducts.map((p) => p.id);
    let rawLinks: RawOwnLink[] = [];
    const withRemoved = await supabase
      .from('tracked_links')
      .select('product_id, retailer, url, removed_at')
      .in('product_id', ids);

    if (!withRemoved.error && Array.isArray(withRemoved.data)) {
      rawLinks = (withRemoved.data as RawOwnLink[]).filter((row) => !row.removed_at);
    } else if (withRemoved.error && /does not exist|42703/.test(withRemoved.error.message)) {
      const fallback = await supabase
        .from('tracked_links')
        .select('product_id, retailer, url')
        .in('product_id', ids);
      if (!fallback.error && Array.isArray(fallback.data)) {
        rawLinks = fallback.data as RawOwnLink[];
      }
    }

    const linksByProduct = new Map<string, { url: string; retailer: string }[]>();
    for (const row of rawLinks) {
      if (!row.url) continue;
      const bucket = linksByProduct.get(row.product_id) ?? [];
      bucket.push({ url: row.url, retailer: row.retailer ?? '' });
      linksByProduct.set(row.product_id, bucket);
    }

    return activeProducts
      .map((product) => ({
        id: product.id,
        name: product.name,
        links: linksByProduct.get(product.id) ?? []
      }))
      .filter((product) => product.links.length > 0);
  } catch {
    return [];
  }
}

/**
 * Free cross-shop same-product lookup for the /add flow.
 * Uses only free sources: local catalogue, user's own tracked products,
 * shared search cache, free Kmart Constructor lookup, and direct shop search links.
 * Never spends SerpApi quota and never calls the paid Gemini API.
 */
export async function POST(request: NextRequest) {
  if (!assertSameOrigin(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }
  const auth = await getApiAuth();
  if (!auth) {
    return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as {
    mode?: unknown;
    name?: unknown;
    links?: unknown;
    excludeProductId?: unknown;
  } | null;

  const mode: CrossShopMode = body?.mode === 'added' ? 'added' : 'paste';
  const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 200) : '';
  const excludeProductId =
    typeof body?.excludeProductId === 'string' ? body.excludeProductId.trim().slice(0, 80) : null;

  const rawLinks = Array.isArray(body?.links) ? body.links.slice(0, MAX_INPUT_LINKS) : [];
  const links: CrossShopInputLink[] = rawLinks
    .map((entry): CrossShopInputLink | null => {
      if (!entry || typeof entry !== 'object') return null;
      const record = entry as { url?: unknown; retailer?: unknown };
      const url = typeof record.url === 'string' ? record.url.trim().slice(0, 2048) : '';
      const retailer = typeof record.retailer === 'string' ? record.retailer.trim().slice(0, 80) : '';
      if (!url && !retailer) return null;
      return { url: url || null, retailer: retailer || null };
    })
    .filter((entry): entry is CrossShopInputLink => entry !== null);

  if (!name && links.length === 0) {
    return NextResponse.json({ query: '', hasDirectMatch: false, suggestions: [] });
  }

  const catalogueItems = getCatalogue().items;
  const exactCatalogue = findCatalogueMatchByUrl(links, catalogueItems);
  const query = extractCrossShopQuery(name, links) || exactCatalogue?.name || '';

  const currentShopKeys = new Set<string>();
  for (const link of links) {
    const cleaned = link.url ? cleanHttpUrl(link.url) : null;
    const key = normaliseShopKey(link.retailer, cleaned || link.url);
    if (key) currentShopKeys.add(key);
  }
  const catalogueHasKmart = Boolean(
    exactCatalogue?.links.some((l) => normaliseShopKey(l.retailer, l.url) === 'kmart')
  );
  const shouldCheckKmart = query.length >= 3 && !currentShopKeys.has('kmart') && !catalogueHasKmart;

  const [cachedHits, ownProducts, kmartHits] = await Promise.all([
    query.length >= 3 ? searchSharedCache(query, 12) : Promise.resolve([]),
    loadOwnProducts(auth.supabase, auth.userId),
    shouldCheckKmart ? fetchKmartSearchHits(query, 6) : Promise.resolve([])
  ]);

  const result = findCrossShopSuggestions({
    mode,
    name: name || exactCatalogue?.name || '',
    links,
    catalogueItems,
    cachedHits,
    ownProducts,
    kmartHits,
    excludeProductId
  });

  return NextResponse.json(result);
}
