import { NextResponse } from 'next/server';

import { getApiAuth } from '@/lib/auth';
import { getWritableApiAuth } from '@/lib/demoGuard';
import {
  parseSavedComparisons,
  parseSavedComparisonsBody,
  SAVED_COMPARISONS_PREFERENCE_KEY
} from '@/lib/savedComparisons';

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
      .eq('key', SAVED_COMPARISONS_PREFERENCE_KEY)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: 'Could not load saved comparisons.' }, { status: 500 });
    }

    const comparisons = parseSavedComparisons(data?.value);
    return NextResponse.json({ comparisons }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Could not load saved comparisons.' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const guard = await getWritableApiAuth();
    if (!guard.ok) return guard.response;
    const auth = guard.auth;

    const body = await request.json().catch(() => null);
    const comparisons = parseSavedComparisonsBody(body);
    if (comparisons === null) {
      return NextResponse.json({ error: 'Invalid saved comparisons payload.' }, { status: 400 });
    }

    const { error } = await auth.supabase.from('user_preferences').upsert({
      user_id: auth.userId,
      key: SAVED_COMPARISONS_PREFERENCE_KEY,
      value: { comparisons },
      updated_at: new Date().toISOString()
    });

    if (error) {
      return NextResponse.json({ error: 'Could not save comparisons.' }, { status: 500 });
    }

    return NextResponse.json({ ok: true, comparisons });
  } catch {
    return NextResponse.json({ error: 'Could not save comparisons.' }, { status: 500 });
  }
}
