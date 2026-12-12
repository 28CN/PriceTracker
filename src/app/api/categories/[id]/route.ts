import { NextResponse } from 'next/server';

import { validateCategoryName } from '@/lib/categoryName';
import { getWritableApiAuth } from '@/lib/demoGuard';
import { escapeLike } from '@/lib/escapeLike';
import { isUuid } from '@/lib/validate';

export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: RouteContext) {
  try {
    const guard = await getWritableApiAuth();
    if (!guard.ok) return guard.response;
    const auth = guard.auth;
    const { id } = await params;
    if (!isUuid(id)) {
      return NextResponse.json({ error: 'Not found.' }, { status: 404 });
    }

    const body = (await request.json().catch(() => null)) as {
      isPublic?: unknown;
      name?: unknown;
    } | null;

    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Nothing to update.' }, { status: 400 });
    }

    const patch: Record<string, unknown> = {};

    if (body.isPublic !== undefined) {
      if (typeof body.isPublic !== 'boolean') {
        return NextResponse.json({ error: 'Choose public or private.' }, { status: 400 });
      }
      patch.is_public = body.isPublic;
    }

    if (body.name !== undefined) {
      const checked = validateCategoryName(body.name);
      if (!checked.ok) {
        return NextResponse.json({ error: checked.error }, { status: 400 });
      }
      patch.name = checked.name;
    }

    if (Object.keys(patch).length === 0) {
      return NextResponse.json({ error: 'Nothing to update.' }, { status: 400 });
    }

    const { supabase, userId } = auth;

    if (typeof patch.name === 'string') {
      const { data: owned, error: ownedError } = await supabase
        .from('categories')
        .select('id')
        .eq('id', id)
        .eq('owner_id', userId)
        .maybeSingle();

      if (ownedError) {
        console.error('[categories/[id]]', ownedError.message);
        return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
      }
      if (!owned) {
        return NextResponse.json({ error: 'Category not found.' }, { status: 404 });
      }

      const { data: conflict, error: conflictError } = await supabase
        .from('categories')
        .select('id')
        .eq('owner_id', userId)
        .ilike('name', escapeLike(patch.name))
        .neq('id', id)
        .maybeSingle();

      if (conflictError) {
        console.error('[categories/[id]]', conflictError.message);
        return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
      }
      if (conflict) {
        return NextResponse.json(
          { error: 'A category with that name already exists.' },
          { status: 409 }
        );
      }
    }

    const { data, error } = await supabase
      .from('categories')
      .update(patch)
      .eq('id', id)
      .eq('owner_id', userId)
      .select('id, name, is_public')
      .maybeSingle();

    if (error) {
      if (error.code === '23505') {
        return NextResponse.json(
          { error: 'A category with that name already exists.' },
          { status: 409 }
        );
      }
      console.error('[categories/[id]]', error.message);
      return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
    }

    if (!data) {
      return NextResponse.json({ error: 'Category not found.' }, { status: 404 });
    }

    return NextResponse.json({
      ok: true,
      category: {
        id: data.id,
        name: data.name,
        isPublic: data.is_public !== false
      }
    });
  } catch (error) {
    console.error('[categories/[id]]', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
  }
}
