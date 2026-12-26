import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SafeFetchError } from '@/lib/net/safeFetch';
import { clearThumbCache } from '@/lib/thumbCache';

const assertSafeUrl = vi.fn();
const safeFetch = vi.fn();
const createServerSupabaseClient = vi.fn();

vi.mock('@/lib/net/safeFetch', async () => {
  const actual = await vi.importActual<typeof import('@/lib/net/safeFetch')>('@/lib/net/safeFetch');
  return {
    ...actual,
    assertSafeUrl: (...args: unknown[]) => assertSafeUrl(...args),
    safeFetch: (...args: unknown[]) => safeFetch(...args)
  };
});

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: () => createServerSupabaseClient()
}));

const PID = '11111111-1111-4111-8111-111111111111';

function mockStoredImage(imageUrl: string | null) {
  createServerSupabaseClient.mockResolvedValue({
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: imageUrl ? { image_url: imageUrl } : null, error: null })
        })
      })
    })
  });
}

const { GET } = await import('./route');

describe('GET /api/thumb', () => {
  beforeEach(() => {
    clearThumbCache();
    assertSafeUrl.mockReset().mockResolvedValue(new URL('https://cdn.shop.example/pic.jpg'));
    safeFetch.mockReset();
    createServerSupabaseClient.mockReset();
  });

  it('returns 400 with private, no-store for invalid ids', async () => {
    const res = await GET(new NextRequest('https://pt.example/api/thumb?product=bad'));
    expect(res.status).toBe(400);
    expect(res.headers.get('Cache-Control')).toBe('private, no-store');
  });

  it('returns 404 instead of redirecting when upstream returns non-image content', async () => {
    mockStoredImage('https://evil.example/phish.html');
    safeFetch.mockRejectedValue(new SafeFetchError('BAD_CONTENT_TYPE', 'Content-Type text/html not allowed'));

    const res = await GET(
      new NextRequest(`https://pt.example/api/thumb?product=${PID}`, {
        headers: { 'sec-fetch-dest': 'image' }
      })
    );
    expect(res.status).toBe(404);
    expect(res.headers.get('Location')).toBeNull();
    expect(res.headers.get('Cache-Control')).toBe('private, no-store');
  });

  it('refuses 302 redirect for top-level document navigations even when upstream returns 403', async () => {
    mockStoredImage('https://cdn.shop.example/pic.jpg');
    safeFetch.mockRejectedValue(new SafeFetchError('BAD_STATUS', 'Upstream status 403'));

    const res = await GET(
      new NextRequest(`https://pt.example/api/thumb?product=${PID}`, {
        headers: { 'sec-fetch-dest': 'document', 'sec-fetch-mode': 'navigate' }
      })
    );
    expect(res.status).toBe(404);
    expect(res.headers.get('Location')).toBeNull();
  });

  it('still falls back to 302 for browser image loads when a shop CDN returns 403 to server IPs', async () => {
    mockStoredImage('https://cdn.shop.example/pic.jpg');
    safeFetch.mockRejectedValue(new SafeFetchError('BAD_STATUS', 'Upstream status 403'));

    const res = await GET(
      new NextRequest(`https://pt.example/api/thumb?product=${PID}`, {
        headers: { 'sec-fetch-dest': 'image' }
      })
    );
    expect(res.status).toBe(302);
    expect(res.headers.get('Location')).toBe('https://cdn.shop.example/pic.jpg');
    expect(res.headers.get('Cache-Control')).toBe('private, max-age=604800, stale-while-revalidate=86400');
  });

  it('returns 404 when assertSafeUrl rejects DNS/address failure', async () => {
    mockStoredImage('https://unresolvable.invalid/pic.jpg');
    assertSafeUrl.mockRejectedValue(new SafeFetchError('DNS_FAILED', 'DNS lookup failed'));

    const res = await GET(
      new NextRequest(`https://pt.example/api/thumb?product=${PID}`, {
        headers: { 'sec-fetch-dest': 'image' }
      })
    );
    expect(res.status).toBe(404);
    expect(res.headers.get('Location')).toBeNull();
  });
});
