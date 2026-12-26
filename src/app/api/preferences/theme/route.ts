import { NextResponse } from 'next/server';

import { getApiAuth } from '@/lib/auth';
import { getWritableApiAuth } from '@/lib/demoGuard';
import { THEMES, parseTheme } from '@/lib/theme';
import {
  THEME_OWNER_COOKIE,
  THEME_OWNER_COOKIE_MAX_AGE,
  THEME_PREFERENCE_KEY,
  fetchThemePreference,
  themeOwnerMarker
} from '@/lib/themePreference';

export const dynamic = 'force-dynamic';

const VALID_THEME_IDS = new Set<string>(THEMES.map((option) => option.id));

export async function GET() {
  try {
    const auth = await getApiAuth();
    if (!auth) {
      return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
    }
    const theme = await fetchThemePreference(auth.supabase, auth.userId);
    return NextResponse.json({ theme });
  } catch (error) {
    console.error('[preferences/theme] GET failed:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const guard = await getWritableApiAuth();
    if (!guard.ok) return guard.response;
    const auth = guard.auth;

    const body = await request.json().catch(() => null);
    const rawTheme =
      body && typeof body === 'object' && !Array.isArray(body)
        ? (body as Record<string, unknown>).theme
        : null;
    if (typeof rawTheme !== 'string' || !VALID_THEME_IDS.has(rawTheme)) {
      return NextResponse.json({ error: 'Unknown theme.' }, { status: 400 });
    }
    const theme = parseTheme(rawTheme);

    const { error } = await auth.supabase
      .from('user_preferences')
      .upsert({
        user_id: auth.userId,
        key: THEME_PREFERENCE_KEY,
        value: theme,
        updated_at: new Date().toISOString()
      });

    if (error) {
      console.error('[preferences/theme] PUT failed:', error.message);
      return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
    }

    const response = NextResponse.json({ ok: true });
    response.cookies.set(THEME_OWNER_COOKIE, themeOwnerMarker(auth.userId), {
      httpOnly: false,
      sameSite: 'lax',
      path: '/',
      maxAge: THEME_OWNER_COOKIE_MAX_AGE,
      secure: process.env.NODE_ENV === 'production'
    });
    return response;
  } catch (error) {
    console.error('[preferences/theme] PUT failed:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
  }
}
