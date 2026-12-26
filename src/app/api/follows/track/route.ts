import { NextResponse } from 'next/server';

import { loadArchivedProductIds, unarchiveProductIds } from '@/lib/archivedProducts';
import { consumeAuthRateLimit } from '@/lib/auth';

import { getWritableApiAuth } from '@/lib/demoGuard';
import { FOLLOWED_CATEGORY_NAME, isFindTracked, normaliseTrackedUrlSet } from '@/lib/follows';
import { dispatchCrawl } from '@/lib/github/dispatch';
import { cleanHttpUrl } from '@/lib/productUrl';
import { isValidHttpUrl } from '@/lib/retailer';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import { restoreRemovedLinks } from '@/lib/removedLinks';

export const dynamic = 'force-dynamic';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type FindRecord = {
  id: string;
  follow_key: string;
  retailer: string;
  url: string;
  name: string;
  image_url: string | null;
  price: number | string | null;
};

/**
 * Add one discovered series find to the signed-in user's list under "Followed".
 * Never accepts a URL from the client: looks up `findId` server-side and checks
 * that the user follows `find.follow_key`.
 */
export async function POST(request: Request) {
  try {
    const guard = await getWritableApiAuth();
    if (!guard.ok) return guard.response;
    const allowed = await consumeAuthRateLimit(
      request as Parameters<typeof consumeAuthRateLimit>[0],
      'write',
      `${guard.auth.userId}:follows-track`,
      30,
      3600,
      true
    );
    if (!allowed) {
      return NextResponse.json({ error: 'Too many changes. Try again later.' }, { status: 429 });
    }
    const { supabase, userId } = guard.auth;

    const body = (await request.json().catch(() => null)) as { findId?: unknown } | null;
    const findId = typeof body?.findId === 'string' ? body.findId.trim() : '';
    if (!UUID_PATTERN.test(findId)) {
      return NextResponse.json({ error: 'Invalid find.' }, { status: 400 });
    }

    const admin = createAdminSupabaseClient();
    const { data: findData, error: findError } = await admin
      .from('series_finds')
      .select('id, follow_key, retailer, url, name, image_url, price')
      .eq('id', findId)
      .maybeSingle();

    if (findError) {
      return NextResponse.json({ error: 'Could not load find.' }, { status: 500 });
    }
    const find = findData as FindRecord | null;
    if (!find) {
      return NextResponse.json({ error: 'Find not found.' }, { status: 404 });
    }

    // Verify the caller actually follows this series.
    const { data: pref, error: prefError } = await supabase
      .from('deal_brand_prefs')
      .select('brand_key')
      .eq('user_id', userId)
      .eq('brand_key', find.follow_key)
      .eq('state', 'follow')
      .maybeSingle();

    if (prefError) {
      return NextResponse.json({ error: 'Could not check your follows.' }, { status: 500 });
    }
    if (!pref) {
      return NextResponse.json({ error: 'Follow this series first.' }, { status: 403 });
    }

    const cleanedUrl = cleanHttpUrl(find.url);
    if (!cleanedUrl || !cleanedUrl.startsWith('https://') || !isValidHttpUrl(cleanedUrl)) {
      return NextResponse.json({ error: 'Invalid shop link.' }, { status: 400 });
    }

    // Duplicate check against the user's tracked links (ignoring archived products; re-tracking un-archives).
    const [{ data: existingRows, error: dupError }, archivedIds] = await Promise.all([
      supabase
        .from('tracked_links')
        .select('url, product_id, removed_at, products!inner(owner_id)')
        .eq('products.owner_id', userId),
      loadArchivedProductIds(supabase, userId)
    ]);

    if (dupError) {
      return NextResponse.json({ error: 'Could not check your tracked list.' }, { status: 500 });
    }

    const allExisting = (existingRows || []) as Array<{ url?: unknown; product_id?: unknown; removed_at?: unknown }>;
    const activeUrls: string[] = [];
    let archivedProductId: string | null = null;
    let removedProductId: string | null = null;
    for (const row of allExisting) {
      const url = typeof row.url === 'string' ? row.url : '';
      const pid = typeof row.product_id === 'string' ? row.product_id : '';
      if (!url) continue;
      if (row.removed_at && pid && !archivedIds.has(pid)) {
        if (!removedProductId && isFindTracked(cleanedUrl, normaliseTrackedUrlSet([url]))) {
          removedProductId = pid;
        }
      } else if (pid && archivedIds.has(pid)) {
        if (!archivedProductId && isFindTracked(cleanedUrl, normaliseTrackedUrlSet([url]))) {
          archivedProductId = pid;
        }
      } else {
        activeUrls.push(url);
      }
    }

    const trackedSet = normaliseTrackedUrlSet(activeUrls);

    if (isFindTracked(cleanedUrl, trackedSet)) {
      return NextResponse.json({
        ok: true,
        tracked: true,
        alreadyTracked: true,
        productId: null
      });
    }

    if (removedProductId) {
      const restored = await restoreRemovedLinks(supabase, removedProductId, [cleanedUrl]);
      if (restored.size > 0) {
        return NextResponse.json({
          ok: true,
          tracked: true,
          alreadyTracked: false,
          productId: removedProductId
        });
      }
    }

    if (archivedProductId && (await unarchiveProductIds(supabase, userId, [archivedProductId]))) {
      await restoreRemovedLinks(supabase, archivedProductId, [cleanedUrl]);
      return NextResponse.json({
        ok: true,
        tracked: true,
        alreadyTracked: false,
        productId: archivedProductId
      });
    }

    // Resolve or create the user's "Followed" category.
    let categoryId: string | null = null;
    const { data: existingCategory, error: catReadError } = await supabase
      .from('categories')
      .select('id')
      .eq('owner_id', userId)
      .ilike('name', FOLLOWED_CATEGORY_NAME)
      .maybeSingle();

    if (catReadError) {
      return NextResponse.json({ error: 'Could not load categories.' }, { status: 500 });
    }

    if (existingCategory?.id) {
      categoryId = existingCategory.id;
    } else {
      const { data: createdCategory, error: catCreateError } = await supabase
        .from('categories')
        .insert({ name: FOLLOWED_CATEGORY_NAME, owner_id: userId })
        .select('id')
        .single();

      if (catCreateError || !createdCategory?.id) {
        return NextResponse.json({ error: 'Could not create Followed category.' }, { status: 500 });
      }
      categoryId = createdCategory.id;
    }

    const rawImage = (find.image_url || '').trim();
    const imageUrl =
      rawImage.startsWith('https://') && rawImage.length < 2000 && isValidHttpUrl(rawImage)
        ? rawImage
        : null;

    const { data: product, error: productError } = await supabase
      .from('products')
      .insert({
        name: find.name,
        category_id: categoryId,
        target_price: null,
        owner_id: userId,
        ...(imageUrl ? { image_url: imageUrl } : {})
      })
      .select('id')
      .single();

    if (productError || !product?.id) {
      return NextResponse.json({ error: 'Could not save product.' }, { status: 500 });
    }

    const { error: linkError } = await supabase.from('tracked_links').insert({
      product_id: product.id,
      url: cleanedUrl,
      retailer: find.retailer,
      is_active: true
    });

    if (linkError) {
      return NextResponse.json({ error: 'Could not save shop link.' }, { status: 500 });
    }

    // Queue first price check via the existing crawl_jobs + dispatchCrawl mechanism.
    try {
      const { error: jobError } = await admin.from('crawl_jobs').insert([
        {
          requested_by: userId,
          product_id: product.id,
          link_id: null,
          status: 'pending'
        }
      ]);
      if (jobError && !/crawl_jobs|does not exist|42P01/i.test(jobError.message)) {
        console.warn('[follows/track] could not queue crawl_jobs:', jobError.message);
      }
    } catch (error) {
      console.warn(
        '[follows/track] crawl_jobs skipped:',
        error instanceof Error ? error.message : String(error)
      );
    }

    try {
      const dispatch = await dispatchCrawl({
        product_id: product.id,
        link_id: '',
        force_refresh: 'true'
      });
      if (!dispatch.ok && dispatch.reason !== 'NOT_CONFIGURED') {
        console.warn(`[follows/track] ${dispatch.message}`);
      }
    } catch (error) {
      console.warn(
        '[follows/track] dispatch failed:',
        error instanceof Error ? error.message : String(error)
      );
    }

    return NextResponse.json({
      ok: true,
      tracked: true,
      alreadyTracked: false,
      productId: product.id
    });
  } catch (error) {
    console.error('[follows/track] POST failed:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
  }
}
