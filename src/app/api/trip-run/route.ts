import { NextRequest, NextResponse } from 'next/server';

import { consumeAuthRateLimit, getApiAuth } from '@/lib/auth';
import { getWritableApiAuth } from '@/lib/demoGuard';
import { fetchProducts } from '@/lib/queries';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import {
  parseShopGroupParam,
  parseTripRunInput,
  resolveTripItemShops,
  type TripRun
} from '@/lib/tripRun';
import { loadActiveTripRuns, TRIP_RUN_COLUMNS } from '@/lib/tripRunData';

export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = { 'Cache-Control': 'private, no-store' };
const GENERIC_ERROR = 'Something went wrong. Try again.';

export async function GET(request: NextRequest) {
  const auth = await getApiAuth();
  if (!auth) {
    return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
  }

  const rawGroup = new URL(request.url).searchParams.get('group');
  const group = rawGroup ? parseShopGroupParam(rawGroup) : null;
  if (rawGroup && !group) {
    return NextResponse.json({ error: 'Shop group is not valid.' }, { status: 400 });
  }

  const runs = await loadActiveTripRuns(auth.supabase, auth.userId);
  const filtered = group ? runs.filter((run) => run.shopGroup === group) : runs;
  return NextResponse.json({ runs: filtered }, { headers: NO_STORE_HEADERS });
}

export async function PUT(request: NextRequest) {
  const guard = await getWritableApiAuth();
  if (!guard.ok) return guard.response;
  const auth = guard.auth;

  const allowed = await consumeAuthRateLimit(
    request,
    'write',
    `${auth.userId}:trip-run`,
    120,
    3600,
    true
  );
  if (!allowed) {
    return NextResponse.json(
      { error: 'Too many trip updates. Try again later.' },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Send the trip details.' }, { status: 400 });
  }

  const parsed = parseTripRunInput(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }
  const value = parsed.value;

  try {
    const products = await fetchProducts(auth.supabase, auth.userId, { includeCheckStates: false });
    const resolvedItems = resolveTripItemShops(products, value.shopGroup, value.productIds);
    if (resolvedItems.length === 0) {
      return NextResponse.json(
        { error: 'Pick at least one item tracked in this shop group.' },
        { status: 400 }
      );
    }

    const admin = createAdminSupabaseClient();
    const nowIso = new Date().toISOString();

    const { data: existing, error: findError } = await admin
      .from('trip_runs')
      .select(TRIP_RUN_COLUMNS)
      .eq('owner_id', auth.userId)
      .eq('shop_group', value.shopGroup)
      .eq('status', 'active')
      .maybeSingle();

    if (findError) {
      console.error('[trip-run] lookup failed:', findError.message);
      return NextResponse.json({ error: GENERIC_ERROR }, { status: 500 });
    }

    let tripId: string;
    let createdAt: string;

    if (existing?.id) {
      const { error: touchError } = await admin
        .from('trip_runs')
        .update({ updated_at: nowIso })
        .eq('id', existing.id)
        .eq('owner_id', auth.userId);
      if (touchError) {
        console.error('[trip-run] update failed:', touchError.message);
        return NextResponse.json({ error: GENERIC_ERROR }, { status: 500 });
      }
      tripId = existing.id as string;
      createdAt = (existing.created_at as string) ?? nowIso;

      const { error: clearError } = await admin
        .from('trip_run_items')
        .delete()
        .eq('trip_id', tripId);
      if (clearError) {
        console.error('[trip-run] clear items failed:', clearError.message);
        return NextResponse.json({ error: GENERIC_ERROR }, { status: 500 });
      }
    } else {
      const { data: created, error: createError } = await admin
        .from('trip_runs')
        .insert({
          owner_id: auth.userId,
          shop_group: value.shopGroup,
          status: 'active',
          created_at: nowIso,
          updated_at: nowIso
        })
        .select(TRIP_RUN_COLUMNS)
        .single();

      if (createError || !created?.id) {
        console.error('[trip-run] create failed:', createError?.message);
        return NextResponse.json({ error: GENERIC_ERROR }, { status: 500 });
      }
      tripId = created.id as string;
      createdAt = (created.created_at as string) ?? nowIso;
    }

    const rowsToInsert = resolvedItems.map((item) => ({
      trip_id: tripId,
      product_id: item.productId,
      shop_key: item.shopKey
    }));

    const { error: insertItemsError } = await admin
      .from('trip_run_items')
      .insert(rowsToInsert);

    if (insertItemsError) {
      console.error('[trip-run] insert items failed:', insertItemsError.message);
      return NextResponse.json({ error: GENERIC_ERROR }, { status: 500 });
    }

    const run: TripRun = {
      id: tripId,
      shopGroup: value.shopGroup,
      status: 'active',
      createdAt,
      updatedAt: nowIso,
      items: resolvedItems.map((item) => ({
        productId: item.productId,
        shopKey: item.shopKey,
        checkedAt: null,
        checkedByLabel: null
      }))
    };

    return NextResponse.json({ run }, { headers: NO_STORE_HEADERS });
  } catch (err) {
    console.error('[trip-run] PUT failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: GENERIC_ERROR }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const guard = await getWritableApiAuth();
  if (!guard.ok) return guard.response;
  const auth = guard.auth;

  const allowed = await consumeAuthRateLimit(
    request,
    'write',
    `${auth.userId}:trip-run`,
    120,
    3600,
    true
  );
  if (!allowed) {
    return NextResponse.json(
      { error: 'Too many trip updates. Try again later.' },
      { status: 429 }
    );
  }

  const group = parseShopGroupParam(new URL(request.url).searchParams.get('group'));
  if (!group) {
    return NextResponse.json({ error: 'Shop group is not valid.' }, { status: 400 });
  }

  try {
    const admin = createAdminSupabaseClient();
    const { error } = await admin
      .from('trip_runs')
      .update({ status: 'done', updated_at: new Date().toISOString() })
      .eq('owner_id', auth.userId)
      .eq('shop_group', group)
      .eq('status', 'active');

    if (error) {
      console.error('[trip-run] DELETE failed:', error.message);
      return NextResponse.json({ error: GENERIC_ERROR }, { status: 500 });
    }

    return NextResponse.json({ ok: true }, { headers: NO_STORE_HEADERS });
  } catch (err) {
    console.error('[trip-run] DELETE failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: GENERIC_ERROR }, { status: 500 });
  }
}
