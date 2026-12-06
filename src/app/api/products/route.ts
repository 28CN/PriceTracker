import { NextRequest, NextResponse } from 'next/server';

import { consumeAuthRateLimit } from '@/lib/auth';
import {
  createProductWithLinks,
  validateProductInput,
  type ProductCreatePayload
} from '@/lib/createProduct';
import { getWritableApiAuth } from '@/lib/demoGuard';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const guard = await getWritableApiAuth();
    if (!guard.ok) return guard.response;
    const auth = guard.auth;
    const allowed = await consumeAuthRateLimit(
      request,
      'write',
      `${auth.userId}:products`,
      60,
      3600,
      true
    );
    if (!allowed) {
      return NextResponse.json({ error: 'Too many changes. Try again later.' }, { status: 429 });
    }
    const body = (await request.json().catch(() => ({}))) as ProductCreatePayload;

    const validated = validateProductInput(body);
    if (!validated.ok) {
      return NextResponse.json(
        validated.code ? { error: validated.error, code: validated.code } : { error: validated.error },
        { status: validated.status }
      );
    }

    const created = await createProductWithLinks(auth.supabase, auth.userId, validated.data);
    if (!created.ok) {
      return NextResponse.json(
        created.code ? { error: created.error, code: created.code } : { error: created.error },
        { status: created.status }
      );
    }

    return NextResponse.json({ ok: true, productId: created.productId });
  } catch (error) {
    console.error('[products]', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
  }
}
