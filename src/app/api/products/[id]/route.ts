import { NextResponse } from 'next/server';

import { isMissingArchivedProductsTable } from '@/lib/archivedProducts';
import { validateCategoryName } from '@/lib/categoryName';
import { getWritableApiAuth } from '@/lib/demoGuard';
import { escapeLike } from '@/lib/escapeLike';
import { isValidHttpUrl } from '@/lib/retailer';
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
      categoryId?: string | null;
      categoryName?: string | null;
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
        if (!parsed || parsed.protocol !== 'https:' || !isValidHttpUrl(raw)) {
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

    if (body.categoryName !== undefined && body.categoryName !== null) {
      const checked = validateCategoryName(body.categoryName);
      if (!checked.ok) {
        return NextResponse.json({ error: checked.error }, { status: 400 });
      }
      const { data: existing, error: findError } = await auth.supabase
        .from('categories')
        .select('id')
        .eq('owner_id', auth.userId)
        .ilike('name', escapeLike(checked.name))
        .maybeSingle();

      if (findError) {
        console.error('[products/[id]]', findError.message);
        return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
      }

      if (existing?.id) {
        patch.category_id = existing.id;
      } else {
        const { data: created, error: createError } = await auth.supabase
          .from('categories')
          .insert({ name: checked.name, owner_id: auth.userId })
          .select('id')
          .single();

        if (createError?.code === '23505') {
          const { data: raced } = await auth.supabase
            .from('categories')
            .select('id')
            .eq('owner_id', auth.userId)
            .ilike('name', escapeLike(checked.name))
            .maybeSingle();
          if (raced?.id) {
            patch.category_id = raced.id;
          } else {
            return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
          }
        } else if (createError || !created?.id) {
          console.error('[products/[id]]', createError?.message);
          return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
        } else {
          patch.category_id = created.id;
        }
      }
    } else if (body.categoryId !== undefined) {
      if (body.categoryId === null || body.categoryId === '') {
        patch.category_id = null;
      } else if (typeof body.categoryId === 'string') {
        if (!isUuid(body.categoryId)) {
          return NextResponse.json({ error: 'Category not found.' }, { status: 404 });
        }
        const { data: ownedCategory, error: catError } = await auth.supabase
          .from('categories')
          .select('id')
          .eq('id', body.categoryId)
          .eq('owner_id', auth.userId)
          .maybeSingle();

        if (catError) {
          console.error('[products/[id]]', catError.message);
          return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
        }
        if (!ownedCategory) {
          return NextResponse.json({ error: 'Category not found.' }, { status: 404 });
        }
        patch.category_id = ownedCategory.id;
      } else {
        return NextResponse.json({ error: 'Invalid category.' }, { status: 400 });
      }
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

export async function DELETE(_request: Request, { params }: RouteContext) {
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
      console.error('[products/[id]]', lookupError.message);
      return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
    }
    if (!ownedProduct) {
      return NextResponse.json({ error: 'Product not found.' }, { status: 404 });
    }

    // Soft-delete via archived_products so tracked_links and price_history are never destroyed.
    const { error: archiveError } = await auth.supabase
      .from('archived_products')
      .insert({ product_id: id, owner_id: auth.userId });

    if (archiveError && archiveError.code !== '23505') {
      if (isMissingArchivedProductsTable(archiveError)) {
        return NextResponse.json(
          { error: 'Deleting products is not available yet. Try again shortly.' },
          { status: 503 }
        );
      }
      console.error('[products/[id]]', archiveError.message);
      return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('[products/[id]]', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
  }
}
