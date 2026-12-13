import { NextRequest, NextResponse } from 'next/server';

import { isProductArchived } from '@/lib/archivedProducts';
import { consumeAuthRateLimit } from '@/lib/auth';
import { demoReadOnlyResponse } from '@/lib/demo';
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
import { detectRetailer, isValidHttpUrl } from '@/lib/retailer';
import { isUuid } from '@/lib/validate';
import { restoreRemovedLinks } from '@/lib/removedLinks';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const result = await authenticateExtensionRequest(request);
  if (!result.ok) return result.response;
  const { admin, userId, isDemo } = result.auth;

  if (isDemo) {
    return demoReadOnlyResponse();
  }

  const allowed = await consumeAuthRateLimit(
    request,
    'write',
    `${userId}:ext-attach`,
    60,
    3600,
    true
  );
  if (!allowed) {
    return NextResponse.json(
      { error: 'Too many changes. Try again later.' },
      { status: 429, headers: EXTENSION_NO_STORE_HEADERS }
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    productId?: unknown;
    url?: unknown;
  };
  const productId = typeof body.productId === 'string' ? body.productId.trim() : '';
  if (!isUuid(productId)) {
    return NextResponse.json(
      { error: 'Product not found.' },
      { status: 404, headers: EXTENSION_NO_STORE_HEADERS }
    );
  }

  const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
  const cleanedUrl = cleanHttpUrl(rawUrl);
  if (!cleanedUrl || cleanedUrl.length > 2048 || !isValidHttpUrl(cleanedUrl)) {
    return NextResponse.json(
      { error: 'Valid shop URL is required.' },
      { status: 400, headers: EXTENSION_NO_STORE_HEADERS }
    );
  }

  const shopPaused = isShopPaused(cleanedUrl);

  try {
    const { data: product } = await admin
      .from('products')
      .select('id')
      .eq('id', productId)
      .eq('owner_id', userId)
      .maybeSingle();

    if (!product || (await isProductArchived(admin, productId, userId))) {
      return NextResponse.json(
        { error: 'Product not found.' },
        { status: 404, headers: EXTENSION_NO_STORE_HEADERS }
      );
    }

    // A shop link removed earlier from this product comes back with its price history.
    const restoredHere = await restoreRemovedLinks(admin, productId, [cleanedUrl]);
    if (restoredHere.size > 0) {
      const restoredLink = await findUserTrackedLink(admin, userId, cleanedUrl);
      const tracked = restoredLink
        ? await loadTrackedSummaryForProduct(admin, userId, restoredLink)
        : null;
      return NextResponse.json(
        { ok: true, signedIn: true, readOnly: false, tracked, shopPaused },
        { headers: EXTENSION_NO_STORE_HEADERS }
      );
    }

    const existing = await findUserTrackedLink(admin, userId, cleanedUrl);
    if (existing) {
      if (existing.product.id === productId) {
        const tracked = await loadTrackedSummaryForProduct(admin, userId, existing);
        return NextResponse.json(
          { ok: true, signedIn: true, readOnly: false, duplicate: true, tracked, shopPaused },
          { headers: EXTENSION_NO_STORE_HEADERS }
        );
      }
      return NextResponse.json(
        { error: 'This link is already attached to another product.' },
        { status: 409, headers: EXTENSION_NO_STORE_HEADERS }
      );
    }

    const { error: insertError } = await admin.from('tracked_links').insert({
      product_id: productId,
      url: cleanedUrl,
      retailer: detectRetailer(cleanedUrl) || 'Unknown shop',
      is_active: true
    });

    if (insertError) {
      console.error('[extension/attach] insert failed:', insertError.message);
      return NextResponse.json(
        { error: 'Something went wrong. Try again.' },
        { status: 500, headers: EXTENSION_NO_STORE_HEADERS }
      );
    }

    const attached = await findUserTrackedLink(admin, userId, cleanedUrl);
    const tracked = attached
      ? await loadTrackedSummaryForProduct(admin, userId, attached)
      : null;

    return NextResponse.json(
      { ok: true, signedIn: true, readOnly: false, tracked, shopPaused },
      { headers: EXTENSION_NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error('[extension/attach] failed:', err instanceof Error ? err.message : err);
    return NextResponse.json(
      { error: 'Something went wrong. Try again.' },
      { status: 500, headers: EXTENSION_NO_STORE_HEADERS }
    );
  }
}
