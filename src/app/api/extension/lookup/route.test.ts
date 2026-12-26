import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const authenticateExtensionRequest = vi.fn();
const consumeAuthRateLimit = vi.fn();
const findUserTrackedLink = vi.fn();
const loadTrackedSummaryForProduct = vi.fn();

vi.mock('@/lib/extensionAuth', () => ({
  EXTENSION_NO_STORE_HEADERS: { 'Cache-Control': 'private, no-store' },
  authenticateExtensionRequest: (...args: unknown[]) => authenticateExtensionRequest(...args)
}));
vi.mock('@/lib/auth', () => ({
  consumeAuthRateLimit: (...args: unknown[]) => consumeAuthRateLimit(...args)
}));
vi.mock('@/lib/extensionSummary', () => ({
  findUserTrackedLink: (...args: unknown[]) => findUserTrackedLink(...args),
  loadTrackedSummaryForProduct: (...args: unknown[]) => loadTrackedSummaryForProduct(...args)
}));

const { GET } = await import('./route');

function req(urlParam?: string) {
  const qs = urlParam !== undefined ? `?url=${encodeURIComponent(urlParam)}` : '';
  return new NextRequest(`https://pricetracker-au.vercel.app/api/extension/lookup${qs}`);
}

describe('GET /api/extension/lookup', () => {
  beforeEach(() => {
    authenticateExtensionRequest.mockReset();
    consumeAuthRateLimit.mockReset().mockResolvedValue(true);
    findUserTrackedLink.mockReset();
    loadTrackedSummaryForProduct.mockReset();
  });

  it('rejects missing or invalid shop url with 400', async () => {
    authenticateExtensionRequest.mockResolvedValue({
      ok: true,
      auth: { admin: {}, userId: 'u1', tokenId: 't1', label: 'ext', username: 'alice', isDemo: false }
    });
    const res = await GET(req('javascript:alert(1)'));
    expect(res.status).toBe(400);
  });

  it('returns active categories and tracked:null when url is not tracked, flagging paused shops', async () => {
    const admin = {
      from(table: string) {
        if (table === 'categories') {
          return {
            select() {
              return {
                eq() {
                  return {
                    order() {
                      return {
                        limit: async () => ({
                          data: [
                            { id: 'c1', name: 'Toys' },
                            { id: 'c2', name: 'Empty' },
                            { id: 'c3', name: 'ArchivedOnly' }
                          ],
                          error: null
                        })
                      };
                    }
                  };
                }
              };
            }
          };
        }
        if (table === 'products') {
          return {
            select() {
              return {
                eq: async () => ({
                  data: [
                    { id: 'p1', category_id: 'c1' },
                    { id: 'p2', category_id: 'c3' }
                  ],
                  error: null
                })
              };
            }
          };
        }
        if (table === 'archived_products') {
          return {
            select() {
              return {
                eq: async () => ({
                  data: [{ product_id: 'p2' }],
                  error: null
                })
              };
            }
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      }
    };
    authenticateExtensionRequest.mockResolvedValue({
      ok: true,
      auth: { admin, userId: 'u1', tokenId: 't1', label: 'ext', username: 'alice', isDemo: false }
    });
    findUserTrackedLink.mockResolvedValue(null);

    const res = await GET(req('https://www.bigw.com.au/product/bluey-plush/p/123456'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toEqual({
      ok: true,
      signedIn: true,
      readOnly: false,
      categories: [{ id: 'c1', name: 'Toys' }],
      tracked: null,
      shopPaused: true
    });
  });

  it('returns tracked summary when matched', async () => {
    authenticateExtensionRequest.mockResolvedValue({
      ok: true,
      auth: { admin: {}, userId: 'u1', tokenId: 't1', label: 'ext', username: 'alice', isDemo: false }
    });
    findUserTrackedLink.mockResolvedValue({ product: { id: 'p1' }, matchedLink: { id: 'l1' }, productLinks: [] });
    loadTrackedSummaryForProduct.mockResolvedValue({
      productId: 'p1',
      name: 'Bluey Plush',
      categoryName: 'Toys',
      goal: 15,
      current: 19,
      lowest: 14,
      usual: 22,
      currency: 'AUD',
      history: [{ d: '2026-12-10', p: 19 }],
      linkId: 'l1',
      retailer: 'Kmart',
      openUrl: 'https://pricetracker-au.vercel.app/#p-p1'
    });

    const res = await GET(req('https://www.kmart.com.au/product/bluey-plush-43000000/'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.tracked.productId).toBe('p1');
    expect(json.categories).toEqual([]);
    expect(json.shopPaused).toBe(false);
  });
});
