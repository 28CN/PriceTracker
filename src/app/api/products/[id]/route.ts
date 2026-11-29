import { NextResponse } from 'next/server';

import { getWritableApiAuth } from '@/lib/demoGuard';
import { clampText, isUuid } from '@/lib/validate';

export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: RouteContext) {
  try {
    const { id } = await params;
    const guard = await getWritableApiAuth();
    if (!guard.ok) return guard.response;
    const auth = guard.auth;
    if (!isUuid(id)) {
      return NextResponse.json({ error: 'Not found.' }, { status: 404 });
    }
    const body = (await request.json().catch(() => ({}))) as {
      name?: string;
      targetPrice?: string | number | null;
      imageUrl?: string | null;
    };

    const patch: Record<string, unknown> = {};

    if (body.imageUrl !== undefined) {
      const raw = body.imageUrl === null ? '' : String(body.imageUrl).trim();
      if (raw) {
        if (raw.length > 2048) {
          return NextResponse.json({ error: 'Image URL must be 2048 characters or less.' }, { status: 400 });
        }
        let parsed: URL | null = null;
        try {
          parsed = new URL(raw);
        } catch {
          parsed = null;
        }
        if (!parsed || parsed.protocol !== 'https:') {
          return NextResponse.json({ error: 'Image must be an https:// URL.' }, { status: 400 });
        }
      }
      patch.image_url = raw || null;
    }

    if (body.name !== undefined) {
      const rawName = String(body.name).trim();
      if (!rawName) {
        return NextResponse.json({ error: 'Product name is required.' }, { status: 400 });
      }
      const name = clampText(rawName, 200);
      if (!name) {
        return NextResponse.json({ error: 'Product name must be 200 characters or less.' }, { status: 400 });
      }
      patch.name = name;
    }

    if (body.targetPrice !== undefined) {
      const raw = body.targetPrice;
      const targetPrice =
        raw === null || raw === '' ? null : Number(raw);

      if (targetPrice !== null && !Number.isFinite(targetPrice)) {
        return NextResponse.json({ error: 'Goal price must be a number.' }, { status: 400 });
      }
      if (targetPrice !== null && (targetPrice < 0 || targetPrice > 1_000_000)) {
        return NextResponse.json(
          { error: 'Goal price must be between 0 and 1,000,000.' },
          { status: 400 }
        );
      }
      patch.target_price = targetPrice;
    }

    if (Object.keys(patch).length === 0) {
      return NextResponse.json({ error: 'Nothing to update.' }, { status: 400 });
    }

    const { error } = await auth.supabase
      .from('products')
      .update(patch)
      .eq('id', id)
      .eq('owner_id', auth.userId);

    if (error) {
      console.error('[products/[id]]', error.message);
      return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('[products/[id]]', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
  }
}
