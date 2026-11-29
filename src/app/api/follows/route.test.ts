import { NextResponse } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const getApiAuth = vi.fn();
const getWritableApiAuth = vi.fn();

vi.mock('@/lib/auth', () => ({
  getApiAuth: () => getApiAuth(),
  consumeAuthRateLimit: async () => true
}));

vi.mock('@/lib/demoGuard', () => ({
  getWritableApiAuth: () => getWritableApiAuth()
}));

function createFakeSupabase({
  follows = [],
  finds = [],
  trackedUrls = [],
  upsertError = null,
  patchRow = null
}: {
  follows?: Array<{ brand_key: string; label: string; auto_add: boolean }>;
  finds?: Array<Record<string, unknown>>;
  trackedUrls?: string[];
  upsertError?: { message: string } | null;
  patchRow?: { brand_key: string; label: string; auto_add: boolean } | null;
} = {}) {
  const upserts: Array<Record<string, unknown>> = [];
  const updates: Array<Record<string, unknown>> = [];
  const deletes: Array<{ table: string; eqs: Array<[string, unknown]> }> = [];

  const from = (table: string) => {
    const state = {
      action: 'select' as 'select' | 'upsert' | 'update' | 'delete',
      eqs: [] as Array<[string, unknown]>,
      payload: null as Record<string, unknown> | null
    };

    const builder: Record<string, unknown> = {};
    for (const op of ['select', 'in', 'gte', 'order', 'limit']) {
      builder[op] = () => builder;
    }
    builder.eq = (col: string, val: unknown) => {
      state.eqs.push([col, val]);
      return builder;
    };
    builder.upsert = (payload: Record<string, unknown>) => {
      state.action = 'upsert';
      state.payload = payload;
      upserts.push(payload);
      return builder;
    };
    builder.update = (payload: Record<string, unknown>) => {
      state.action = 'update';
      state.payload = payload;
      updates.push(payload);
      return builder;
    };
    builder.delete = () => {
      state.action = 'delete';
      deletes.push({ table, eqs: state.eqs });
      return builder;
    };
    builder.single = async () => {
      if (table === 'deal_brand_prefs' && state.action === 'upsert') {
        if (upsertError) return { data: null, error: upsertError };
        return {
          data: {
            brand_key: state.payload?.brand_key,
            label: state.payload?.label,
            auto_add: false
          },
          error: null
        };
      }
      return { data: null, error: null };
    };
    builder.maybeSingle = async () => {
      if (table === 'deal_brand_prefs' && state.action === 'update') {
        return { data: patchRow, error: null };
      }
      return { data: null, error: null };
    };
    builder.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => {
      if (table === 'deal_brand_prefs' && state.action === 'select') {
        return Promise.resolve({ data: follows, error: null }).then(resolve, reject);
      }
      if (table === 'series_finds' && state.action === 'select') {
        return Promise.resolve({ data: finds, error: null }).then(resolve, reject);
      }
      if (table === 'tracked_links' && state.action === 'select') {
        return Promise.resolve({
          data: trackedUrls.map((url) => ({ url })),
          error: null
        }).then(resolve, reject);
      }
      return Promise.resolve({ data: null, error: null }).then(resolve, reject);
    };
    return builder;
  };

  return { supabase: { from }, upserts, updates, deletes };
}

describe('/api/follows', () => {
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

  it('GET returns follows and recent finds with tracked flag', async () => {
    const db = createFakeSupabase({
      follows: [{ brand_key: 'hot wheels premium', label: 'Hot Wheels Premium', auto_add: true }],
      finds: [
        {
          id: '11111111-1111-4111-8111-111111111111',
          follow_key: 'hot wheels premium',
          retailer: 'Target',
          url: 'https://www.target.com.au/p/hw-car/100',
          name: 'Hot Wheels Premium Car Culture',
          image_url: 'https://assets.target.com.au/100.webp',
          price: '8.00',
          first_seen_at: '2026-11-28T10:00:00.000Z',
          last_seen_at: '2026-11-29T10:00:00.000Z'
        },
        {
          id: '22222222-2222-4222-8222-222222222222',
          follow_key: 'hot wheels premium',
          retailer: 'Toyworld',
          url: 'https://www.toyworld.com.au/products/hw-porsche',
          name: 'Hot Wheels Premium Porsche',
          image_url: null,
          price: 12.99,
          first_seen_at: '2026-11-29T08:00:00.000Z',
          last_seen_at: '2026-11-29T08:00:00.000Z'
        }
      ],
      trackedUrls: ['https://www.target.com.au/p/hw-car/100/?utm_source=x']
    });
    getApiAuth.mockResolvedValue({ supabase: db.supabase, userId: 'u1', isAdmin: false });

    const { GET } = await import('./route');
    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.follows).toEqual([
      { key: 'hot wheels premium', label: 'Hot Wheels Premium', autoAdd: true }
    ]);
    expect(body.finds).toHaveLength(2);
    expect(body.finds[0].tracked).toBe(true);
    expect(body.finds[0].price).toBe(8);
    expect(body.finds[1].tracked).toBe(false);
  });

  it('POST rejects demo accounts via getWritableApiAuth', async () => {
    getWritableApiAuth.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: 'Read-only demo account.' }, { status: 403 })
    });
    const { POST } = await import('./route');
    const res = await POST(
      new Request('http://localhost/api/follows', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: 'Hot Wheels Premium' })
      })
    );
    expect(res.status).toBe(403);
  });

  it('POST follows a series and returns 409 on brand limit', async () => {
    const db = createFakeSupabase();
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: db.supabase, userId: 'u1', isAdmin: false }
    });
    const { POST } = await import('./route');

    const okRes = await POST(
      new Request('http://localhost/api/follows', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: 'Hot Wheels Premium' })
      })
    );
    expect(okRes.status).toBe(200);
    const okBody = await okRes.json();
    expect(okBody.follow).toEqual({
      key: 'hot wheels premium',
      label: 'Hot Wheels Premium',
      autoAdd: false
    });
    expect(db.upserts[0]).toMatchObject({
      user_id: 'u1',
      brand_key: 'hot wheels premium',
      label: 'Hot Wheels Premium',
      state: 'follow'
    });

    const limitDb = createFakeSupabase({ upsertError: { message: 'brand limit reached' } });
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: limitDb.supabase, userId: 'u1', isAdmin: false }
    });
    const limitRes = await POST(
      new Request('http://localhost/api/follows', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: 'Car Culture' })
      })
    );
    expect(limitRes.status).toBe(409);
  });

  it('PATCH updates autoAdd and validates input', async () => {
    const db = createFakeSupabase({
      patchRow: { brand_key: 'hot wheels premium', label: 'Hot Wheels Premium', auto_add: true }
    });
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: db.supabase, userId: 'u1', isAdmin: false }
    });
    const { PATCH } = await import('./route');

    const badRes = await PATCH(
      new Request('http://localhost/api/follows', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: 'hot wheels premium', autoAdd: 'yes' })
      })
    );
    expect(badRes.status).toBe(400);

    const res = await PATCH(
      new Request('http://localhost/api/follows', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: 'hot wheels premium', autoAdd: true })
      })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.follow.autoAdd).toBe(true);
    expect(db.updates[0]).toMatchObject({ auto_add: true });
  });

  it('DELETE removes only the user follow row', async () => {
    const db = createFakeSupabase();
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: db.supabase, userId: 'u1', isAdmin: false }
    });
    const { DELETE } = await import('./route');

    const res = await DELETE(
      new Request('http://localhost/api/follows?key=hot%20wheels%20premium', {
        method: 'DELETE'
      })
    );
    expect(res.status).toBe(200);
    expect(db.deletes).toHaveLength(1);
    expect(db.deletes[0].table).toBe('deal_brand_prefs');
    expect(db.deletes[0].eqs).toContainEqual(['brand_key', 'hot wheels premium']);
  });
});
