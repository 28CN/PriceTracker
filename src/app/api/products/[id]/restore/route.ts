import { NextResponse } from 'next/server';

import {
  isMissingArchivedProductsTable,
  unarchiveProductIds
} from '@/lib/archivedProducts';
import { getWritableApiAuth } from '@/lib/demoGuard';
import { isUuid } from '@/lib/validate';

export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(_request: Request, { params }: RouteContext) {
  try {
    const { id } = await params;
    const guard = await getWritableApiAuth();
    if (!guard.ok) return guard.response;
    const auth = guard.auth;

    if (!isUuid(id)) {
      return NextResponse.json({ error: 'Not found.' }, { status: 404 });
    }

    const { data: ownedProduct, error: lookupError } = await auth.supabase
      .from('products')
      .select('id')
      .eq('id', id)
      .eq('owner_id', auth.userId)
      .maybeSingle();

    if (lookupError) {
      console.error('[products/[id]/restore]', lookupError.message);
      return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
    }
    if (!ownedProduct) {
      return NextResponse.json({ error: 'Product not found.' }, { status: 404 });
    }

    const { data: archivedRow, error: archivedError } = await auth.supabase
      .from('archived_products')
      .select('product_id')
      .eq('product_id', id)
      .eq('owner_id', auth.userId)
      .maybeSingle();

    if (archivedError) {
      if (isMissingArchivedProductsTable(archivedError)) {
        return NextResponse.json(
          { error: 'Restoring products is not available yet. Try again shortly.' },
          { status: 503 }
        );
      }
      console.error('[products/[id]/restore]', archivedError.message);
      return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
    }
    if (!archivedRow) {
      return NextResponse.json({ error: 'Product is not deleted.' }, { status: 404 });
    }

    const restored = await unarchiveProductIds(auth.supabase, auth.userId, [id]);
    if (!restored) {
      return NextResponse.json(
        { error: 'Could not restore the product. Try again.' },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('[products/[id]/restore]', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
  }
}
