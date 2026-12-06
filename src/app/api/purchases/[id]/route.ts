import { NextResponse } from 'next/server';

import { getWritableApiAuth } from '@/lib/demoGuard';
import { isUuid } from '@/lib/purchases';

export const dynamic = 'force-dynamic';

const GENERIC_ERROR = 'Something went wrong. Try again.';

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const guard = await getWritableApiAuth();
  if (!guard.ok) return guard.response;
  const auth = guard.auth;

  const { id } = await context.params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: 'Purchase not found.' }, { status: 404 });
  }

  try {
    const { data, error } = await auth.supabase
      .from('purchases')
      .delete()
      .eq('id', id)
      .eq('owner_id', auth.userId)
      .select('id');

    if (error) {
      console.error('[purchases] delete failed:', error.message);
      return NextResponse.json({ error: GENERIC_ERROR }, { status: 500 });
    }
    if (!data || data.length === 0) {
      return NextResponse.json({ error: 'Purchase not found.' }, { status: 404 });
    }
    return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (err) {
    console.error('[purchases] delete failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: GENERIC_ERROR }, { status: 500 });
  }
}
