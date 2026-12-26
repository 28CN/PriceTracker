// POST/GET /api/purchases and DELETE /api/purchases/:id with auth guards and Supabase mocked.
import { NextRequest, NextResponse } from 'next/server';
import { beforeEach, describe, expect, test, vi } from 'vitest';

const getApiAuth = vi.fn();
const getWritableApiAuth = vi.fn();
const consumeAuthRateLimit = vi.fn();

const insertPayload = vi.fn();
const insertResult = vi.fn();
const ownedProductResult = vi.fn();
const deleteEqs: Array<[string, unknown]> = [];
const deleteResult = vi.fn();
const listResult = vi.fn();

vi.mock('@/lib/auth', () => ({
  getApiAuth: () => getApiAuth(),
  consumeAuthRateLimit: (...args: unknown[]) => consumeAuthRateLimit(...args)
}));
vi.mock('@/lib/demoGuard', () => ({ getWritableApiAuth: () => getWritableApiAuth() }));

const ID = '3f2b8a60-1c1e-4b5e-9d3e-0a1b2c3d4e5f';
const ROW = {
  id: ID,
  product_id: null,
  product_name: 'Milk',
  shop: 'Coles',
  price: '2.50',
  quantity: 2,
  usual_price: '3.00',
  bought_on: '2026-12-06'
};

function makeSupabase() {
  return {
    from: (table: string) => {
      if (table === 'products') {
        const chain = {
          select: () => chain,
          eq: () => chain,
          maybeSingle: ownedProductResult
        };
        return chain;
      }
      if (table !== 'purchases') throw new Error(`Unexpected table ${table}`);
      return {
        insert: (payload: Record<string, unknown>) => {
          insertPayload(payload);
          return { select: () => ({ single: insertResult }) };
        },
        delete: () => {
          const chain = {
            eq: (col: string, val: unknown) => {
              deleteEqs.push([col, val]);
              return chain;
            },
            select: deleteResult
          };
          return chain;
        },
        select: () => ({
          eq: () => ({ order: () => ({ order: () => ({ limit: listResult }) }) })
        })
      };
    }
  };
}

const { GET, POST } = await import('./route.ts');
const { DELETE } = await import('./[id]/route.ts');

const post = (body: unknown) =>
  new NextRequest('https://pt.example/api/purchases', {
    method: 'POST',
    headers: { origin: 'https://pt.example', 'content-type': 'application/json' },
    body: JSON.stringify(body)
  });

describe('/api/purchases', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    insertPayload.mockReset();
    insertResult.mockReset().mockResolvedValue({ data: ROW, error: null });
    ownedProductResult.mockReset().mockResolvedValue({ data: { id: ID }, error: null });
    deleteEqs.length = 0;
    deleteResult.mockReset().mockResolvedValue({ data: [{ id: ID }], error: null });
    listResult.mockReset().mockResolvedValue({ data: [ROW], error: null });
    consumeAuthRateLimit.mockReset().mockResolvedValue(true);
    getApiAuth.mockReset().mockResolvedValue({ userId: 'user-1', supabase: makeSupabase() });
    getWritableApiAuth.mockReset().mockResolvedValue({
      ok: true,
      auth: { userId: 'user-1', supabase: makeSupabase() }
    });
  });

  test('POST stores the signed-in owner and a cents-rounded price', async () => {
    const res = await POST(post({ productName: 'Milk', shop: 'Coles', price: 2.504, quantity: 2, usualPrice: 3 }));
    expect(res.status).toBe(201);
    expect(insertPayload).toHaveBeenCalledWith(
      expect.objectContaining({ owner_id: 'user-1', product_name: 'Milk', price: 2.5, quantity: 2, usual_price: 3 })
    );
    const body = (await res.json()) as { purchase: { price: number; usualPrice: number } };
    expect(body.purchase).toMatchObject({ price: 2.5, usualPrice: 3 });
  });

  test('POST ignores an owner_id sent by the client', async () => {
    await POST(post({ productName: 'Milk', price: 2, owner_id: 'someone-else' }));
    expect(insertPayload).toHaveBeenCalledWith(expect.objectContaining({ owner_id: 'user-1' }));
  });

  test('POST rejects a productId not owned by the caller without inserting', async () => {
    ownedProductResult.mockResolvedValueOnce({ data: null, error: null });
    const res = await POST(post({ productId: ID, productName: 'Milk', price: 2.5 }));
    expect(res.status).toBe(404);
    expect(insertPayload).not.toHaveBeenCalled();
  });

  test('POST allows a productId owned by the caller', async () => {
    ownedProductResult.mockResolvedValueOnce({ data: { id: ID }, error: null });
    const res = await POST(post({ productId: ID, productName: 'Milk', price: 2.5 }));
    expect(res.status).toBe(201);
    expect(insertPayload).toHaveBeenCalledWith(expect.objectContaining({ product_id: ID, owner_id: 'user-1' }));
  });

  test('POST rejects a bad price without touching the database', async () => {
    const res = await POST(post({ productName: 'Milk', price: -5 }));
    expect(res.status).toBe(400);
    expect(insertPayload).not.toHaveBeenCalled();
  });

  test('POST refuses the demo account', async () => {
    getWritableApiAuth.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: 'The sample list is read-only.' }, { status: 403 })
    });
    const res = await POST(post({ productName: 'Milk', price: 2 }));
    expect(res.status).toBe(403);
    expect(insertPayload).not.toHaveBeenCalled();
  });

  test('POST is rate limited', async () => {
    consumeAuthRateLimit.mockResolvedValue(false);
    expect((await POST(post({ productName: 'Milk', price: 2 }))).status).toBe(429);
  });

  test('GET lists the signed-in owner’s purchases', async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    const body = (await res.json()) as { purchases: Array<{ productName: string; price: number }> };
    expect(body.purchases).toEqual([expect.objectContaining({ productName: 'Milk', price: 2.5 })]);
  });

  test('GET needs a sign-in', async () => {
    getApiAuth.mockResolvedValue(null);
    expect((await GET()).status).toBe(401);
  });

  test('DELETE removes only the caller’s own row', async () => {
    const res = await DELETE(new Request('https://pt.example/api/purchases/x', { method: 'DELETE' }), {
      params: Promise.resolve({ id: ID })
    });
    expect(res.status).toBe(200);
    expect(deleteEqs).toEqual([
      ['id', ID],
      ['owner_id', 'user-1']
    ]);
  });

  test('DELETE gives 404 for a missing row or a bad id', async () => {
    deleteResult.mockResolvedValue({ data: [], error: null });
    const missing = await DELETE(new Request('https://pt.example/x', { method: 'DELETE' }), {
      params: Promise.resolve({ id: ID })
    });
    expect(missing.status).toBe(404);
    const bad = await DELETE(new Request('https://pt.example/x', { method: 'DELETE' }), {
      params: Promise.resolve({ id: 'nope' })
    });
    expect(bad.status).toBe(404);
  });
});
