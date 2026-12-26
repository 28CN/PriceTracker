import { NextRequest, NextResponse } from 'next/server';

import { consumeAuthRateLimit, getApiAuth } from '@/lib/auth';
import { getWritableApiAuth } from '@/lib/demoGuard';
import { loadPurchases, parsePurchaseInput, purchaseFromRow, PURCHASE_COLUMNS } from '@/lib/purchases';

export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = { 'Cache-Control': 'private, no-store' };
const GENERIC_ERROR = 'Something went wrong. Try again.';

export async function GET() {
  const auth = await getApiAuth();
  if (!auth) {
    return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
  }
  const purchases = await loadPurchases(auth.supabase, auth.userId);
  return NextResponse.json({ purchases }, { headers: NO_STORE_HEADERS });
}

export async function POST(request: NextRequest) {
  const guard = await getWritableApiAuth();
  if (!guard.ok) return guard.response;
  const auth = guard.auth;

  const allowed = await consumeAuthRateLimit(request, 'write', `${auth.userId}:purchase`, 60, 3600, true);
  if (!allowed) {
    return NextResponse.json({ error: 'Too many purchases logged. Try again later.' }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Send the purchase details.' }, { status: 400 });
  }

  const parsed = parsePurchaseInput(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }
  const value = parsed.value;

  try {
    if (value.productId) {
      const { data: ownedProduct, error: productError } = await auth.supabase
        .from('products')
        .select('id')
        .eq('id', value.productId)
        .eq('owner_id', auth.userId)
        .maybeSingle();

      if (productError) {
        console.error('[purchases] product check failed:', productError.message);
        return NextResponse.json({ error: GENERIC_ERROR }, { status: 500 });
      }
      if (!ownedProduct) {
        return NextResponse.json({ error: 'Product not found.' }, { status: 404 });
      }
    }

    const { data, error } = await auth.supabase
      .from('purchases')
      .insert({
        owner_id: auth.userId,
        product_id: value.productId,
        product_name: value.productName,
        shop: value.shop,
        price: value.price,
        quantity: value.quantity,
        usual_price: value.usualPrice,
        bought_on: value.boughtOn
      })
      .select(PURCHASE_COLUMNS)
      .single();

    if (error || !data) {
      console.error('[purchases] insert failed:', error?.message);
      return NextResponse.json({ error: GENERIC_ERROR }, { status: 500 });
    }
    return NextResponse.json({ purchase: purchaseFromRow(data) }, { status: 201, headers: NO_STORE_HEADERS });
  } catch (err) {
    console.error('[purchases] insert failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: GENERIC_ERROR }, { status: 500 });
  }
}
