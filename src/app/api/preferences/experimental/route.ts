import { NextResponse } from 'next/server';

import { getApiAuth } from '@/lib/auth';
import { getWritableApiAuth } from '@/lib/demoGuard';
import {
  EXPERIMENTAL_PREFERENCE_KEY,
  mergeExperimentalFeatures,
  parseExperimentalPatch,
  parseExperimentalPreferences
} from '@/lib/experimental';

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
      .eq('key', EXPERIMENTAL_PREFERENCE_KEY)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: 'Could not load experimental features.' }, { status: 500 });
    }

    const experimental = parseExperimentalPreferences(data?.value);
    return NextResponse.json({ experimental }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Could not load experimental features.' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const guard = await getWritableApiAuth();
    if (!guard.ok) return guard.response;
    const auth = guard.auth;

    const body = await request.json().catch(() => null);
    const patch = parseExperimentalPatch(body);
    if (!patch) {
      return NextResponse.json({ error: 'Invalid experimental feature settings.' }, { status: 400 });
    }

    const { data: existing, error: readError } = await auth.supabase
      .from('user_preferences')
      .select('value')
      .eq('user_id', auth.userId)
      .eq('key', EXPERIMENTAL_PREFERENCE_KEY)
      .maybeSingle();

    if (readError) {
      return NextResponse.json({ error: 'Could not save experimental features.' }, { status: 500 });
    }

    const next = mergeExperimentalFeatures(parseExperimentalPreferences(existing?.value), patch);

    const { error } = await auth.supabase
      .from('user_preferences')
      .upsert({
        user_id: auth.userId,
        key: EXPERIMENTAL_PREFERENCE_KEY,
        value: next,
        updated_at: new Date().toISOString()
      });

    if (error) {
      return NextResponse.json({ error: 'Could not save experimental features.' }, { status: 500 });
    }

    return NextResponse.json({ ok: true, experimental: next });
  } catch {
    return NextResponse.json({ error: 'Could not save experimental features.' }, { status: 500 });
  }
}
