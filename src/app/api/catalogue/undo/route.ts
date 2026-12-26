import { NextResponse, type NextRequest } from 'next/server';

import { loadArchivedProductIds } from '@/lib/archivedProducts';
import { consumeAuthRateLimit } from '@/lib/auth';

import { getWritableApiAuth } from '@/lib/demoGuard';

export const dynamic = 'force-dynamic';

const MAX_ITEMS = 60;
const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;

type UndoBody = {
  productIds?: unknown;
};

export async function POST(request: NextRequest) {
  try {
    const guard = await getWritableApiAuth();
    if (!guard.ok) return guard.response;
    const allowed = await consumeAuthRateLimit(
      request,
      'write',
      `${guard.auth.userId}:catalogue-undo`,
      20,
      3600,
      true
    );
    if (!allowed) {
      return NextResponse.json({ error: 'Too many changes. Try again later.' }, { status: 429 });
    }
    const { supabase, userId } = guard.auth;

    const body = (await request.json().catch(() => ({}))) as UndoBody;
    if (!Array.isArray(body?.productIds)) {
      return NextResponse.json({ error: 'Choose at least one product.' }, { status: 400 });
    }

    const rawIds = body.productIds
      .filter((id): id is string => typeof id === 'string')
      .map((id) => id.trim())
      .filter(Boolean);

    if (rawIds.length === 0) {
      return NextResponse.json({ error: 'Choose at least one product.' }, { status: 400 });
    }
    if (rawIds.length > MAX_ITEMS) {
      return NextResponse.json(
        { error: `You can undo at most ${MAX_ITEMS} products at a time.` },
        { status: 400 }
      );
    }

    const productIds = Array.from(new Set(rawIds));

    const [{ data: products, error: productsError }, archivedIds] = await Promise.all([
      supabase
        .from('products')
        .select('id, owner_id, created_at')
        .in('id', productIds),
      loadArchivedProductIds(supabase, userId)
    ]);

    if (productsError) {
      return NextResponse.json({ error: 'Could not fetch products.' }, { status: 500 });
    }

    const productMap = new Map<
      string,
      { id: string; owner_id: string | null; created_at: string | null }
    >();
    for (const p of (products || []) as Array<{
      id: string;
      owner_id: string | null;
      created_at: string | null;
    }>) {
      if (!archivedIds.has(p.id)) {
        productMap.set(p.id, p);
      }
    }

    const now = Date.now();
    const candidateIds: string[] = [];

    for (const id of productIds) {
      const product = productMap.get(id);
      if (!product || product.owner_id !== userId) continue;

      const createdAtMs = product.created_at ? new Date(product.created_at).getTime() : NaN;
      const ageMs = now - createdAtMs;

      // Created less than 15 minutes ago
      if (!isNaN(createdAtMs) && ageMs < FIFTEEN_MINUTES_MS && ageMs >= -60_000) {
        candidateIds.push(id);
      }
    }

    const removableIds = new Set<string>();

    if (candidateIds.length > 0) {
      const { data: links, error: linksError } = await supabase
        .from('tracked_links')
        .select('id, product_id')
        .in('product_id', candidateIds);

      if (linksError) {
        return NextResponse.json({ error: 'Could not check tracked links.' }, { status: 500 });
      }

      const linksByProduct = new Map<string, string[]>();
      for (const link of (links || []) as Array<{ id: string; product_id: string }>) {
        if (link.id && link.product_id) {
          const arr = linksByProduct.get(link.product_id) || [];
          arr.push(link.id);
          linksByProduct.set(link.product_id, arr);
        }
      }

      for (const candId of candidateIds) {
        const linkIds = linksByProduct.get(candId) || [];
        if (linkIds.length === 0) {
          removableIds.add(candId);
          continue;
        }

        const { count, error: countError } = await supabase
          .from('price_history')
          .select('*', { count: 'exact', head: true })
          .in('link_id', linkIds);

        if (countError) {
          return NextResponse.json({ error: 'Could not check price history.' }, { status: 500 });
        }

        if (typeof count === 'number' && count === 0) {
          removableIds.add(candId);
        }
      }
    }

    const toDelete = Array.from(removableIds);
    if (toDelete.length > 0) {
      const { error: deleteError } = await supabase
        .from('products')
        .delete()
        .in('id', toDelete)
        .eq('owner_id', userId);

      if (deleteError) {
        return NextResponse.json({ error: 'Could not remove products.' }, { status: 500 });
      }
    }

    const removed: string[] = [];
    const kept: string[] = [];

    for (const id of productIds) {
      if (removableIds.has(id)) {
        removed.push(id);
      } else {
        kept.push(id);
      }
    }

    return NextResponse.json({ removed, kept });
  } catch (error) {
    console.error('[catalogue/undo] POST failed:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
  }
}
