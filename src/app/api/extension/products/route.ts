import { NextRequest, NextResponse } from 'next/server';

import { filterOutArchived, loadArchivedProductIds } from '@/lib/archivedProducts';
import { consumeAuthRateLimit } from '@/lib/auth';
import {
  authenticateExtensionRequest,
  EXTENSION_NO_STORE_HEADERS
} from '@/lib/extensionAuth';
import { suggestProductsForExtension } from '@/lib/extensionProducts';
import { cleanHttpUrl } from '@/lib/productUrl';
import type { TrackCandidate } from '@/lib/trackLink';

export const dynamic = 'force-dynamic';

type Row = {
  id: string;
  name: string;
  image_url: string | null;
  created_at: string | null;
  tracked_links:
    | Array<{ id: string; url: string | null; retailer: string | null; removed_at?: string | null }>
    | null;
};

/**
 * Short search of the signed-in user's own products, for "Add to existing" in the
 * shop panel. Read-only. Always filtered by owner (the admin client bypasses RLS).
 */
export async function GET(request: NextRequest) {
  const result = await authenticateExtensionRequest(request);
  if (!result.ok) return result.response;
  const { admin, userId } = result.auth;

  const allowed = await consumeAuthRateLimit(
    request,
    'write',
    `${userId}:ext-products`,
    240,
    900,
    true
  );
  if (!allowed) {
    return NextResponse.json(
      { error: 'Too many searches. Try again shortly.' },
      { status: 429, headers: EXTENSION_NO_STORE_HEADERS }
    );
  }

  const params = request.nextUrl.searchParams;
  const query = (params.get('q') ?? '').trim().slice(0, 80);
  const name = (params.get('title') ?? '').trim().slice(0, 300);
  const url = cleanHttpUrl(params.get('url') ?? '') || null;

  try {
    const [{ data, error }, archivedIds] = await Promise.all([
      admin
        .from('products')
        .select('id, name, image_url, created_at, tracked_links(id, url, retailer, removed_at)')
        .eq('owner_id', userId)
        .order('created_at', { ascending: false })
        .limit(300),
      loadArchivedProductIds(admin, userId)
    ]);
    if (error) throw new Error(error.message);

    const candidates: TrackCandidate[] = filterOutArchived((data ?? []) as unknown as Row[], archivedIds).map(
      (row) => ({
        id: row.id,
        name: row.name,
        imageUrl: row.image_url ?? null,
        createdAt: row.created_at ?? null,
        links: (row.tracked_links ?? [])
          .filter((link) => link.url && !link.removed_at)
          .map((link) => ({ id: link.id, url: link.url as string, retailer: link.retailer ?? '' }))
      })
    );

    return NextResponse.json(
      { ok: true, products: suggestProductsForExtension(candidates, { query, url, name }) },
      { headers: EXTENSION_NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error('[extension/products] failed:', err instanceof Error ? err.message : err);
    return NextResponse.json(
      { error: 'Something went wrong. Try again.' },
      { status: 500, headers: EXTENSION_NO_STORE_HEADERS }
    );
  }
}
