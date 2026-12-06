// GET/PUT/DELETE /api/trip-run with auth guards and Supabase clients mocked.
import { NextRequest, NextResponse } from 'next/server';
import { beforeEach, describe, expect, test, vi } from 'vitest';

import type { ProductView } from '@/lib/types';

const ID_1 = '11111111-1111-4111-8111-111111111111';
const ID_2 = '22222222-2222-4222-8222-222222222222';
const TRIP_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

const getApiAuth = vi.fn();
const getWritableApiAuth = vi.fn();
const consumeAuthRateLimit = vi.fn();
const fetchProducts = vi.fn();
const loadActiveTripRuns = vi.fn();

const adminFindMaybeSingle = vi.fn();
const adminInsertRunSingle = vi.fn();
const adminUpdateRun = vi.fn();
const adminDeleteItems = vi.fn();
const adminInsertItems = vi.fn();
const adminMarkDone = vi.fn();

vi.mock('@/lib/auth', () => ({
  getApiAuth: () => getApiAuth(),
  consumeAuthRateLimit: (...args: unknown[]) => consumeAuthRateLimit(...args)
}));

vi.mock('@/lib/demoGuard', () => ({
  getWritableApiAuth: () => getWritableApiAuth()
}));

vi.mock('@/lib/queries', () => ({
  fetchProducts: (...args: unknown[]) => fetchProducts(...args)
}));

vi.mock('@/lib/tripRunData', () => ({
  TRIP_RUN_COLUMNS: 'id, shop_group, status, created_at, updated_at',
  loadActiveTripRuns: (...args: unknown[]) => loadActiveTripRuns(...args)
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminSupabaseClient: () => ({
    from: (table: string) => {
      if (table === 'trip_runs') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: () => adminFindMaybeSingle()
                })
              })
            })
          }),
          insert: (payload: Record<string, unknown>) => ({
            select: () => ({
              single: () => adminInsertRunSingle(payload)
            })
          }),
          update: (payload: Record<string, unknown>) => ({
            eq: (col1: string, val1: unknown) => ({
              eq: (col2: string, val2: unknown) => {
                if ('status' in payload) {
                  return {
                    eq: (col3: string, val3: unknown) =>
                      adminMarkDone(payload, [col1, val1, col2, val2, col3, val3])
                  };
                }
                return adminUpdateRun(payload, [col1, val1, col2, val2]);
              }
            })
          })
        };
      }
      if (table === 'trip_run_items') {
        return {
          delete: () => ({
            eq: (col: string, val: unknown) => adminDeleteItems(col, val)
          }),
          insert: (rows: unknown) => adminInsertItems(rows)
        };
      }
      throw new Error(`Unexpected admin table: ${table}`);
    }
  })
}));

const { GET, PUT, DELETE } = await import('./route.ts');

const sampleProducts: ProductView[] = [
  {
    id: ID_1,
    name: 'Dishwasher Tablets',
    categoryId: null,
    categoryName: 'Groceries',
    targetPrice: 12,
    imageUrl: null,
    lowestPrice: 10,
    lowestRetailer: 'Coles',
    links: [
      {
        id: 'l1',
        retailer: 'Coles',
        url: 'https://www.coles.com.au/p/1',
        isActive: true,
        latestPrice: 10,
        latestAt: '2026-12-06T00:00:00Z',
        priceStale: false,
        stockStatus: 'in_stock',
        imageUrl: null,
        imageCandidates: [],
        createdAt: '2026-12-01T00:00:00Z',
        packSize: null
      }
    ]
  }
];

describe('/api/trip-run', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    getApiAuth.mockReset().mockResolvedValue({ userId: 'user-1', isAdmin: false, supabase: {} });
    getWritableApiAuth.mockReset().mockResolvedValue({
      ok: true,
      auth: { userId: 'user-1', isAdmin: false, supabase: {} }
    });
    consumeAuthRateLimit.mockReset().mockResolvedValue(true);
    fetchProducts.mockReset().mockResolvedValue(sampleProducts);
    loadActiveTripRuns.mockReset().mockResolvedValue([]);
    adminFindMaybeSingle.mockReset().mockResolvedValue({ data: null, error: null });
    adminInsertRunSingle.mockReset().mockResolvedValue({
      data: { id: TRIP_1, created_at: '2026-12-06T00:00:00Z' },
      error: null
    });
    adminUpdateRun.mockReset().mockResolvedValue({ error: null });
    adminDeleteItems.mockReset().mockResolvedValue({ error: null });
    adminInsertItems.mockReset().mockResolvedValue({ error: null });
    adminMarkDone.mockReset().mockResolvedValue({ error: null });
  });

  test('GET returns 401 when signed out', async () => {
    getApiAuth.mockResolvedValue(null);
    const res = await GET(new NextRequest('https://pt.example/api/trip-run'));
    expect(res.status).toBe(401);
  });

  test('GET filters active runs by valid group param', async () => {
    loadActiveTripRuns.mockResolvedValue([
      { id: TRIP_1, shopGroup: 'supermarkets', status: 'active', createdAt: '', updatedAt: '', items: [] },
      { id: 't2', shopGroup: 'variety', status: 'active', createdAt: '', updatedAt: '', items: [] }
    ]);
    const res = await GET(new NextRequest('https://pt.example/api/trip-run?group=supermarkets'));
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    const body = (await res.json()) as { runs: Array<{ shopGroup: string }> };
    expect(body.runs.map((r) => r.shopGroup)).toEqual(['supermarkets']);
  });

  test('PUT blocks demo / signed-out / cross-site requests via getWritableApiAuth', async () => {
    getWritableApiAuth.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: 'Demo mode is read-only.' }, { status: 403 })
    });
    const req = new NextRequest('https://pt.example/api/trip-run', {
      method: 'PUT',
      body: JSON.stringify({ shopGroup: 'supermarkets', productIds: [ID_1] })
    });
    const res = await PUT(req);
    expect(res.status).toBe(403);
    expect(adminInsertRunSingle).not.toHaveBeenCalled();
  });

  test('PUT creates an active trip run with server-verified items and shop keys', async () => {
    const req = new NextRequest('https://pt.example/api/trip-run', {
      method: 'PUT',
      body: JSON.stringify({ shopGroup: 'supermarkets', productIds: [ID_1, ID_2] })
    });
    const res = await PUT(req);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('private, no-store');

    expect(adminInsertRunSingle).toHaveBeenCalledWith(
      expect.objectContaining({
        owner_id: 'user-1',
        shop_group: 'supermarkets',
        status: 'active'
      })
    );
    // ID_2 is not owned/tracked by user-1 in supermarkets, so only ID_1 is written.
    expect(adminInsertItems).toHaveBeenCalledWith([
      { trip_id: TRIP_1, product_id: ID_1, shop_key: 'coles' }
    ]);
  });

  test('PUT rejects products not owned or not in the requested shop group', async () => {
    const req = new NextRequest('https://pt.example/api/trip-run', {
      method: 'PUT',
      body: JSON.stringify({ shopGroup: 'variety', productIds: [ID_1] })
    });
    const res = await PUT(req);
    expect(res.status).toBe(400);
    expect(adminInsertRunSingle).not.toHaveBeenCalled();
  });

  test('DELETE marks the active trip run done', async () => {
    const req = new NextRequest('https://pt.example/api/trip-run?group=supermarkets', {
      method: 'DELETE'
    });
    const res = await DELETE(req);
    expect(res.status).toBe(200);
    expect(adminMarkDone).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'done' }),
      ['owner_id', 'user-1', 'shop_group', 'supermarkets', 'status', 'active']
    );
  });

  test('DELETE rejects invalid shop group', async () => {
    const req = new NextRequest('https://pt.example/api/trip-run?group=invalid', {
      method: 'DELETE'
    });
    const res = await DELETE(req);
    expect(res.status).toBe(400);
    expect(adminMarkDone).not.toHaveBeenCalled();
  });
});
