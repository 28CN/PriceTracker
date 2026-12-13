import { NextRequest, NextResponse } from 'next/server';

import { consumeAuthRateLimit } from '@/lib/auth';
import { createProductWithLinks, validateProductInput } from '@/lib/createProduct';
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
import { detectRetailer } from '@/lib/retailer';
import { suggestedName } from '@/lib/trackLink';

export const dynamic = 'force-dynamic';

type ExtensionTrackPayload = {
  url?: unknown;
  title?: unknown;
  image?: unknown;
  price?: unknown;
  targetPrice?: unknown;
  categoryId?: unknown;
  newCategoryName?: unknown;
};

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
    `${userId}:ext-track`,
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

  const body = (await request.json().catch(() => ({}))) as ExtensionTrackPayload;
  const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
  const cleanedUrl = cleanHttpUrl(rawUrl);
  if (!cleanedUrl || cleanedUrl.length > 2048) {
    return NextResponse.json(
      { error: 'Valid shop URL is required.' },
      { status: 400, headers: EXTENSION_NO_STORE_HEADERS }
    );
  }

  const shopPaused = isShopPaused(cleanedUrl);

  try {
    const existing = await findUserTrackedLink(admin, userId, cleanedUrl);
    if (existing) {
      const tracked = await loadTrackedSummaryForProduct(admin, userId, existing);
      return NextResponse.json(
        {
          ok: true,
          signedIn: true,
          readOnly: false,
          duplicate: true,
          tracked,
          shopPaused
        },
        { headers: EXTENSION_NO_STORE_HEADERS }
      );
    }

    const rawTitle = typeof body.title === 'string' ? body.title.trim() : '';
    const derivedName =
      suggestedName({ title: rawTitle, url: cleanedUrl }) ||
      rawTitle.slice(0, 200) ||
      detectRetailer(cleanedUrl) ||
      'Product';

    const validated = validateProductInput({
      name: derivedName,
      links: [{ url: cleanedUrl }],
      imageUrl: body.image,
      targetPrice: body.targetPrice,
      categoryId: body.categoryId,
      newCategoryName: body.newCategoryName
    });

    if (!validated.ok) {
      return NextResponse.json(
        validated.code
          ? { error: validated.error, code: validated.code }
          : { error: validated.error },
        { status: validated.status, headers: EXTENSION_NO_STORE_HEADERS }
      );
    }

    const created = await createProductWithLinks(admin, userId, validated.data);
    if (!created.ok) {
      if (created.code === 'duplicate') {
        const dup = await findUserTrackedLink(admin, userId, cleanedUrl);
        if (dup) {
          const tracked = await loadTrackedSummaryForProduct(admin, userId, dup);
          return NextResponse.json(
            {
              ok: true,
              signedIn: true,
              readOnly: false,
              duplicate: true,
              tracked,
              shopPaused
            },
            { headers: EXTENSION_NO_STORE_HEADERS }
          );
        }
      }
      return NextResponse.json(
        created.code ? { error: created.error, code: created.code } : { error: created.error },
        { status: created.status, headers: EXTENSION_NO_STORE_HEADERS }
      );
    }

    const createdMatch = await findUserTrackedLink(admin, userId, cleanedUrl);
    const tracked = createdMatch
      ? await loadTrackedSummaryForProduct(admin, userId, createdMatch)
      : null;

    return NextResponse.json(
      {
        ok: true,
        signedIn: true,
        readOnly: false,
        productId: created.productId,
        tracked,
        shopPaused
      },
      { headers: EXTENSION_NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error('[extension/track] failed:', err instanceof Error ? err.message : err);
    return NextResponse.json(
      { error: 'Something went wrong. Try again.' },
      { status: 500, headers: EXTENSION_NO_STORE_HEADERS }
    );
  }
}
