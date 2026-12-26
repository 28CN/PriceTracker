import { NextResponse } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { THEME_OWNER_COOKIE, THEME_PREFERENCE_KEY, themeOwnerMarker } from '@/lib/themePreference';

const getApiAuth = vi.fn();
const getWritableApiAuth = vi.fn();

vi.mock('@/lib/auth', () => ({
  getApiAuth: () => getApiAuth()
}));

vi.mock('@/lib/demoGuard', () => ({
  getWritableApiAuth: () => getWritableApiAuth()
}));

function createFakeSupabase({
  storedValue = undefined as unknown,
  selectError = null as { message: string } | null,
  upsertError = null as { message: string } | null
} = {}) {
  const upserts: Array<{ table: string; payload: Record<string, unknown> }> = [];
  const selectEqs: Array<[string, unknown]> = [];

  const from = (table: string) => ({
    select: () => {
      const chain = {
        eq(col: string, val: unknown) {
          selectEqs.push([col, val]);
          return chain;
        },
        maybeSingle: async () => {
          if (selectError) return { data: null, error: selectError };
          if (storedValue === undefined) return { data: null, error: null };
          return { data: { value: storedValue }, error: null };
        }
      };
      return chain;
    },
    upsert: async (payload: Record<string, unknown>) => {
      upserts.push({ table, payload });
      return { error: upsertError };
    }
  });

  return { supabase: { from }, upserts, selectEqs };
}

function putRequest(body: unknown) {
  return new Request('http://localhost/api/preferences/theme', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
}

describe('/api/preferences/theme', () => {
  beforeEach(() => {
    getApiAuth.mockReset();
    getWritableApiAuth.mockReset();
  });

  it('GET returns 401 when signed out', async () => {
    getApiAuth.mockResolvedValue(null);
    const { GET } = await import('./route');

    const res = await GET();
    expect(res.status).toBe(401);
  });

  it('GET returns the saved theme for the caller', async () => {
    const db = createFakeSupabase({ storedValue: 'console' });
    getApiAuth.mockResolvedValue({ supabase: db.supabase, userId: 'u1', isAdmin: false });
    const { GET } = await import('./route');

    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ theme: 'console' });
    expect(db.selectEqs).toEqual([
      ['user_id', 'u1'],
      ['key', THEME_PREFERENCE_KEY]
    ]);
  });

  it('GET returns null when nothing has been saved yet', async () => {
    const db = createFakeSupabase();
    getApiAuth.mockResolvedValue({ supabase: db.supabase, userId: 'u1', isAdmin: false });
    const { GET } = await import('./route');

    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ theme: null });
  });

  it('PUT stores key "theme" in user_preferences and sets pt_theme_owner cookie', async () => {
    const db = createFakeSupabase();
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: db.supabase, userId: 'user-42', isAdmin: false }
    });
    const { PUT } = await import('./route');

    const res = await PUT(putRequest({ theme: 'paper' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });

    expect(db.upserts).toHaveLength(1);
    expect(db.upserts[0].table).toBe('user_preferences');
    expect(db.upserts[0].payload).toMatchObject({
      user_id: 'user-42',
      key: 'theme',
      value: 'paper'
    });
    expect(typeof db.upserts[0].payload.updated_at).toBe('string');

    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain(`${THEME_OWNER_COOKIE}=${themeOwnerMarker('user-42')}`);
    expect(setCookie).toContain('Path=/');
    expect(setCookie).toContain('Max-Age=31536000');
    expect(setCookie.toLowerCase()).toContain('samesite=lax');
    expect(setCookie.toLowerCase()).not.toContain('httponly');
  });

  it('PUT rejects unknown theme ids with 400 and does not write', async () => {
    const db = createFakeSupabase();
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: db.supabase, userId: 'user-42', isAdmin: false }
    });
    const { PUT } = await import('./route');

    for (const badBody of [
      { theme: 'neon' },
      { theme: 'explore' },
      { theme: 'reef' },
      { theme: 'dusk' },
      { theme: '' },
      { theme: '__proto__' },
      { theme: 123 },
      {},
      null
    ]) {
      const res = await PUT(putRequest(badBody));
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: 'Unknown theme.' });
    }
    expect(db.upserts).toHaveLength(0);
  });

  it('PUT refuses demo accounts via getWritableApiAuth', async () => {
    getWritableApiAuth.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: 'Read-only demo account.' }, { status: 403 })
    });
    const { PUT } = await import('./route');

    const res = await PUT(putRequest({ theme: 'bento' }));
    expect(res.status).toBe(403);
  });

  it('PUT does not leak database error details on 500', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const db = createFakeSupabase({ upsertError: { message: 'relation user_preferences violates constraint xyz' } });
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: db.supabase, userId: 'user-42', isAdmin: false }
    });
    const { PUT } = await import('./route');

    const res = await PUT(putRequest({ theme: 'paper' }));
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body).toEqual({ error: 'Something went wrong. Try again.' });
  });
});
