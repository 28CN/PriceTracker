import { NextResponse } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FUEL_PREFERENCE_KEY } from '@/lib/fuelPreference';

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
  return new Request('http://localhost/api/preferences/fuel', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
}

describe('/api/preferences/fuel', () => {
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

  it('GET returns saved suburb and fuelType for signed-in user', async () => {
    const db = createFakeSupabase({ storedValue: { suburb: 'Como', fuelType: 6 } });
    getApiAuth.mockResolvedValue({ supabase: db.supabase, userId: 'u1', isAdmin: false });
    const { GET } = await import('./route');

    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ preference: { suburb: 'Como', fuelType: 6 } });
    expect(db.selectEqs).toEqual([
      ['user_id', 'u1'],
      ['key', FUEL_PREFERENCE_KEY]
    ]);
  });

  it('PUT blocks demo or unauthorised writes via getWritableApiAuth', async () => {
    getWritableApiAuth.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: 'Demo account is read-only.' }, { status: 403 })
    });
    const { PUT } = await import('./route');

    const res = await PUT(putRequest({ suburb: 'Como', fuelType: 1 }));
    expect(res.status).toBe(403);
  });

  it('PUT rejects invalid fuel types or malformed suburbs', async () => {
    const db = createFakeSupabase();
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: db.supabase, userId: 'u1', isAdmin: false }
    });
    const { PUT } = await import('./route');

    const badFuel = await PUT(putRequest({ suburb: 'Como', fuelType: 99 }));
    expect(badFuel.status).toBe(400);

    const badSuburb = await PUT(putRequest({ suburb: '<script>', fuelType: 1 }));
    expect(badSuburb.status).toBe(400);
    expect(db.upserts).toHaveLength(0);
  });

  it('PUT saves key "fuel" into user_preferences', async () => {
    const db = createFakeSupabase();
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: db.supabase, userId: 'u1', isAdmin: false }
    });
    const { PUT } = await import('./route');

    const res = await PUT(putRequest({ suburb: 'Subiaco', fuelType: 4 }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, preference: { suburb: 'Subiaco', fuelType: 4 } });
    expect(db.upserts).toHaveLength(1);
    expect(db.upserts[0].table).toBe('user_preferences');
    expect(db.upserts[0].payload).toMatchObject({
      user_id: 'u1',
      key: FUEL_PREFERENCE_KEY,
      value: { suburb: 'Subiaco', fuelType: 4 }
    });
  });

  it('PUT does not leak database error details on 500', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const db = createFakeSupabase({ upsertError: { message: 'internal postgres error detail' } });
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: db.supabase, userId: 'u1', isAdmin: false }
    });
    const { PUT } = await import('./route');

    const res = await PUT(putRequest({ suburb: 'Subiaco', fuelType: 4 }));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Something went wrong. Try again.' });
  });
});
