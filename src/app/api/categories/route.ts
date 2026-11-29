import { NextResponse } from 'next/server';

import { getWritableApiAuth } from '@/lib/demoGuard';
import { escapeLike } from '@/lib/escapeLike';
import { clampText } from '@/lib/validate';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const guard = await getWritableApiAuth();
    if (!guard.ok) return guard.response;
    const auth = guard.auth;
    const body = (await request.json().catch(() => ({}))) as { name?: string };
    const rawName = typeof body.name === 'string' ? body.name.trim() : '';

    if (!rawName) {
      return NextResponse.json({ error: 'Category name is required.' }, { status: 400 });
    }
    const name = clampText(rawName, 60);
    if (!name) {
      return NextResponse.json({ error: 'Category name must be 60 characters or less.' }, { status: 400 });
    }

    const { supabase, userId } = auth;

    const { data: existing } = await supabase
      .from('categories')
      .select('id, name')
      .eq('owner_id', userId)
      .ilike('name', escapeLike(name))
      .maybeSingle();

    if (existing) {
      return NextResponse.json({ category: existing, created: false });
    }

    const { data, error } = await supabase
      .from('categories')
      .insert({ name, owner_id: userId })
      .select('id, name')
      .single();

    if (error) {
      console.error('[categories]', error.message);
      return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
    }

    return NextResponse.json({ category: data, created: true });
  } catch (error) {
    console.error('[categories]', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
  }
}
