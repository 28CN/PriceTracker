import { NextRequest, NextResponse } from 'next/server';

import { consumeAuthRateLimit, getApiAuth } from '@/lib/auth';
import { getWritableApiAuth } from '@/lib/demoGuard';
import {
  isMissingPickDismissalsTable,
  loadDismissedPickIds,
  parseDismissItemId
} from '@/lib/pickDismissals';

export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = { 'Cache-Control': 'private, no-store' };
const GENERIC_ERROR = 'Something went wrong. Try again.';

export async function GET() {
  const auth = await getApiAuth();
  if (!auth) {
    return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
  }
  const ids = await loadDismissedPickIds(auth.supabase, auth.userId);
  return NextResponse.json({ itemIds: [...ids] }, { headers: NO_STORE_HEADERS });
}

export async function POST(request: NextRequest) {
  const guard = await getWritableApiAuth();
  if (!guard.ok) return guard.response;
  const auth = guard.auth;

  const allowed = await consumeAuthRateLimit(
    request,
    'write',
    `${auth.userId}:pick-dismiss`,
    120,
    3600,
    true
  );
  if (!allowed) {
    return NextResponse.json({ error: 'Too many changes. Try again later.' }, { status: 429 });
  }

  const body = (await request.json().catch(() => null)) as { itemId?: unknown } | null;
  const itemId = parseDismissItemId(body?.itemId);
  if (!itemId) {
    return NextResponse.json({ error: 'Choose an item to hide.' }, { status: 400 });
  }

  try {
    const { error } = await auth.supabase
      .from('pick_dismissals')
      .upsert(
        { owner_id: auth.userId, item_id: itemId },
        { onConflict: 'owner_id,item_id', ignoreDuplicates: true }
      );

    if (error) {
      if (isMissingPickDismissalsTable(error)) {
        return NextResponse.json({ ok: true, itemId, persisted: false }, { headers: NO_STORE_HEADERS });
      }
      console.error('[catalogue/picks/dismiss] insert failed:', error.message);
      return NextResponse.json({ error: GENERIC_ERROR }, { status: 500 });
    }

    return NextResponse.json({ ok: true, itemId, persisted: true }, { headers: NO_STORE_HEADERS });
  } catch (err) {
    console.error('[catalogue/picks/dismiss] insert failed:', err instanceof Error ? err.message : err);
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
    `${auth.userId}:pick-dismiss`,
    120,
    3600,
    true
  );
  if (!allowed) {
    return NextResponse.json({ error: 'Too many changes. Try again later.' }, { status: 429 });
  }

  const queryItemId = new URL(request.url).searchParams.get('itemId');
  let itemId = parseDismissItemId(queryItemId);
  if (!itemId) {
    const body = (await request.json().catch(() => null)) as { itemId?: unknown } | null;
    itemId = parseDismissItemId(body?.itemId);
  }
  if (!itemId) {
    return NextResponse.json({ error: 'Choose an item to restore.' }, { status: 400 });
  }

  try {
    const { error } = await auth.supabase
      .from('pick_dismissals')
      .delete()
      .eq('owner_id', auth.userId)
      .eq('item_id', itemId);

    if (error) {
      if (isMissingPickDismissalsTable(error)) {
        return NextResponse.json({ ok: true, itemId, persisted: false }, { headers: NO_STORE_HEADERS });
      }
      console.error('[catalogue/picks/dismiss] delete failed:', error.message);
      return NextResponse.json({ error: GENERIC_ERROR }, { status: 500 });
    }

    return NextResponse.json({ ok: true, itemId, persisted: true }, { headers: NO_STORE_HEADERS });
  } catch (err) {
    console.error('[catalogue/picks/dismiss] delete failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: GENERIC_ERROR }, { status: 500 });
  }
}
