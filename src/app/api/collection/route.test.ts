// GET/PUT/DELETE /api/collection with auth guards and Supabase mocked.
import { NextRequest, NextResponse } from 'next/server';
import { beforeEach, describe, expect, test, vi } from 'vitest';

const getApiAuth = vi.fn();
const getWritableApiAuth = vi.fn();
const consumeAuthRateLimit = vi.fn();

const productEqs: Array<[string, unknown]> = [];
const productResult = vi.fn();
const upsertPayload = vi.fn();
const upsertOptions = vi.fn();
const upsertResult = vi.fn();
const deleteEqs: Array<[string, unknown]> = [];
const deleteResult = vi.fn();
const listResult = vi.fn();

vi.mock('@/lib/auth', () => ({
  getApiAuth: () => getApiAuth(),
  consumeAuthRateLimit: (...args: unknown[]) => consumeAuthRateLimit(...args)
}));
vi.mock('@/lib/demoGuard', () => ({ getWritableApiAuth: () => getWritableApiAuth() }));

const PRODUCT_ID = '3f2b8a60-1c1e-4b5e-9d3e-0a1b2c3d4e5f';
const ROW = {
  product_id: PRODUCT_ID,
  status: 'owned',
  quantity: 2,
  note: '2026 Case J',
  updated_at: '2026-12-06T10:00:00.000Z'
};

function makeSupabase() {
  return {
    from: (table: string) => {
      if (table === 'products') {
        const chain = {
          select: () => chain,
          eq: (col: string, val: unknown) => {
            productEqs.push([col, val]);
            return chain;
          },
          maybeSingle: productResult
        };
        return chain;
      }
      if (table === 'collection_marks') {
        return {
          upsert: (payload: Record<string, unknown>, options: Record<string, unknown>) => {
            upsertPayload(payload);
            upsertOptions(options);
            return { select: () => ({ single: upsertResult }) };
          },
          delete: () => {
            const chain = {
              eq: (col: string, val: unknown) => {
                deleteEqs.push([col, val]);
                if (deleteEqs.length >= 2) return deleteResult();
                return chain;
              }
            };
            return chain;
          },
          select: () => ({
            eq: () => ({ order: listResult })
          })
        };
      }
      throw new Error(`Unexpected table ${table}`);
    }
  };
}

const { GET, PUT, DELETE } = await import('./route.ts');

const put = (body: unknown) =>
  new NextRequest('https://pt.example/api/collection', {
    method: 'PUT',
    headers: { origin: 'https://pt.example', 'content-type': 'application/json' },
    body: JSON.stringify(body)
  });

const del = (query: string) =>
  new NextRequest(`https://pt.example/api/collection${query}`, {
    method: 'DELETE',
    headers: { origin: 'https://pt.example' }
  });

describe('/api/collection', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    productEqs.length = 0;
    productResult.mockReset().mockResolvedValue({ data: { id: PRODUCT_ID }, error: null });
    upsertPayload.mockReset();
    upsertOptions.mockReset();
    upsertResult.mockReset().mockResolvedValue({ data: ROW, error: null });
    deleteEqs.length = 0;
    deleteResult.mockReset().mockResolvedValue({ error: null });
    listResult.mockReset().mockResolvedValue({ data: [ROW], error: null });
    consumeAuthRateLimit.mockReset().mockResolvedValue(true);
    getApiAuth.mockReset().mockResolvedValue({ userId: 'user-1', supabase: makeSupabase() });
    getWritableApiAuth.mockReset().mockResolvedValue({
      ok: true,
      auth: { userId: 'user-1', supabase: makeSupabase() }
    });
  });

  test('GET lists the signed-in owner’s collection marks', async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    const body = (await res.json()) as { marks: Array<{ productId: string; status: string; quantity: number }> };
    expect(body.marks).toEqual([
      expect.objectContaining({ productId: PRODUCT_ID, status: 'owned', quantity: 2, note: '2026 Case J' })
    ]);
  });

  test('GET requires sign-in', async () => {
    getApiAuth.mockResolvedValue(null);
    expect((await GET()).status).toBe(401);
  });

  test('PUT checks ownership and upserts a mark for the signed-in owner', async () => {
    const res = await PUT(
      put({ productId: PRODUCT_ID, status: 'owned', quantity: 2, note: ' 2026  Case J ' })
    );
    expect(res.status).toBe(200);
    expect(productEqs).toEqual([
      ['id', PRODUCT_ID],
      ['owner_id', 'user-1']
    ]);
    expect(upsertOptions).toHaveBeenCalledWith({ onConflict: 'owner_id,product_id' });
    expect(upsertPayload).toHaveBeenCalledWith(
      expect.objectContaining({
        owner_id: 'user-1',
        product_id: PRODUCT_ID,
        status: 'owned',
        quantity: 2,
        note: '2026 Case J'
      })
    );
    const body = (await res.json()) as { mark: { status: string; quantity: number } };
    expect(body.mark).toMatchObject({ status: 'owned', quantity: 2 });
  });

  test('PUT returns 404 when the product does not belong to the user', async () => {
    productResult.mockResolvedValue({ data: null, error: null });
    const res = await PUT(put({ productId: PRODUCT_ID, status: 'wanted' }));
    expect(res.status).toBe(404);
    expect(upsertPayload).not.toHaveBeenCalled();
  });

  test('PUT rejects invalid input without touching the database', async () => {
    const res = await PUT(put({ productId: 'not-a-uuid', status: 'owned' }));
    expect(res.status).toBe(400);
    expect(productEqs).toEqual([]);
    expect(upsertPayload).not.toHaveBeenCalled();
  });

  test('PUT refuses the demo account', async () => {
    getWritableApiAuth.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: 'The sample list is read-only.' }, { status: 403 })
    });
    const res = await PUT(put({ productId: PRODUCT_ID, status: 'owned' }));
    expect(res.status).toBe(403);
    expect(upsertPayload).not.toHaveBeenCalled();
  });

  test('PUT is rate limited', async () => {
    consumeAuthRateLimit.mockResolvedValue(false);
    expect((await PUT(put({ productId: PRODUCT_ID, status: 'owned' }))).status).toBe(429);
  });

  test('PUT returns generic 500 when upsert fails', async () => {
    upsertResult.mockResolvedValue({ data: null, error: { message: 'boom' } });
    const res = await PUT(put({ productId: PRODUCT_ID, status: 'owned' }));
    expect(res.status).toBe(500);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe('Something went wrong. Try again.');
  });

  test('DELETE removes only the caller’s own mark', async () => {
    const res = await DELETE(del(`?productId=${PRODUCT_ID}`));
    expect(res.status).toBe(200);
    expect(deleteEqs).toEqual([
      ['owner_id', 'user-1'],
      ['product_id', PRODUCT_ID]
    ]);
  });

  test('DELETE rejects a missing or invalid productId', async () => {
    expect((await DELETE(del(''))).status).toBe(400);
    expect((await DELETE(del('?productId=nope'))).status).toBe(400);
    expect(deleteEqs).toEqual([]);
  });
});
