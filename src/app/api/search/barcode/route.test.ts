import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const assertSameOrigin = vi.fn();
const getApiAuth = vi.fn();
const readCache = vi.fn();
const writeCache = vi.fn();
const searchSharedCache = vi.fn();
const fetchKmartSearchHits = vi.fn();
const fetchOpenFoodFactsProduct = vi.fn();

vi.mock('@/lib/auth', () => ({
  assertSameOrigin: (...args: unknown[]) => assertSameOrigin(...args),
  getApiAuth: () => getApiAuth()
}));

vi.mock('@/lib/archivedProducts', () => ({
  loadArchivedProductIds: async () => new Set<string>(),
  filterOutArchived: <T,>(items: T[]) => items
}));

vi.mock('@/lib/productSearch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/productSearch')>();
  return {
    ...actual,
    readCache: (...args: unknown[]) => readCache(...args),
    writeCache: (...args: unknown[]) => writeCache(...args),
    searchSharedCache: (...args: unknown[]) => searchSharedCache(...args),
    fetchKmartSearchHits: (...args: unknown[]) => fetchKmartSearchHits(...args)
  };
});

vi.mock('@/lib/barcodeLookup', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/barcodeLookup')>();
  return {
    ...actual,
    fetchOpenFoodFactsProduct: (...args: unknown[]) => fetchOpenFoodFactsProduct(...args)
  };
});

function createFakeSupabase() {
  return {
    from: () => ({
      select: () => ({
        eq: () => ({
          limit: async () => ({ data: [], error: null })
        }),
        in: async () => ({ data: [], error: null })
      })
    })
  };
}

function makeRequest(body: unknown) {
  return new NextRequest('http://localhost/api/search/barcode', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', origin: 'http://localhost' },
    body: JSON.stringify(body)
  });
}

describe('POST /api/search/barcode', () => {
  beforeEach(() => {
    assertSameOrigin.mockReturnValue(true);
    getApiAuth.mockResolvedValue({ supabase: createFakeSupabase(), userId: 'u1', isAdmin: false });
    readCache.mockResolvedValue(null);
    writeCache.mockResolvedValue(undefined);
    searchSharedCache.mockResolvedValue([]);
    fetchKmartSearchHits.mockResolvedValue([]);
    fetchOpenFoodFactsProduct.mockResolvedValue(null);
  });

  it('rejects cross-origin and signed-out callers', async () => {
    const { POST } = await import('./route');
    assertSameOrigin.mockReturnValueOnce(false);
    expect((await POST(makeRequest({ query: 'coca cola' }))).status).toBe(403);

    getApiAuth.mockResolvedValueOnce(null);
    expect((await POST(makeRequest({ query: 'coca cola' }))).status).toBe(401);
  });

  it('returns 400 when neither valid barcode nor 2+ char query is supplied', async () => {
    const { POST } = await import('./route');
    const res = await POST(makeRequest({ query: 'a' }));
    expect(res.status).toBe(400);
  });

  it('checks shared barcode cache before Open Food Facts and returns free shop matches + paused links', async () => {
    readCache.mockResolvedValueOnce({
      productName: 'Coca-Cola Classic 1.25L',
      brand: 'Coca-Cola',
      quantity: '1.25L',
      imageUrl: null
    });
    fetchKmartSearchHits.mockResolvedValueOnce([
      {
        id: 'kmart:123',
        name: 'Coca-Cola Classic 1.25L',
        price: 2.5,
        imageUrl: null,
        shop: 'Kmart',
        token: null,
        supported: true,
        url: 'https://www.kmart.com.au/product/coca-cola-classic-125l-123/'
      }
    ]);

    const { POST } = await import('./route');
    const res = await POST(makeRequest({ barcode: '9300675024235' }));
    expect(res.status).toBe(200);
    const json = await res.json();

    expect(fetchOpenFoodFactsProduct).not.toHaveBeenCalled();
    expect(json.usedPaidApi).toBe(false);
    expect(json.barcode.source).toBe('cache');
    expect(json.query).toBe('Coca-Cola Classic 1.25L');
    expect(json.shopMatches).toHaveLength(1);
    expect(json.shopMatches[0].shop).toBe('Kmart');
    expect(json.jumpLinks.some((l: { key: string }) => l.key === 'coles')).toBe(true);
    expect(json.pausedJumpLinks.map((l: { key: string }) => l.key)).toEqual([
      'woolworths',
      'bigw'
    ]);
  });

  it('falls back to free Open Food Facts when barcode is not in local catalogue or cache', async () => {
    fetchOpenFoodFactsProduct.mockResolvedValueOnce({
      productName: 'Tim Tam Original 200g',
      brand: "Arnott's",
      quantity: '200g',
      imageUrl: null
    });

    const { POST } = await import('./route');
    const res = await POST(makeRequest({ query: '9310072011691' }));
    expect(res.status).toBe(200);
    const json = await res.json();

    expect(fetchOpenFoodFactsProduct).toHaveBeenCalledWith('9310072011691');
    expect(json.barcode.source).toBe('open_food_facts');
    expect(json.query).toBe('Tim Tam Original 200g');
    expect(json.usedPaidApi).toBe(false);
  });
});
