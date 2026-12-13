import { NextRequest, NextResponse } from 'next/server';

import { isProductArchived } from '@/lib/archivedProducts';
import { consumeAuthRateLimit } from '@/lib/auth';
import { getWritableApiAuth } from '@/lib/demoGuard';
import { dispatchCrawl } from '@/lib/github/dispatch';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import { isUuid } from '@/lib/validate';

export async function POST(request: NextRequest) {
  try {
    const guard = await getWritableApiAuth({ checkAdmin: true });
    if (!guard.ok) return guard.response;
    const auth = guard.auth;
    const allowed = await consumeAuthRateLimit(
      request,
      'write',
      `${auth.userId}:refresh`,
      60,
      3600,
      true
    );
    if (!allowed) {
      return NextResponse.json({ error: 'Too many changes. Try again later.' }, { status: 429 });
    }
    const body = (await request.json().catch(() => ({}))) as {
      productId?: unknown;
      linkId?: unknown;
    };

    const rawProductId = body.productId;
    const rawLinkId = body.linkId;
    let productId = '';
    let linkId = '';

    if (rawProductId !== undefined && rawProductId !== null && rawProductId !== '') {
      if (!isUuid(rawProductId)) {
        return NextResponse.json({ error: 'Invalid product ID.' }, { status: 400 });
      }
      productId = rawProductId;
    }

    if (rawLinkId !== undefined && rawLinkId !== null && rawLinkId !== '') {
      if (!isUuid(rawLinkId)) {
        return NextResponse.json({ error: 'Invalid link ID.' }, { status: 400 });
      }
      linkId = rawLinkId;
    }

    if (linkId) {
      const { data: link } = await auth.supabase
        .from('tracked_links')
        .select('product_id')
        .eq('id', linkId)
        .maybeSingle();
      if (!link?.product_id || (productId && link.product_id !== productId)) {
        return NextResponse.json({ error: 'Product not found.' }, { status: 404 });
      }
      productId = link.product_id;
    }

    if (productId) {
      const { data: ownedProduct } = await auth.supabase
        .from('products')
        .select('id')
        .eq('id', productId)
        .eq('owner_id', auth.userId)
        .maybeSingle();
      if (!ownedProduct || (await isProductArchived(auth.supabase, productId, auth.userId))) {
        return NextResponse.json({ error: 'Product not found.' }, { status: 404 });
      }
    } else if (!auth.isAdmin) {
      return NextResponse.json(
        { error: 'Only an administrator can refresh every account.' },
        { status: 403 }
      );
    }

    const admin = createAdminSupabaseClient();
    const { data: job, error: jobError } = await admin
      .from('crawl_jobs')
      .insert({
        requested_by: auth.userId,
        product_id: productId || null,
        link_id: linkId || null,
        status: 'pending'
      })
      .select('id')
      .single();
    if (jobError || !job) {
      const missingTable = /crawl_jobs|does not exist|42P01/i.test(jobError?.message || '');
      if (!missingTable) {
        console.error('[refresh]', jobError?.message || 'Could not save the refresh.');
        return NextResponse.json(
          { error: 'Something went wrong. Try again.' },
          { status: 500 }
        );
      }
    }

    const queuedMessage = 'Refresh queued. It will run on the next crawl.';
    const dispatch = await dispatchCrawl({
      product_id: productId,
      link_id: linkId,
      force_refresh: 'true'
    });
    if (!dispatch.ok) {
      if (dispatch.reason !== 'NOT_CONFIGURED') {
        console.warn(`[refresh] ${dispatch.message}`);
      }
      if (jobError || !job) {
        console.error('[refresh]', jobError?.message || 'Refresh could not be saved.');
        return NextResponse.json(
          { error: 'Something went wrong. Try again.' },
          { status: 500 }
        );
      }
      return NextResponse.json({ ok: true, message: queuedMessage });
    }

    return NextResponse.json({
      ok: true,
      message: 'Refresh queued. It will start shortly.'
    });
  } catch (error) {
    console.error('[refresh]', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
  }
}

