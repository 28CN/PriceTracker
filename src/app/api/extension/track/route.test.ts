import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const authenticateExtensionRequest = vi.fn();
const consumeAuthRateLimit = vi.fn();
const findUserTrackedLink = vi.fn();
const loadTrackedSummaryForProduct = vi.fn();
const createProductWithLinks = vi.fn();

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
vi.mock('@/lib/createProduct', async (orig) => {
  const actual = await orig<typeof import('@/lib/createProduct')>();
  return {
    ...actual,
    createProductWithLinks: (...args: unknown[]) => createProductWithLinks(...args)
  };
});

const { POST } = await import('./route');

function req(body: Record<string, unknown>) {
  return new NextRequest('https://pricetracker-au.vercel.app/api/extension/track', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body)
  });
}

describe('POST /api/extension/track', () => {
  beforeEach(() => {
    authenticateExtensionRequest.mockReset();
    consumeAuthRateLimit.mockReset().mockResolvedValue(true);
    findUserTrackedLink.mockReset();
    loadTrackedSummaryForProduct.mockReset();
    createProductWithLinks.mockReset();
  });

  it('refuses demo accounts with 403', async () => {
    authenticateExtensionRequest.mockResolvedValue({
      ok: true,
      auth: { admin: {}, userId: 'demo', tokenId: 't1', label: 'ext', username: 'demo', isDemo: true }
    });
    const res = await POST(req({ url: 'https://www.kmart.com.au/product/bluey-123/' }));
    expect(res.status).toBe(403);
  });

  it('returns 200 with existing tracked summary on duplicate link', async () => {
    authenticateExtensionRequest.mockResolvedValue({
      ok: true,
      auth: { admin: {}, userId: 'u1', tokenId: 't1', label: 'ext', username: 'alice', isDemo: false }
    });
    findUserTrackedLink.mockResolvedValue({ product: { id: 'p1' }, matchedLink: { id: 'l1' }, productLinks: [] });
    loadTrackedSummaryForProduct.mockResolvedValue({
      productId: 'p1',
      name: 'Bluey Plush',
      categoryName: null,
      goal: 15,
      current: 19,
      lowest: 19,
      usual: 19,
      currency: 'AUD',
      history: [],
      linkId: 'l1',
      retailer: 'Kmart',
      openUrl: 'https://pricetracker-au.vercel.app/#p-p1'
    });

    const res = await POST(req({ url: 'https://www.kmart.com.au/product/bluey-plush-43000000/' }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.duplicate).toBe(true);
    expect(json.tracked.productId).toBe('p1');
    expect(createProductWithLinks).not.toHaveBeenCalled();
  });

  it('creates a product and returns the lookup-shaped tracked summary', async () => {
    authenticateExtensionRequest.mockResolvedValue({
      ok: true,
      auth: { admin: {}, userId: 'u1', tokenId: 't1', label: 'ext', username: 'alice', isDemo: false }
    });
    findUserTrackedLink
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ product: { id: 'p2' }, matchedLink: { id: 'l2' }, productLinks: [] });
    createProductWithLinks.mockResolvedValue({ ok: true, productId: 'p2' });
    loadTrackedSummaryForProduct.mockResolvedValue({
      productId: 'p2',
      name: 'Bluey Plush',
      categoryName: 'Toys',
      goal: 15,
      current: null,
      lowest: null,
      usual: null,
      currency: 'AUD',
      history: [],
      linkId: 'l2',
      retailer: 'Kmart',
      openUrl: 'https://pricetracker-au.vercel.app/#p-p2'
    });

    const res = await POST(
      req({
        url: 'https://www.kmart.com.au/product/bluey-plush-43000000/',
        title: 'Bluey Plush | Kmart',
        targetPrice: 15
      })
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(json.tracked.productId).toBe('p2');
    expect(createProductWithLinks).toHaveBeenCalledTimes(1);
  });
});
