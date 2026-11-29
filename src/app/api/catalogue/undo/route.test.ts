import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const getWritableApiAuth = vi.fn();

vi.mock('@/lib/demoGuard', () => ({
  getWritableApiAuth: () => getWritableApiAuth()
}));

type FakeProduct = {
  id: string;
  owner_id: string;
  created_at: string;
};

type FakeLink = {
  id: string;
  product_id: string;
};

type FakePriceHistory = {
  id: string;
  link_id: string;
};

function createFakeSupabase({
  products = [],
  trackedLinks = [],
  priceHistory = []
}: {
  products?: FakeProduct[];
  trackedLinks?: FakeLink[];
  priceHistory?: FakePriceHistory[];
} = {}) {
  let productRows = [...products];
  const deletedProductIds: string[] = [];

  const from = (table: string) => {
    let action: 'select' | 'delete' = 'select';
    let isCountQuery = false;
    const inFilters: Array<{ field: string; values: string[] }> = [];
    const eqFilters: Array<{ field: string; value: unknown }> = [];

    const builder: Record<string, unknown> = {};

    builder.select = (_cols?: string, options?: { count?: string; head?: boolean }) => {
      action = 'select';
      if (options?.count === 'exact') {
        isCountQuery = true;
      }
      return builder;
    };

    builder.delete = () => {
      action = 'delete';
      return builder;
    };

    builder.in = (field: string, values: string[]) => {
      inFilters.push({ field, values });
      return builder;
    };

    builder.eq = (field: string, value: unknown) => {
      eqFilters.push({ field, value });
      return builder;
    };

    builder.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => {
      if (table === 'products') {
        if (action === 'delete') {
          const idFilter = inFilters.find((f) => f.field === 'id')?.values || [];
          const ownerFilter = eqFilters.find((f) => f.field === 'owner_id')?.value;
          const remaining: FakeProduct[] = [];
          for (const p of productRows) {
            if (idFilter.includes(p.id) && (!ownerFilter || p.owner_id === ownerFilter)) {
              deletedProductIds.push(p.id);
            } else {
              remaining.push(p);
            }
          }
          productRows = remaining;
          return Promise.resolve({ data: null, error: null }).then(resolve, reject);
        }

        let filtered = [...productRows];
        for (const f of inFilters) {
          filtered = filtered.filter((row) =>
            f.values.includes((row as Record<string, unknown>)[f.field] as string)
          );
        }
        for (const f of eqFilters) {
          filtered = filtered.filter(
            (row) => (row as Record<string, unknown>)[f.field] === f.value
          );
        }
        return Promise.resolve({ data: filtered, error: null }).then(resolve, reject);
      }

      if (table === 'tracked_links') {
        let filtered = [...trackedLinks];
        for (const f of inFilters) {
          filtered = filtered.filter((row) =>
            f.values.includes((row as Record<string, unknown>)[f.field] as string)
          );
        }
        return Promise.resolve({ data: filtered, error: null }).then(resolve, reject);
      }

      if (table === 'price_history') {
        let filtered = [...priceHistory];
        for (const f of inFilters) {
          filtered = filtered.filter((row) =>
            f.values.includes((row as Record<string, unknown>)[f.field] as string)
          );
        }
        if (isCountQuery) {
          return Promise.resolve({ count: filtered.length, data: null, error: null }).then(
            resolve,
            reject
          );
        }
        return Promise.resolve({ data: filtered, error: null }).then(resolve, reject);
      }

      return Promise.resolve({ data: [], error: null }).then(resolve, reject);
    };

    return builder;
  };

  return {
    supabase: { from },
    getDeletedProductIds: () => [...deletedProductIds],
    getProducts: () => [...productRows]
  };
}

async function post(body: unknown) {
  const { POST } = await import('./route');
  return POST(
    new Request('http://localhost/api/catalogue/undo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }) as unknown as NextRequest
  );
}

describe('POST /api/catalogue/undo', () => {
  beforeEach(() => {
    getWritableApiAuth.mockReset();
  });

  it('returns 401 when signed out', async () => {
    getWritableApiAuth.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
    });
    const res = await post({ productIds: ['prod-1'] });
    expect(res.status).toBe(401);
  });

  it('returns 403 for read-only demo account', async () => {
    getWritableApiAuth.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: 'Read-only demo account.' }, { status: 403 })
    });
    const res = await post({ productIds: ['prod-1'] });
    expect(res.status).toBe(403);
  });

  it('rejects missing or empty productIds', async () => {
    const db = createFakeSupabase();
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: db.supabase, userId: 'u1', isAdmin: false }
    });

    const resEmpty = await post({ productIds: [] });
    expect(resEmpty.status).toBe(400);

    const resNone = await post({});
    expect(resNone.status).toBe(400);
  });

  it('rejects requests with more than 60 productIds', async () => {
    const db = createFakeSupabase();
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: db.supabase, userId: 'u1', isAdmin: false }
    });

    const ids = Array.from({ length: 61 }, (_, i) => `prod-${i}`);
    const res = await post({ productIds: ids });
    expect(res.status).toBe(400);
  });

  it("keeps other user's product", async () => {
    const now = new Date().toISOString();
    const db = createFakeSupabase({
      products: [{ id: 'prod-other', owner_id: 'u-other', created_at: now }],
      trackedLinks: [{ id: 'link-other', product_id: 'prod-other' }],
      priceHistory: []
    });
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: db.supabase, userId: 'u1', isAdmin: false }
    });

    const res = await post({ productIds: ['prod-other'] });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.removed).toEqual([]);
    expect(body.kept).toEqual(['prod-other']);
    expect(db.getDeletedProductIds()).toEqual([]);
  });

  it('keeps old product created more than 15 minutes ago', async () => {
    const twentyMinsAgo = new Date(Date.now() - 20 * 60 * 1000).toISOString();
    const db = createFakeSupabase({
      products: [{ id: 'prod-old', owner_id: 'u1', created_at: twentyMinsAgo }],
      trackedLinks: [{ id: 'link-old', product_id: 'prod-old' }],
      priceHistory: []
    });
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: db.supabase, userId: 'u1', isAdmin: false }
    });

    const res = await post({ productIds: ['prod-old'] });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.removed).toEqual([]);
    expect(body.kept).toEqual(['prod-old']);
    expect(db.getDeletedProductIds()).toEqual([]);
  });

  it('keeps product with price history', async () => {
    const twoMinsAgo = new Date(Date.now() - 2 * 60 * 1000).toISOString();
    const db = createFakeSupabase({
      products: [{ id: 'prod-history', owner_id: 'u1', created_at: twoMinsAgo }],
      trackedLinks: [{ id: 'link-history', product_id: 'prod-history' }],
      priceHistory: [{ id: 'ph-1', link_id: 'link-history' }]
    });
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: db.supabase, userId: 'u1', isAdmin: false }
    });

    const res = await post({ productIds: ['prod-history'] });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.removed).toEqual([]);
    expect(body.kept).toEqual(['prod-history']);
    expect(db.getDeletedProductIds()).toEqual([]);
  });

  it('removes fresh empty product', async () => {
    const twoMinsAgo = new Date(Date.now() - 2 * 60 * 1000).toISOString();
    const db = createFakeSupabase({
      products: [{ id: 'prod-fresh', owner_id: 'u1', created_at: twoMinsAgo }],
      trackedLinks: [{ id: 'link-fresh', product_id: 'prod-fresh' }],
      priceHistory: []
    });
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: db.supabase, userId: 'u1', isAdmin: false }
    });

    const res = await post({ productIds: ['prod-fresh'] });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.removed).toEqual(['prod-fresh']);
    expect(body.kept).toEqual([]);
    expect(db.getDeletedProductIds()).toEqual(['prod-fresh']);
  });

  it('removes fresh empty product that has no tracked links', async () => {
    const twoMinsAgo = new Date(Date.now() - 2 * 60 * 1000).toISOString();
    const db = createFakeSupabase({
      products: [{ id: 'prod-nolinks', owner_id: 'u1', created_at: twoMinsAgo }],
      trackedLinks: [],
      priceHistory: []
    });
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: db.supabase, userId: 'u1', isAdmin: false }
    });

    const res = await post({ productIds: ['prod-nolinks'] });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.removed).toEqual(['prod-nolinks']);
    expect(body.kept).toEqual([]);
    expect(db.getDeletedProductIds()).toEqual(['prod-nolinks']);
  });

  it('handles mixed list: removes fresh empty products and keeps those with history or old', async () => {
    const twoMinsAgo = new Date(Date.now() - 2 * 60 * 1000).toISOString();
    const twentyMinsAgo = new Date(Date.now() - 20 * 60 * 1000).toISOString();
    const db = createFakeSupabase({
      products: [
        { id: 'prod-fresh-1', owner_id: 'u1', created_at: twoMinsAgo },
        { id: 'prod-fresh-2', owner_id: 'u1', created_at: twoMinsAgo },
        { id: 'prod-with-history', owner_id: 'u1', created_at: twoMinsAgo },
        { id: 'prod-old', owner_id: 'u1', created_at: twentyMinsAgo },
        { id: 'prod-other', owner_id: 'u-other', created_at: twoMinsAgo }
      ],
      trackedLinks: [
        { id: 'link-f1', product_id: 'prod-fresh-1' },
        { id: 'link-f2', product_id: 'prod-fresh-2' },
        { id: 'link-h', product_id: 'prod-with-history' }
      ],
      priceHistory: [{ id: 'ph-1', link_id: 'link-h' }]
    });
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: db.supabase, userId: 'u1', isAdmin: false }
    });

    const res = await post({
      productIds: ['prod-fresh-1', 'prod-with-history', 'prod-fresh-2', 'prod-old', 'prod-other']
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.removed).toEqual(['prod-fresh-1', 'prod-fresh-2']);
    expect(body.kept).toEqual(['prod-with-history', 'prod-old', 'prod-other']);
    expect(db.getDeletedProductIds().sort()).toEqual(['prod-fresh-1', 'prod-fresh-2']);
  });
});
