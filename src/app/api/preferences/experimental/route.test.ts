import { NextResponse } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  DEFAULT_EXPERIMENTAL_FEATURES,
  EXPERIMENTAL_PREFERENCE_KEY
} from '@/lib/experimental';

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
  return new Request('http://localhost/api/preferences/experimental', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
}

describe('/api/preferences/experimental', () => {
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

  it('GET returns defaults including all 4 keys when nothing is saved yet', async () => {
    const db = createFakeSupabase();
    getApiAuth.mockResolvedValue({ supabase: db.supabase, userId: 'u1', isAdmin: false });
    const { GET } = await import('./route');

    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ experimental: DEFAULT_EXPERIMENTAL_FEATURES });
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(db.selectEqs).toEqual([
      ['user_id', 'u1'],
      ['key', EXPERIMENTAL_PREFERENCE_KEY]
    ]);
  });

  it('GET returns saved flags merged with defaults', async () => {
    const db = createFakeSupabase({ storedValue: { diecastBoard: true, perthFuel: true } });
    getApiAuth.mockResolvedValue({ supabase: db.supabase, userId: 'u1', isAdmin: false });
    const { GET } = await import('./route');

    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      experimental: {
        ...DEFAULT_EXPERIMENTAL_FEATURES,
        diecastBoard: true,
        perthFuel: true
      }
    });
  });

  it('PUT blocks demo or signed-out callers', async () => {
    getWritableApiAuth.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: 'Read-only account.' }, { status: 403 })
    });
    const { PUT } = await import('./route');

    const res = await PUT(putRequest({ diecastBoard: true }));
    expect(res.status).toBe(403);
  });

  it('PUT rejects invalid payloads with 400', async () => {
    const db = createFakeSupabase();
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: db.supabase, userId: 'u1', isAdmin: false }
    });
    const { PUT } = await import('./route');

    const res = await PUT(putRequest({ diecastBoard: 'yes' }));
    expect(res.status).toBe(400);
    expect(db.upserts).toHaveLength(0);
  });

  it('PUT merges partial updates and preserves sibling flags', async () => {
    const db = createFakeSupabase({ storedValue: { diecastBoard: true } });
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: db.supabase, userId: 'user-7', isAdmin: false }
    });
    const { PUT } = await import('./route');

    const res = await PUT(putRequest({ collection: true }));
    const expected = {
      diecastBoard: true,
      collection: true,
      atAShop: false,
      perthFuel: false,
      scanLookup: false,
      savedCompare: false,
      dealsWorthALook: false
    };
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, experimental: expected });
    expect(db.upserts).toHaveLength(1);
    expect(db.upserts[0].table).toBe('user_preferences');
    expect(db.upserts[0].payload).toMatchObject({
      user_id: 'user-7',
      key: EXPERIMENTAL_PREFERENCE_KEY,
      value: expected
    });
    expect(typeof db.upserts[0].payload.updated_at).toBe('string');
  });

  it('PUT returns 500 when upsert fails', async () => {
    const db = createFakeSupabase({ upsertError: { message: 'boom' } });
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: db.supabase, userId: 'u1', isAdmin: false }
    });
    const { PUT } = await import('./route');

    const res = await PUT(putRequest({ diecastBoard: true }));
    expect(res.status).toBe(500);
  });
});
