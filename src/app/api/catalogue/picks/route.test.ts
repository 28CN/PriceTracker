import type { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const getApiAuth = vi.fn();
const consumeAuthRateLimit = vi.fn();
const aiRerank = vi.fn();

vi.mock('@/lib/auth', () => ({
  getApiAuth: () => getApiAuth(),
  consumeAuthRateLimit: (...args: unknown[]) => consumeAuthRateLimit(...args)
}));

vi.mock('@/lib/aiPicks', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/aiPicks')>();
  return {
    ...actual,
    aiRerank: (options: unknown) => aiRerank(options)
  };
});

type Result = { data: unknown; error: unknown };

function fakeDb(tables: Record<string, Result>) {
  const from = (table: string) => {
    const result = tables[table] ?? { data: [], error: null };
    const builder: Record<string, unknown> = {};
    for (const op of ['select', 'eq', 'in', 'order']) {
      builder[op] = () => builder;
    }
    builder.then = (resolve: (r: Result) => unknown, reject: (e: unknown) => unknown) =>
      Promise.resolve(result).then(resolve, reject);
    return builder;
  };
  return { from };
}

async function callGet() {
  const { GET } = await import('./route');
  const req = new Request('http://localhost/api/catalogue/picks', {
    method: 'GET'
  }) as unknown as NextRequest;
  return GET(req);
}

describe('GET /api/catalogue/picks', () => {
  beforeEach(() => {
    getApiAuth.mockReset();
    consumeAuthRateLimit.mockReset();
    aiRerank.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('returns 401 when signed out', async () => {
    getApiAuth.mockResolvedValue(null);
    const res = await callGet();
    expect(res.status).toBe(401);
  });

  it('returns rule-based picks with private 5-min cache when AI flag is off', async () => {
    vi.stubEnv('AI_PICKS_ENABLED', '');
    const db = fakeDb({
      products: {
        data: [{ id: 'p1', name: 'Makita 18V LXT Brushless Drill Driver (Skin)' }],
        error: null
      },
      tracked_links: {
        data: [
          {
            product_id: 'p1',
            url: 'https://www.bunnings.com.au/makita-18v-brushless-drill-driver-skin-ddf484z_p6240376'
          }
        ],
        error: null
      }
    });
    getApiAuth.mockResolvedValue({ supabase: db, userId: 'u1', isAdmin: false });

    const res = await callGet();
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('private, max-age=300');

    const body = await res.json();
    expect(body.source).toBe('rules');
    expect(body.picks.length).toBeGreaterThan(0);
    expect(body.picks.length).toBeLessThanOrEqual(8);
    expect(body.picks[0].reason).toBe('You track Makita');
    expect(body.picks[0]).toHaveProperty('itemId');
    expect(body.picks[0]).toHaveProperty('name');
    expect(body.picks[0]).toHaveProperty('image');
    expect(Array.isArray(body.picks[0].shops)).toBe(true);
    expect(consumeAuthRateLimit).not.toHaveBeenCalled();
    expect(aiRerank).not.toHaveBeenCalled();
  });

  it('uses AI rerank when AI_PICKS_ENABLED=1 and rate limit allows', async () => {
    vi.stubEnv('AI_PICKS_ENABLED', '1');
    const db = fakeDb({
      products: {
        data: [{ id: 'p1', name: 'Dairy Farmers Full Cream Milk 2L' }],
        error: null
      },
      tracked_links: { data: [], error: null }
    });
    getApiAuth.mockResolvedValue({ supabase: db, userId: 'u1', isAdmin: false });
    consumeAuthRateLimit.mockResolvedValue(true);
    aiRerank.mockResolvedValue([
      { itemId: 'bega-tasty-cheese-500g', reason: 'Goes with your dairy items' },
      { itemId: 'western-star-butter-250g', reason: 'Everyday fridge staple' }
    ]);

    const res = await callGet();
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('private, max-age=300');

    const body = await res.json();
    expect(body.source).toBe('ai');
    expect(body.picks.map((p: { itemId: string }) => p.itemId)).toEqual([
      'bega-tasty-cheese-500g',
      'western-star-butter-250g'
    ]);
    expect(body.picks[0].reason).toBe('Goes with your dairy items');

    expect(consumeAuthRateLimit).toHaveBeenCalledWith(
      expect.anything(),
      'write',
      'u1:picks',
      10,
      3600,
      false
    );
    expect(aiRerank).toHaveBeenCalledTimes(1);
    const rerankArg = aiRerank.mock.calls[0][0] as {
      productNames: string[];
      candidates: Array<{ itemId: string }>;
      limit: number;
    };
    expect(rerankArg.productNames).toEqual(['Dairy Farmers Full Cream Milk 2L']);
    expect(rerankArg.candidates.length).toBeLessThanOrEqual(20);
    expect(rerankArg.limit).toBe(8);
  });

  it('falls back to rules when AI rate limit is hit', async () => {
    vi.stubEnv('AI_PICKS_ENABLED', '1');
    const db = fakeDb({
      products: { data: [], error: null },
      tracked_links: { data: [], error: null }
    });
    getApiAuth.mockResolvedValue({ supabase: db, userId: 'u1', isAdmin: false });
    consumeAuthRateLimit.mockResolvedValue(false);

    const res = await callGet();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.source).toBe('rules');
    expect(body.picks).toHaveLength(8);
    expect(aiRerank).not.toHaveBeenCalled();
  });

  it('falls back to rules when aiRerank returns null or throws', async () => {
    vi.stubEnv('AI_PICKS_ENABLED', '1');
    const db = fakeDb({
      products: { data: [{ id: 'p1', name: 'Dairy Farmers Full Cream Milk 2L' }], error: null },
      tracked_links: { data: [], error: null }
    });
    getApiAuth.mockResolvedValue({ supabase: db, userId: 'u1', isAdmin: false });
    consumeAuthRateLimit.mockResolvedValue(true);
    aiRerank.mockResolvedValue(null);

    const resNull = await callGet();
    expect(resNull.status).toBe(200);
    const bodyNull = await resNull.json();
    expect(bodyNull.source).toBe('rules');
    expect(bodyNull.picks).toHaveLength(8);

    aiRerank.mockRejectedValue(new Error('network error'));
    const resErr = await callGet();
    expect(resErr.status).toBe(200);
    const bodyErr = await resErr.json();
    expect(bodyErr.source).toBe('rules');
    expect(bodyErr.picks).toHaveLength(8);
  });

  it('filters unknown itemIds returned by AI and falls back to rules if none are valid', async () => {
    vi.stubEnv('AI_PICKS_ENABLED', '1');
    const db = fakeDb({
      products: { data: [{ id: 'p1', name: 'Dairy Farmers Full Cream Milk 2L' }], error: null },
      tracked_links: { data: [], error: null }
    });
    getApiAuth.mockResolvedValue({ supabase: db, userId: 'u1', isAdmin: false });
    consumeAuthRateLimit.mockResolvedValue(true);

    // Mixed valid + unknown: keeps only the valid candidate.
    aiRerank.mockResolvedValue([
      { itemId: 'invented-product-id', reason: 'Hallucinated' },
      { itemId: 'bega-tasty-cheese-500g', reason: 'Dairy favourite' }
    ]);
    const resMixed = await callGet();
    const bodyMixed = await resMixed.json();
    expect(bodyMixed.source).toBe('ai');
    expect(bodyMixed.picks.map((p: { itemId: string }) => p.itemId)).toEqual([
      'bega-tasty-cheese-500g'
    ]);

    // Only unknown ids: falls back to rules.
    aiRerank.mockResolvedValue([{ itemId: 'invented-product-id', reason: 'Hallucinated' }]);
    const resOnlyUnknown = await callGet();
    const bodyOnlyUnknown = await resOnlyUnknown.json();
    expect(bodyOnlyUnknown.source).toBe('rules');
    expect(bodyOnlyUnknown.picks).toHaveLength(8);
  });
});
