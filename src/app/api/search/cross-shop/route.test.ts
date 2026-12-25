import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const getApiAuth = vi.fn();
const assertSameOrigin = vi.fn();
const searchSharedCache = vi.fn();
const fetchKmartSearchHits = vi.fn();
const fetchShopHits = vi.fn();
const consumeSearchQuota = vi.fn();
const loadArchivedProductIds = vi.fn();

vi.mock('@/lib/auth', () => ({
  getApiAuth: () => getApiAuth(),
  assertSameOrigin: (req: NextRequest) => assertSameOrigin(req)
}));
vi.mock('@/lib/archivedProducts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/archivedProducts')>();
  return {
    ...actual,
    loadArchivedProductIds: (...args: unknown[]) => loadArchivedProductIds(...args)
  };
});
vi.mock('@/lib/productSearch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/productSearch')>();
  return {
    ...actual,
    searchSharedCache: (q: string, limit?: number) => searchSharedCache(q, limit),
    fetchKmartSearchHits: (q: string, max?: number) => fetchKmartSearchHits(q, max),
    fetchShopHits: (q: string) => fetchShopHits(q),
    consumeSearchQuota: (u: string) => consumeSearchQuota(u)
  };
});

function fakeSupabase(
  products: Array<{ id: string; name: string }> = [],
  links: Array<{ product_id: string; retailer: string; url: string; removed_at?: string | null }> = []
) {
  return {
    from(table: string) {
      return {
        select() {
          if (table === 'products') {
            return {
              eq() {
                return {
                  limit: async () => ({ data: products, error: null })
                };
              }
            };
          }
          if (table === 'tracked_links') {
            return {
              in: async () => ({ data: links, error: null })
            };
          }
          return { eq: () => ({ limit: async () => ({ data: [], error: null }) }) };
        }
      };
    }
  };
}

async function post(payload: Record<string, unknown>) {
  const { POST } = await import('./route');
  const res = await POST(
    new NextRequest('http://localhost/api/search/cross-shop', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload)
    })
  );
  return { status: res.status, body: await res.json() };
}

describe('POST /api/search/cross-shop', () => {
  beforeEach(() => {
    for (const fn of [
      getApiAuth,
      assertSameOrigin,
      searchSharedCache,
      fetchKmartSearchHits,
      fetchShopHits,
      consumeSearchQuota,
      loadArchivedProductIds
    ]) {
      fn.mockReset();
    }
    assertSameOrigin.mockReturnValue(true);
    loadArchivedProductIds.mockResolvedValue(new Set<string>());
    searchSharedCache.mockResolvedValue([]);
    fetchKmartSearchHits.mockResolvedValue([]);
    getApiAuth.mockResolvedValue({
      supabase: fakeSupabase(),
      userId: 'user-1',
      isAdmin: false
    });
  });

  it('rejects cross-origin and unauthenticated requests', async () => {
    assertSameOrigin.mockReturnValue(false);
    expect((await post({ mode: 'paste', name: 'Morning Fresh' })).status).toBe(403);

    assertSameOrigin.mockReturnValue(true);
    getApiAuth.mockResolvedValue(null);
    expect((await post({ mode: 'paste', name: 'Morning Fresh' })).status).toBe(401);
  });

  it('matches a Coles catalogue product, marks Woolworths paused, and never calls SerpApi', async () => {
    const { status, body } = await post({
      mode: 'added',
      name: 'Morning Fresh Dishwashing Liquid 900mL',
      links: [
        {
          retailer: 'Coles',
          url: 'https://www.coles.com.au/product/morning-fresh-summer-berries-dishwashing-liquid-900ml-6318192'
        }
      ]
    });

    expect(status).toBe(200);
    expect(body.hasDirectMatch).toBe(true);
    expect(body.suggestions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          shopKey: 'therejectshop',
          kind: 'trackable',
          price: 5.5,
          source: 'catalogue'
        }),
        expect.objectContaining({
          shopKey: 'woolworths',
          kind: 'paused',
          price: null,
          source: 'catalogue'
        })
      ])
    );
    expect(fetchShopHits).not.toHaveBeenCalled();
    expect(consumeSearchQuota).not.toHaveBeenCalled();
  });

  it('uses free Kmart lookup on paste without calling SerpApi and returns empty on no-match', async () => {
    fetchKmartSearchHits.mockResolvedValue([
      {
        id: 'kmart:42538981',
        name: 'Dettol 15 Pack Anti-Bacterial Wipes',
        price: 3.5,
        imageUrl: null,
        shop: 'Kmart',
        token: null,
        supported: true,
        url: 'https://www.kmart.com.au/product/dettol-15-pack-anti-bacterial-wipes-42538981'
      }
    ]);

    const matched = await post({
      mode: 'paste',
      links: [
        {
          url: 'https://www.coles.com.au/product/dettol-anti-bacterial-wipes-15-pack-444555'
        }
      ]
    });
    expect(matched.status).toBe(200);
    expect(fetchKmartSearchHits).toHaveBeenCalledWith('Dettol Anti Bacterial Wipes 15 Pack', 6);
    expect(matched.body.suggestions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ shopKey: 'kmart', kind: 'trackable', price: 3.5, source: 'kmart' })
      ])
    );
    expect(fetchShopHits).not.toHaveBeenCalled();
    expect(consumeSearchQuota).not.toHaveBeenCalled();

    fetchKmartSearchHits.mockResolvedValue([]);
    const noMatch = await post({
      mode: 'added',
      name: 'Unique Handmade Ceramic Mug',
      links: [{ retailer: 'Coles', url: 'https://www.coles.com.au/product/unique-handmade-ceramic-mug-999999' }]
    });
    expect(noMatch.status).toBe(200);
    expect(noMatch.body.suggestions).toEqual([]);
  });

  it('includes the user own active non-archived products and skips archived ones', async () => {
    getApiAuth.mockResolvedValue({
      supabase: fakeSupabase(
        [
          { id: 'p-active', name: 'Connoisseur Classic Vanilla Ice Cream 1L' },
          { id: 'p-archived', name: 'Connoisseur Classic Vanilla Ice Cream 1L' }
        ],
        [
          {
            product_id: 'p-active',
            retailer: 'The Reject Shop',
            url: 'https://www.rejectshop.com.au/p/connoisseur-vanilla-ice-cream-1l',
            removed_at: null
          },
          {
            product_id: 'p-archived',
            retailer: 'Target',
            url: 'https://www.target.com.au/p/connoisseur-vanilla-ice-cream-1l/123456',
            removed_at: null
          }
        ]
      ),
      userId: 'user-1',
      isAdmin: false
    });
    loadArchivedProductIds.mockResolvedValue(new Set(['p-archived']));

    const res = await post({
      mode: 'added',
      name: 'Connoisseur Classic Vanilla Ice Cream 1L',
      links: [
        {
          retailer: 'Coles',
          url: 'https://www.coles.com.au/product/connoisseur-classic-vanilla-ice-cream-1l-888111'
        }
      ]
    });

    expect(res.status).toBe(200);
    expect(res.body.suggestions).toEqual([
      expect.objectContaining({
        shopKey: 'therejectshop',
        kind: 'trackable',
        source: 'own'
      })
    ]);
  });
});
