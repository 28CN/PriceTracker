import { NextRequest, NextResponse } from 'next/server';

import { isProductArchived, loadArchivedProductIds } from '@/lib/archivedProducts';
import { consumeAuthRateLimit, getApiAuth } from '@/lib/auth';
import {
  COLLECTION_COLUMNS,
  collectionMarkFromRow,
  isCollectionUuid,
  loadCollectionMarks,
  parseCollectionInput
} from '@/lib/collection';
import { getWritableApiAuth } from '@/lib/demoGuard';

export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = { 'Cache-Control': 'private, no-store' };
const GENERIC_ERROR = 'Something went wrong. Try again.';

export async function GET() {
  const auth = await getApiAuth();
  if (!auth) {
    return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
  }
  const [marks, archivedIds] = await Promise.all([
    loadCollectionMarks(auth.supabase, auth.userId),
    loadArchivedProductIds(auth.supabase, auth.userId)
  ]);
  const activeMarks =
    archivedIds.size > 0 ? marks.filter((mark) => !archivedIds.has(mark.productId)) : marks;
  return NextResponse.json({ marks: activeMarks }, { headers: NO_STORE_HEADERS });
}

export async function PUT(request: NextRequest) {
  const guard = await getWritableApiAuth();
  if (!guard.ok) return guard.response;
  const auth = guard.auth;

  const allowed = await consumeAuthRateLimit(request, 'write', `${auth.userId}:collection`, 120, 3600, true);
  if (!allowed) {
    return NextResponse.json({ error: 'Too many collection updates. Try again later.' }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Send the collection details.' }, { status: 400 });
  }

  const parsed = parseCollectionInput(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }
  const value = parsed.value;

  try {
    const { data: product, error: productError } = await auth.supabase
      .from('products')
      .select('id')
      .eq('id', value.productId)
      .eq('owner_id', auth.userId)
      .maybeSingle();

    if (productError) {
      console.error('[collection] product check failed:', productError.message);
      return NextResponse.json({ error: GENERIC_ERROR }, { status: 500 });
    }
    if (!product || (await isProductArchived(auth.supabase, value.productId, auth.userId))) {
      return NextResponse.json({ error: 'Item not found.' }, { status: 404 });
    }

    const { data, error } = await auth.supabase
      .from('collection_marks')
      .upsert(
        {
          owner_id: auth.userId,
          product_id: value.productId,
          status: value.status,
          quantity: value.quantity,
          note: value.note,
          updated_at: new Date().toISOString()
        },
        { onConflict: 'owner_id,product_id' }
      )
      .select(COLLECTION_COLUMNS)
      .single();

    if (error || !data) {
      console.error('[collection] upsert failed:', error?.message);
      return NextResponse.json({ error: GENERIC_ERROR }, { status: 500 });
    }
    return NextResponse.json({ mark: collectionMarkFromRow(data) }, { headers: NO_STORE_HEADERS });
  } catch (err) {
    console.error('[collection] upsert failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: GENERIC_ERROR }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const guard = await getWritableApiAuth();
  if (!guard.ok) return guard.response;
  const auth = guard.auth;

  const allowed = await consumeAuthRateLimit(request, 'write', `${auth.userId}:collection`, 120, 3600, true);
  if (!allowed) {
    return NextResponse.json({ error: 'Too many collection updates. Try again later.' }, { status: 429 });
  }

  const productId = new URL(request.url).searchParams.get('productId');
  if (!isCollectionUuid(productId)) {
    return NextResponse.json({ error: 'Item is not valid.' }, { status: 400 });
  }

  try {
    const { error } = await auth.supabase
      .from('collection_marks')
      .delete()
      .eq('owner_id', auth.userId)
      .eq('product_id', productId);

    if (error) {
      console.error('[collection] delete failed:', error.message);
      return NextResponse.json({ error: GENERIC_ERROR }, { status: 500 });
    }
    return NextResponse.json({ ok: true }, { headers: NO_STORE_HEADERS });
  } catch (err) {
    console.error('[collection] delete failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: GENERIC_ERROR }, { status: 500 });
  }
}
