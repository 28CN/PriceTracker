import { NextResponse } from 'next/server';

import { getWritableApiAuth } from '@/lib/demoGuard';
import { isUuid } from '@/lib/validate';

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: RouteContext) {
  const guard = await getWritableApiAuth();
  if (!guard.ok) return guard.response;
  const auth = guard.auth;
  const { id } = await params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: 'Not found.' }, { status: 404 });
  }
  const body = await request.json().catch(() => null);
  if (typeof body?.isPublic !== 'boolean') {
    return NextResponse.json({ error: 'Choose public or private.' }, { status: 400 });
  }

  const { error } = await auth.supabase
    .from('categories')
    .update({ is_public: body.isPublic })
    .eq('id', id)
    .eq('owner_id', auth.userId);
  if (error) {
    console.error('[categories/[id]]', error.message);
    return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
