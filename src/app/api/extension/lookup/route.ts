import { NextRequest, NextResponse } from 'next/server';

import { filterOutArchived, loadArchivedProductIds } from '@/lib/archivedProducts';
import { consumeAuthRateLimit } from '@/lib/auth';
import { filterActiveCategories } from '@/lib/categoryName';
import {
  authenticateExtensionRequest,
  EXTENSION_NO_STORE_HEADERS
} from '@/lib/extensionAuth';
import {
  findUserTrackedLink,
  loadTrackedSummaryForProduct
} from '@/lib/extensionSummary';
import { isShopPaused } from '@/lib/pausedShops';
import { cleanHttpUrl } from '@/lib/productUrl';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const result = await authenticateExtensionRequest(request);
  if (!result.ok) return result.response;
  const { admin, userId, isDemo } = result.auth;

  const allowed = await consumeAuthRateLimit(
    request,
    'write',
    `${userId}:ext-lookup`,
    120,
    900,
    true
  );
  if (!allowed) {
    return NextResponse.json(
      { error: 'Too many lookups. Try again shortly.' },
      { status: 429, headers: EXTENSION_NO_STORE_HEADERS }
    );
  }

  const rawUrl = request.nextUrl.searchParams.get('url') ?? '';
  const cleanedUrl = cleanHttpUrl(rawUrl);
  if (!cleanedUrl || cleanedUrl.length > 2048) {
    return NextResponse.json(
      { error: 'Valid shop URL is required.' },
      { status: 400, headers: EXTENSION_NO_STORE_HEADERS }
    );
  }

  const shopPaused = isShopPaused(cleanedUrl);

  try {
    const match = await findUserTrackedLink(admin, userId, cleanedUrl);
    if (match) {
      const tracked = await loadTrackedSummaryForProduct(admin, userId, match);
      return NextResponse.json(
        {
          ok: true,
          signedIn: true,
          readOnly: isDemo,
          categories: [],
          tracked,
          shopPaused
        },
        { headers: EXTENSION_NO_STORE_HEADERS }
      );
    }

    const [catResult, productsResult, archivedIds] = await Promise.all([
      admin
        .from('categories')
        .select('id, name')
        .eq('owner_id', userId)
        .order('name', { ascending: true })
        .limit(100),
      admin.from('products').select('id, category_id').eq('owner_id', userId),
      loadArchivedProductIds(admin, userId)
    ]);

    if (catResult.error) {
      console.error('[extension/lookup] categories failed:', catResult.error.message);
    }
    if (productsResult.error) {
      console.error('[extension/lookup] products failed:', productsResult.error.message);
    }

    const allCategories = ((catResult.data ?? []) as Array<{ id: string; name: string }>).map(
      (row) => ({
        id: row.id,
        name: row.name
      })
    );
    const categories = productsResult.error
      ? allCategories
      : filterActiveCategories(
          allCategories,
          filterOutArchived(
            (productsResult.data ?? []) as Array<{ id: string; category_id: string | null }>,
            archivedIds
          ).map((row) => ({ categoryId: row.category_id }))
        );

    return NextResponse.json(
      {
        ok: true,
        signedIn: true,
        readOnly: isDemo,
        categories,
        tracked: null,
        shopPaused
      },
      { headers: EXTENSION_NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error('[extension/lookup] failed:', err instanceof Error ? err.message : err);
    return NextResponse.json(
      { error: 'Something went wrong. Try again.' },
      { status: 500, headers: EXTENSION_NO_STORE_HEADERS }
    );
  }
}
