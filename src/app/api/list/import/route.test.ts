// POST /api/list/import with auth guard, rate limit, and Supabase mocked.
import { NextRequest, NextResponse } from 'next/server';
import { beforeEach, describe, expect, test, vi } from 'vitest';

const getWritableApiAuth = vi.fn();
const consumeAuthRateLimit = vi.fn();

const existingProductsRes = vi.fn();
const existingCategoriesRes = vi.fn();
const duplicateLinksRes = vi.fn();
const insertedProducts: Array<Record<string, unknown>> = [];
const insertedLinks: Array<Array<Record<string, unknown>>> = [];
let nextProductId = 1;

vi.mock('@/lib/auth', () => ({
  consumeAuthRateLimit: (...args: unknown[]) => consumeAuthRateLimit(...args)
}));

vi.mock('@/lib/demoGuard', () => ({
  getWritableApiAuth: () => getWritableApiAuth()
}));

function makeUserSupabase() {
  return {
    from: (table: string) => {
      if (table === 'products') {
        return {
          select: () => ({
            eq: () => existingProductsRes()
          }),
          insert: (payload: Record<string, unknown>) => {
            insertedProducts.push(payload);
            const id = `prod-new-${nextProductId++}`;
            return {
              select: () => ({
                single: async () => ({ data: { id }, error: null })
              })
            };
          }
        };
      }
      if (table === 'categories') {
        return {
          select: () => ({
            eq: () => existingCategoriesRes()
          })
        };
      }
      if (table === 'tracked_links') {
        return {
          select: () => ({
            eq: () => ({
              in: (_col: string, candidates: string[]) => ({
                limit: () => duplicateLinksRes(candidates)
              })
            })
          }),
          insert: async (rows: Array<Record<string, unknown>>) => {
            insertedLinks.push(rows);
            return { error: null };
          }
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    }
  };
}

const { POST } = await import('./route.ts');

function importJsonRequest(csv: string) {
  return new NextRequest('https://pt.example/api/list/import', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: 'https://pt.example'
    },
    body: JSON.stringify({ csv })
  });
}

describe('POST /api/list/import', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    insertedProducts.length = 0;
    insertedLinks.length = 0;
    nextProductId = 1;

    consumeAuthRateLimit.mockReset().mockResolvedValue(true);
    existingProductsRes.mockReset().mockResolvedValue({
      data: [{ name: 'Already Tracked' }],
      error: null
    });
    existingCategoriesRes.mockReset().mockResolvedValue({
      data: [{ id: 'cat-snacks', name: 'Snacks' }],
      error: null
    });
    duplicateLinksRes.mockReset().mockResolvedValue({ data: [], error: null });

    getWritableApiAuth.mockReset().mockResolvedValue({
      ok: true,
      auth: {
        userId: 'user-123',
        isAdmin: false,
        supabase: makeUserSupabase()
      }
    });
  });

  test('returns guard response for demo / signed-out / cross-site callers', async () => {
    getWritableApiAuth.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: 'Demo mode is read-only.' }, { status: 403 })
    });

    const res = await POST(importJsonRequest('Item\nMilk'));
    expect(res.status).toBe(403);
    expect(consumeAuthRateLimit).not.toHaveBeenCalled();
    expect(insertedProducts).toHaveLength(0);
  });

  test('returns 429 when rate limited and checks expected rate-limit key', async () => {
    consumeAuthRateLimit.mockResolvedValue(false);

    const res = await POST(importJsonRequest('Item\nMilk'));
    expect(res.status).toBe(429);
    expect(consumeAuthRateLimit).toHaveBeenCalledWith(
      expect.any(NextRequest),
      'write',
      'user-123:list-import',
      10,
      3600,
      true
    );
    expect(insertedProducts).toHaveLength(0);
  });

  test('groups same-name rows, matches categories case-insensitively, skips existing products, and reports bad rows', async () => {
    const csv = [
      'Item,Category,Goal,Shop,Link',
      'Tim Tams,snacks,$3.50,Coles,https://www.coles.com.au/product/tim-tam-1',
      'Tim Tams,,,Woolworths,https://www.woolworths.com.au/shop/productdetails/2',
      'Already Tracked,Snacks,2.00,Coles,https://www.coles.com.au/product/existing',
      'Unknown Cat Item,NotACategory,12.00,,',
      'Private Host,Snacks,5.00,Home,http://127.0.0.1/admin',
      'Bad Scheme,Snacks,5.00,Bad,javascript:alert(1)',
      ',Snacks,5.00,Coles,https://www.coles.com.au/product/no-name'
    ].join('\r\n');

    const res = await POST(importJsonRequest(csv));
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('private, no-store');

    const body = (await res.json()) as {
      created: number;
      skipped: number;
      failed: Array<{ row: number; reason: string }>;
    };

    expect(body).toEqual({
      created: 2,
      skipped: 1,
      failed: [
        { row: 6, reason: 'Not a valid web link.' },
        { row: 7, reason: 'Not a valid web link.' },
        { row: 8, reason: 'Missing item name.' }
      ]
    });

    expect(insertedProducts).toEqual([
      {
        name: 'Tim Tams',
        category_id: 'cat-snacks',
        target_price: 3.5,
        owner_id: 'user-123'
      },
      {
        name: 'Unknown Cat Item',
        category_id: null,
        target_price: 12,
        owner_id: 'user-123'
      }
    ]);

    expect(insertedLinks).toEqual([
      [
        {
          product_id: 'prod-new-1',
          url: 'https://www.coles.com.au/product/tim-tam-1',
          retailer: 'Coles',
          is_active: true
        },
        {
          product_id: 'prod-new-1',
          url: 'https://www.woolworths.com.au/shop/productdetails/2',
          retailer: 'Woolworths',
          is_active: true
        }
      ]
    ]);
  });

  test('reports duplicate tracked links without overwriting existing products', async () => {
    duplicateLinksRes.mockResolvedValueOnce({ data: [{ id: 'existing-link' }], error: null });

    const csv = 'Item,Link\nNew Name,https://www.coles.com.au/product/already-tracked';
    const res = await POST(importJsonRequest(csv));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      created: 0,
      skipped: 0,
      failed: [{ row: 2, reason: "You're already tracking this." }]
    });
    expect(insertedProducts).toHaveLength(0);
  });

  test('rejects CSV exceeding 100 rows or 200 KB with 400', async () => {
    const tooMany =
      'Item\n' + Array.from({ length: 101 }, (_, i) => `Item ${i + 1}`).join('\n');
    const resRows = await POST(importJsonRequest(tooMany));
    expect(resRows.status).toBe(400);

    const tooLarge = 'Item\n' + 'x'.repeat(200 * 1024 + 50);
    const resBytes = await POST(importJsonRequest(tooLarge));
    expect(resBytes.status).toBe(400);
  });

  test('accepts raw text/csv body as well as JSON', async () => {
    const req = new NextRequest('https://pt.example/api/list/import', {
      method: 'POST',
      headers: {
        'content-type': 'text/csv; charset=utf-8',
        origin: 'https://pt.example'
      },
      body: '\uFEFFItem,Goal\r\nOats,4.00\r\n'
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ created: 1, skipped: 0, failed: [] });
  });
});
