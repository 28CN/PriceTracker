import { NextResponse } from 'next/server';

import { getApiAuth } from '@/lib/auth';
import { getWritableApiAuth } from '@/lib/demoGuard';
import {
  FUEL_PREFERENCE_KEY,
  fetchFuelPreference,
  parseFuelPreference
} from '@/lib/fuelPreference';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const auth = await getApiAuth();
    if (!auth) {
      return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
    }
    const preference = await fetchFuelPreference(auth.supabase, auth.userId);
    return NextResponse.json({ preference });
  } catch (error) {
    console.error('[preferences/fuel] GET failed:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const guard = await getWritableApiAuth();
    if (!guard.ok) return guard.response;
    const auth = guard.auth;

    const body = await request.json().catch(() => null);
    const preference = parseFuelPreference(body);
    if (!preference) {
      return NextResponse.json({ error: 'Invalid fuel preference.' }, { status: 400 });
    }

    const { error } = await auth.supabase
      .from('user_preferences')
      .upsert({
        user_id: auth.userId,
        key: FUEL_PREFERENCE_KEY,
        value: preference,
        updated_at: new Date().toISOString()
      });

    if (error) {
      console.error('[preferences/fuel] PUT failed:', error.message);
      return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
    }

    return NextResponse.json({ ok: true, preference });
  } catch (error) {
    console.error('[preferences/fuel] PUT failed:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
  }
}
