import { NextResponse } from 'next/server';

import { getApiAuth } from '@/lib/auth';
import { CATEGORY_LAYOUT_KEY, fetchCategoryLayout, parseCategoryLayout } from '@/lib/categoryLayout';
import { getWritableApiAuth } from '@/lib/demoGuard';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const auth = await getApiAuth();
    if (!auth) {
      return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
    }
    const layout = await fetchCategoryLayout(auth.supabase, auth.userId);
    return NextResponse.json({ layout });
  } catch (error) {
    console.error('[preferences] GET failed:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const guard = await getWritableApiAuth();
    if (!guard.ok) return guard.response;
    const auth = guard.auth;
    const body = await request.json().catch(() => null);
    const layout = parseCategoryLayout(body);
    if (!layout) {
      return NextResponse.json({ error: 'Invalid layout.' }, { status: 400 });
    }

    const { error } = await auth.supabase
      .from('user_preferences')
      .upsert({
        user_id: auth.userId,
        key: CATEGORY_LAYOUT_KEY,
        value: layout,
        updated_at: new Date().toISOString()
      });

    if (error) {
      console.error('[preferences] PUT failed:', error.message);
      return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('[preferences] PUT failed:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
  }
}
