import { NextResponse } from 'next/server';

import { getApiAuth } from '@/lib/auth';
import { getWritableApiAuth } from '@/lib/demoGuard';
import {
  CURRENCY_PREFERENCE_KEY,
  fetchCurrencyPreference,
  isDisplayCurrency
} from '@/lib/fx';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const auth = await getApiAuth();
    if (!auth) {
      return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
    }
    const currency = await fetchCurrencyPreference(auth.supabase, auth.userId);
    return NextResponse.json({ currency }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Could not load currency preference.' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const guard = await getWritableApiAuth();
    if (!guard.ok) return guard.response;
    const auth = guard.auth;

    const body = await request.json().catch(() => null);
    const rawCurrency =
      body && typeof body === 'object' && !Array.isArray(body)
        ? (body as Record<string, unknown>).currency
        : null;
    if (!isDisplayCurrency(rawCurrency)) {
      return NextResponse.json({ error: 'Unknown currency.' }, { status: 400 });
    }

    const { error } = await auth.supabase
      .from('user_preferences')
      .upsert({
        user_id: auth.userId,
        key: CURRENCY_PREFERENCE_KEY,
        value: rawCurrency,
        updated_at: new Date().toISOString()
      });

    if (error) {
      return NextResponse.json({ error: 'Could not save currency preference.' }, { status: 500 });
    }

    return NextResponse.json({ ok: true, currency: rawCurrency });
  } catch {
    return NextResponse.json({ error: 'Could not save currency preference.' }, { status: 500 });
  }
}
