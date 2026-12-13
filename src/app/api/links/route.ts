import { NextRequest, NextResponse } from 'next/server';

import { isProductArchived } from '@/lib/archivedProducts';
import { consumeAuthRateLimit } from '@/lib/auth';
import { getWritableApiAuth } from '@/lib/demoGuard';
import { detectRetailer, isValidHttpUrl } from '@/lib/retailer';
import { restoreRemovedLinks } from '@/lib/removedLinks';
import { clampText, isUuid } from '@/lib/validate';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const guard = await getWritableApiAuth();
    if (!guard.ok) return guard.response;
    const auth = guard.auth;
    const allowed = await consumeAuthRateLimit(
      request,
      'write',
      `${auth.userId}:links`,
      60,
      3600,
      true
    );
    if (!allowed) {
      return NextResponse.json({ error: 'Too many changes. Try again later.' }, { status: 429 });
    }
    const body = (await request.json().catch(() => ({}))) as {
      productId?: string;
      links?: Array<{ url?: string; retailer?: string }>;
    };

    const productId = typeof body.productId === 'string' ? body.productId.trim() : '';
    if (!productId) {
      return NextResponse.json({ error: 'Product is required.' }, { status: 400 });
    }
    if (!isUuid(productId)) {
      return NextResponse.json({ error: 'Product not found.' }, { status: 404 });
    }

    const cleanedLinks = (Array.isArray(body.links) ? body.links : [])
      .map((link) => ({
        url: typeof link?.url === 'string' ? link.url.trim() : '',
        retailer: typeof link?.retailer === 'string' ? link.retailer.trim() : ''
      }))
      .filter((link) => link.url.length > 0);

    if (cleanedLinks.length === 0) {
      return NextResponse.json({ error: 'Add at least one link.' }, { status: 400 });
    }

    const tooLongUrl = cleanedLinks.find((link) => link.url.length > 2048);
    if (tooLongUrl) {
      return NextResponse.json({ error: 'Link URL must be 2048 characters or less.' }, { status: 400 });
    }

    const invalid = cleanedLinks.find((link) => !isValidHttpUrl(link.url));
    if (invalid) {
      return NextResponse.json({ error: `Not a valid link: ${invalid.url}` }, { status: 400 });
    }

    const tooLongRetailer = cleanedLinks.find((link) => link.retailer && !clampText(link.retailer, 80));
    if (tooLongRetailer) {
      return NextResponse.json({ error: 'Retailer name must be 80 characters or less.' }, { status: 400 });
    }

    const { supabase, userId } = auth;
    const { data: product } = await supabase
      .from('products')
      .select('id')
      .eq('id', productId)
      .eq('owner_id', userId)
      .maybeSingle();
    if (!product || (await isProductArchived(supabase, productId, userId))) {
      return NextResponse.json({ error: 'Product not found.' }, { status: 404 });
    }

    // Re-adding a previously removed shop URL restores the old link with its price history.
    const restored = await restoreRemovedLinks(
      supabase,
      productId,
      cleanedLinks.map((link) => link.url)
    );

    const rows = cleanedLinks
      .filter((link) => !restored.has(link.url))
      .map((link) => ({
        product_id: productId,
        url: link.url,
        retailer: link.retailer || detectRetailer(link.url) || 'Unknown shop',
        is_active: true
      }));

    if (rows.length === 0) {
      return NextResponse.json({ ok: true, added: restored.size, restored: restored.size });
    }

    const { error } = await supabase.from('tracked_links').insert(rows);
    if (error) {
      console.error('[links]', error.message);
      return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
    }

    return NextResponse.json({ ok: true, added: rows.length });
  } catch (error) {
    console.error('[links]', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
  }
}
