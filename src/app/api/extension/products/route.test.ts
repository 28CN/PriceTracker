import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const authenticateExtensionRequest = vi.fn();
const consumeAuthRateLimit = vi.fn();
const loadArchivedProductIds = vi.fn();

vi.mock('@/lib/extensionAuth', () => ({
  EXTENSION_NO_STORE_HEADERS: { 'Cache-Control': 'private, no-store' },
  authenticateExtensionRequest: (...args: unknown[]) => authenticateExtensionRequest(...args)
}));
vi.mock('@/lib/auth', () => ({
  consumeAuthRateLimit: (...args: unknown[]) => consumeAuthRateLimit(...args)
}));
vi.mock('@/lib/archivedProducts', async () => {
  const actual = await vi.importActual<typeof import('@/lib/archivedProducts')>('@/lib/archivedProducts');
  return { ...actual, loadArchivedProductIds: (...args: unknown[]) => loadArchivedProductIds(...args) };
});

const { GET } = await import('./route');

const ROWS = [
  {
    id: 'p1',
    name: 'Bluey Plush Toy',
    image_url: null,
    created_at: '2026-12-02T00:00:00Z',
    tracked_links: [
      { id: 'l1', url: 'https://www.kmart.com.au/product/bluey-1', retailer: 'Kmart', removed_at: null },
      { id: 'l2', url: 'https://www.target.com.au/p/bluey', retailer: 'Target', removed_at: '2026-12-03T00:00:00Z' }
    ]
  },
  { id: 'p2', name: 'Archived Thing', image_url: null, created_at: '2026-12-01T00:00:00Z', tracked_links: [] }
];

function adminWith(rows: unknown[], error: { message: string } | null = null) {
  const eq = vi.fn();
  const chain = {
    select: vi.fn(() => chain),
    eq: eq.mockImplementation(() => chain),
    order: vi.fn(() => chain),
    limit: vi.fn(() => Promise.resolve({ data: rows, error }))
  };
  return { admin: { from: vi.fn(() => chain) }, eq };
}

function req(qs = '') {
  return new NextRequest(`https://pricetracker-au.vercel.app/api/extension/products${qs}`);
}

describe('GET /api/extension/products', () => {
  beforeEach(() => {
    authenticateExtensionRequest.mockReset();
    consumeAuthRateLimit.mockReset().mockResolvedValue(true);
    loadArchivedProductIds.mockReset().mockResolvedValue(new Set(['p2']));
  });

  it('returns the auth failure as is', async () => {
    const response = new Response('{}', { status: 401 });
    authenticateExtensionRequest.mockResolvedValue({ ok: false, response });
    expect(await GET(req())).toBe(response);
  });

  it('is rate limited', async () => {
    const { admin } = adminWith(ROWS);
    authenticateExtensionRequest.mockResolvedValue({ ok: true, auth: { admin, userId: 'u1', isDemo: false } });
    consumeAuthRateLimit.mockResolvedValue(false);
    expect((await GET(req())).status).toBe(429);
  });

  it("lists only the signed-in user's own, unarchived products, without removed links", async () => {
    const { admin, eq } = adminWith(ROWS);
    authenticateExtensionRequest.mockResolvedValue({ ok: true, auth: { admin, userId: 'u1', isDemo: false } });
    const res = await GET(req('?url=' + encodeURIComponent('https://www.target.com.au/p/bluey-2')));
    expect(res.status).toBe(200);
    expect(eq).toHaveBeenCalledWith('owner_id', 'u1');
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.products).toHaveLength(1);
    expect(body.products[0]).toMatchObject({ id: 'p1', shops: ['Kmart'], sameShop: false });
  });

  it('searches by the q parameter', async () => {
    const { admin } = adminWith(ROWS);
    authenticateExtensionRequest.mockResolvedValue({ ok: true, auth: { admin, userId: 'u1', isDemo: false } });
    expect((await (await GET(req('?q=bluey'))).json()).products.map((p: { id: string }) => p.id)).toEqual(['p1']);
    expect((await (await GET(req('?q=zzzzqq'))).json()).products).toEqual([]);
  });

  it('hides database errors', async () => {
    const { admin } = adminWith([], { message: 'relation exploded' });
    authenticateExtensionRequest.mockResolvedValue({ ok: true, auth: { admin, userId: 'u1', isDemo: false } });
    const res = await GET(req());
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain('exploded');
  });
});
