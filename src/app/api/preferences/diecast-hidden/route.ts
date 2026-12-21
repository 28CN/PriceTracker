import { NextResponse } from 'next/server';

import { getApiAuth } from '@/lib/auth';
import { getWritableApiAuth } from '@/lib/demoGuard';
import {
  DIECAST_HIDDEN_PREFERENCE_KEY,
  parseDiecastHidden,
  parseDiecastHiddenBody
} from '@/lib/diecastHidden';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const auth = await getApiAuth();
    if (!auth) {
      return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
    }
    const { data, error } = await auth.supabase
      .from('user_preferences')
      .select('value')
      .eq('user_id', auth.userId)
      .eq('key', DIECAST_HIDDEN_PREFERENCE_KEY)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: 'Could not load hidden picks.' }, { status: 500 });
    }

    const hiddenIds = parseDiecastHidden(data?.value);
    return NextResponse.json({ hiddenIds }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Could not load hidden picks.' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const guard = await getWritableApiAuth();
    if (!guard.ok) return guard.response;
    const auth = guard.auth;

    const body = await request.json().catch(() => null);
    const hiddenIds = parseDiecastHiddenBody(body);
    if (hiddenIds === null) {
      return NextResponse.json({ error: 'Invalid hidden picks payload.' }, { status: 400 });
    }

    const { error } = await auth.supabase
      .from('user_preferences')
      .upsert({
        user_id: auth.userId,
        key: DIECAST_HIDDEN_PREFERENCE_KEY,
        value: { hiddenIds },
        updated_at: new Date().toISOString()
      });

    if (error) {
      return NextResponse.json({ error: 'Could not save hidden picks.' }, { status: 500 });
    }

    return NextResponse.json({ ok: true, hiddenIds });
  } catch {
    return NextResponse.json({ error: 'Could not save hidden picks.' }, { status: 500 });
  }
}
