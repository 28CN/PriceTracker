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

  it('returns up to 32 rule-based picks with non-paused links and private 5-min cache when AI flag is off', async () => {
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
            retailer: 'Bunnings',
            url: 'https://www.bunnings.com.au/makita-18v-brushless-drill-driver-skin-ddf484z_p6240376'
          }
        ],
        error: null
      }
    });
    getApiAuth.mockResolvedValue({ supabase: db, userId: 'u1', isAdmin: false });

    const res = await callGet();
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('private, no-store');

    const body = await res.json();
    expect(body.source).toBe('rules');
    expect(body.picks.length).toBeGreaterThan(12);
    expect(body.picks.length).toBeLessThanOrEqual(32);
    expect(body.picks[0].reason).toBe('You track Makita');
    expect(body.picks[0]).toHaveProperty('itemId');
    expect(body.picks[0]).toHaveProperty('name');
    expect(body.picks[0]).toHaveProperty('image');
    expect(Array.isArray(body.picks[0].shops)).toBe(true);
    expect(Array.isArray(body.picks[0].links)).toBe(true);
    // Paused shops (Woolworths, Big W) never appear in pick links or shops.
    for (const pick of body.picks as Array<{ shops: string[]; links: Array<{ retailer: string }> }>) {
      expect(pick.shops).not.toContain('Woolworths');
      expect(pick.shops).not.toContain('Big W');
      expect(pick.links.length).toBeGreaterThan(0);
    }
    expect(consumeAuthRateLimit).not.toHaveBeenCalled();
    expect(aiRerank).not.toHaveBeenCalled();
  });

  it('excludes dismissed items and does not break when pick_dismissals table is missing', async () => {
    vi.stubEnv('AI_PICKS_ENABLED', '');
    const dbDismissed = fakeDb({
      products: {
        data: [{ id: 'p1', name: 'Hot Wheels 5-Pack Cars' }],
        error: null
      },
      tracked_links: {
        data: [
          {
            product_id: 'p1',
            retailer: 'Kmart',
            url: 'https://www.kmart.com.au/product/custom-hw-5pack'
          }
        ],
        error: null
      },
      pick_dismissals: {
        data: [{ item_id: 'hot-wheels-5-pack' }],
        error: null
      }
    });
    getApiAuth.mockResolvedValue({ supabase: dbDismissed, userId: 'u1', isAdmin: false });
    const resDismissed = await callGet();
    expect(resDismissed.status).toBe(200);
    const bodyDismissed = await resDismissed.json();
    expect(bodyDismissed.picks.map((p: { itemId: string }) => p.itemId)).not.toContain(
      'hot-wheels-5-pack'
    );

    const dbMissingTable = fakeDb({
      products: {
        data: [{ id: 'p1', name: 'Hot Wheels 5-Pack Cars' }],
        error: null
      },
      tracked_links: {
        data: [
          {
            product_id: 'p1',
            retailer: 'Kmart',
            url: 'https://www.kmart.com.au/product/custom-hw-5pack'
          }
        ],
        error: null
      },
      pick_dismissals: {
        data: null,
        error: { code: '42P01', message: 'relation "public.pick_dismissals" does not exist' }
      }
    });
    getApiAuth.mockResolvedValue({ supabase: dbMissingTable, userId: 'u1', isAdmin: false });
    const resMissing = await callGet();
    expect(resMissing.status).toBe(200);
    const bodyMissing = await resMissing.json();
    expect(bodyMissing.picks[0].itemId).toBe('hot-wheels-5-pack');
    expect(bodyMissing.picks[0].relatedProductId).toBe('p1');
    expect(bodyMissing.picks[0].reason).toBe('Similar to Hot Wheels 5-Pack Cars');
  });

  it('uses AI rerank when AI_PICKS_ENABLED=1 and rate limit allows', async () => {
    vi.stubEnv('AI_PICKS_ENABLED', '1');
    const db = fakeDb({
      products: {
        data: [{ id: 'p1', name: 'Makita 18V LXT Brushless Drill Driver (Skin)' }],
        error: null
      },
      tracked_links: { data: [], error: null }
    });
    getApiAuth.mockResolvedValue({ supabase: db, userId: 'u1', isAdmin: false });
    consumeAuthRateLimit.mockResolvedValue(true);
    aiRerank.mockResolvedValue([
      { itemId: 'makita-18v-5ah-battery', reason: 'Pairs with your drill' },
      { itemId: 'makita-18v-rapid-charger', reason: 'Quick battery top-up' }
    ]);

    const res = await callGet();
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('private, no-store');

    const body = await res.json();
    expect(body.source).toBe('ai');
    expect(body.picks.slice(0, 2).map((p: { itemId: string }) => p.itemId)).toEqual([
      'makita-18v-5ah-battery',
      'makita-18v-rapid-charger'
    ]);
    expect(body.picks[0].reason).toBe('Pairs with your drill');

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
    expect(rerankArg.productNames).toEqual(['Makita 18V LXT Brushless Drill Driver (Skin)']);
    expect(rerankArg.candidates.length).toBeLessThanOrEqual(20);
    expect(rerankArg.limit).toBe(12);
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
    expect(body.picks).toHaveLength(32);
    expect(aiRerank).not.toHaveBeenCalled();
  });

  it('falls back to rules when aiRerank returns null or throws', async () => {
    vi.stubEnv('AI_PICKS_ENABLED', '1');
    const db = fakeDb({
      products: { data: [{ id: 'p1', name: 'Makita 18V Drill' }], error: null },
      tracked_links: { data: [], error: null }
    });
    getApiAuth.mockResolvedValue({ supabase: db, userId: 'u1', isAdmin: false });
    consumeAuthRateLimit.mockResolvedValue(true);
    aiRerank.mockResolvedValue(null);

    const resNull = await callGet();
    expect(resNull.status).toBe(200);
    const bodyNull = await resNull.json();
    expect(bodyNull.source).toBe('rules');
    expect(bodyNull.picks).toHaveLength(32);

    aiRerank.mockRejectedValue(new Error('network error'));
    const resErr = await callGet();
    expect(resErr.status).toBe(200);
    const bodyErr = await resErr.json();
    expect(bodyErr.source).toBe('rules');
    expect(bodyErr.picks).toHaveLength(32);
  });

  it('filters unknown itemIds returned by AI and falls back to rules if none are valid', async () => {
    vi.stubEnv('AI_PICKS_ENABLED', '1');
    const db = fakeDb({
      products: { data: [{ id: 'p1', name: 'Makita 18V Drill' }], error: null },
      tracked_links: { data: [], error: null }
    });
    getApiAuth.mockResolvedValue({ supabase: db, userId: 'u1', isAdmin: false });
    consumeAuthRateLimit.mockResolvedValue(true);

    // Mixed valid + unknown: keeps valid AI pick first, followed by rule tail.
    aiRerank.mockResolvedValue([
      { itemId: 'invented-product-id', reason: 'Hallucinated' },
      { itemId: 'makita-18v-5ah-battery', reason: 'Tool favourite' }
    ]);
    const resMixed = await callGet();
    const bodyMixed = await resMixed.json();
    expect(bodyMixed.source).toBe('ai');
    expect(bodyMixed.picks[0].itemId).toBe('makita-18v-5ah-battery');

    // Only unknown ids: falls back to rules.
    aiRerank.mockResolvedValue([{ itemId: 'invented-product-id', reason: 'Hallucinated' }]);
    const resOnlyUnknown = await callGet();
    const bodyOnlyUnknown = await resOnlyUnknown.json();
    expect(bodyOnlyUnknown.source).toBe('rules');
    expect(bodyOnlyUnknown.picks).toHaveLength(32);
  });
});
