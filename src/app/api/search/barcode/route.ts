import { NextRequest, NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';

import { filterOutArchived, loadArchivedProductIds } from '@/lib/archivedProducts';
import { assertSameOrigin, getApiAuth } from '@/lib/auth';
import { normaliseBarcode } from '@/lib/barcode';
import {
  assembleBarcodeLookup,
  createBarcodeResolution,
  fetchOpenFoodFactsProduct,
  findCatalogueByBarcode,
  findOwnProductByBarcode,
  type BarcodeResolution,
  type ScanOwnProduct
} from '@/lib/barcodeLookup';
import { getCatalogue } from '@/lib/catalogue';
import {
  fetchKmartSearchHits,
  readCache,
  searchSharedCache,
  writeCache,
  type ShopHit
} from '@/lib/productSearch';

export const dynamic = 'force-dynamic';

type RawOwnProduct = { id: string; name: string };
type RawOwnLink = {
  product_id: string;
  retailer: string | null;
  url: string | null;
  removed_at?: string | null;
};

type CachedBarcodeRecord = {
  productName: string;
  brand: string | null;
  quantity: string | null;
  imageUrl: string | null;
};

async function loadOwnProducts(
  supabase: SupabaseClient,
  userId: string
): Promise<ScanOwnProduct[]> {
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

    return activeProducts.map((product) => ({
      id: product.id,
      name: product.name,
      links: linksByProduct.get(product.id) ?? []
    }));
  } catch {
    return [];
  }
}

async function readBarcodeCache(code: string): Promise<CachedBarcodeRecord | null> {
  try {
    const cached = await readCache<CachedBarcodeRecord>(`barcode:${code}`);
    if (cached && typeof cached.productName === 'string' && cached.productName.trim()) {
      return cached;
    }
    return null;
  } catch {
    return null;
  }
}

async function writeBarcodeCache(code: string, record: CachedBarcodeRecord): Promise<void> {
  try {
    await writeCache(`barcode:${code}`, record);
  } catch {
    // Non-fatal when service-role cache is unavailable locally.
  }
}

/**
 * Free barcode and product-name lookup for the experimental Scan & compare tool.
 * Checks our catalogue, user's own list, and shared cache first; then free
 * Open Food Facts (no API key) and free Kmart Constructor search.
 * Never spends SerpApi quota and never calls any paid vision or AI API.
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
    barcode?: unknown;
    query?: unknown;
  } | null;

  const rawBarcode = typeof body?.barcode === 'string' ? body.barcode.trim().slice(0, 40) : '';
  const rawQuery = typeof body?.query === 'string' ? body.query.trim().slice(0, 140) : '';

  const normalisedCode = rawBarcode ? normaliseBarcode(rawBarcode) : null;
  // If user typed a barcode directly into the search box, treat it as a barcode too.
  const inferredCode = !normalisedCode && !rawBarcode ? normaliseBarcode(rawQuery) : null;
  const code = normalisedCode || inferredCode;
  const typedQuery = inferredCode ? '' : rawQuery;

  if (!code && typedQuery.length < 2) {
    return NextResponse.json(
      { error: 'Enter a barcode (8–14 digits) or at least 2 letters of a product name.' },
      { status: 400 }
    );
  }

  const catalogueItems = getCatalogue().items;
  const ownProducts = await loadOwnProducts(auth.supabase, auth.userId);

  let barcode: BarcodeResolution | null = null;
  let kmartBarcodeHits: ShopHit[] = [];

  if (code) {
    const catalogueHit = findCatalogueByBarcode(code, catalogueItems);
    if (catalogueHit) {
      barcode = createBarcodeResolution(code, {
        productName: catalogueHit.name,
        imageUrl: catalogueHit.image,
        source: 'catalogue'
      });
    } else {
      const ownHit = findOwnProductByBarcode(code, ownProducts);
      if (ownHit) {
        barcode = createBarcodeResolution(code, {
          productName: ownHit.name,
          source: 'own_list'
        });
      } else {
        const cachedRecord = await readBarcodeCache(code);
        if (cachedRecord) {
          barcode = createBarcodeResolution(code, {
            productName: cachedRecord.productName,
            brand: cachedRecord.brand,
            quantity: cachedRecord.quantity,
            imageUrl: cachedRecord.imageUrl,
            source: 'cache'
          });
        } else {
          const offProduct = await fetchOpenFoodFactsProduct(code);
          if (offProduct) {
            barcode = createBarcodeResolution(code, {
              productName: offProduct.productName,
              brand: offProduct.brand,
              quantity: offProduct.quantity,
              imageUrl: offProduct.imageUrl,
              source: 'open_food_facts'
            });
            void writeBarcodeCache(code, offProduct);
          } else {
            kmartBarcodeHits = await fetchKmartSearchHits(code, 4);
            if (kmartBarcodeHits.length > 0) {
              barcode = createBarcodeResolution(code, {
                productName: kmartBarcodeHits[0].name,
                imageUrl: kmartBarcodeHits[0].imageUrl,
                source: 'kmart'
              });
            } else {
              barcode = createBarcodeResolution(code, { source: 'none' });
            }
          }
        }
      }
    }
  }

  const effectiveQuery = typedQuery || barcode?.productName || '';

  const [cachedHits, kmartNameHits] =
    effectiveQuery.length >= 2
      ? await Promise.all([
          searchSharedCache(effectiveQuery, 12),
          fetchKmartSearchHits(effectiveQuery, 6)
        ])
      : [[], []];

  const kmartHits = kmartNameHits.length > 0 ? kmartNameHits : kmartBarcodeHits;

  const result = assembleBarcodeLookup({
    query: effectiveQuery,
    barcode,
    ownProducts,
    catalogueItems,
    cachedHits,
    kmartHits
  });

  return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } });
}
