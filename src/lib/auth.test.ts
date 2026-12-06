import type { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { createResilientFetch } = await import('./supabase/fetch');

const fastFetchMock = vi.fn<typeof fetch>();

vi.mock('./supabase/fetch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./supabase/fetch')>();
  return {
    ...actual,
    resilientFetch: (...args: Parameters<typeof fetch>) =>
      createResilientFetch({ baseFetch: fastFetchMock, delaysMs: [0, 0] })(...args)
  };
});

const { consumeAuthRateLimit } = await import('./auth');

function fakeRequest(ip = '203.0.113.10'): NextRequest {
  return {
    headers: new Headers({ 'x-forwarded-for': ip })
  } as unknown as NextRequest;
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

describe('consumeAuthRateLimit', () => {
  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const prevPepper = process.env.AUTH_RATE_LIMIT_PEPPER;

  beforeEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_test_key';
    process.env.AUTH_RATE_LIMIT_PEPPER = 'test-pepper';
    fastFetchMock.mockReset();
  });

  afterEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
    process.env.SUPABASE_SERVICE_ROLE_KEY = prevKey;
    process.env.AUTH_RATE_LIMIT_PEPPER = prevPepper;
    vi.restoreAllMocks();
  });

  it('recovers from transient JWT issued at future clock skew without failing registration', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    fastFetchMock
      .mockResolvedValueOnce(
        jsonResponse(401, { code: 'PGRST303', message: 'JWT issued at future' })
      )
      .mockResolvedValueOnce(jsonResponse(200, true));

    const allowed = await consumeAuthRateLimit(fakeRequest(), 'register', 'newuser', 5);

    expect(allowed).toBe(true);
    expect(fastFetchMock).toHaveBeenCalledTimes(2);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('still blocks when the RPC reports the rate limit is exceeded', async () => {
    fastFetchMock.mockResolvedValueOnce(jsonResponse(200, false));

    const allowed = await consumeAuthRateLimit(fakeRequest(), 'register', 'newuser', 5);

    expect(allowed).toBe(false);
    expect(fastFetchMock).toHaveBeenCalledTimes(1);
  });

  it('fails closed when clock skew persists past retries (never weakens rate limits)', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    fastFetchMock.mockImplementation(async () =>
      jsonResponse(401, { code: 'PGRST303', message: 'JWT issued at future' })
    );

    const allowed = await consumeAuthRateLimit(fakeRequest(), 'register', 'newuser', 5);

    expect(allowed).toBe(false);
    expect(fastFetchMock).toHaveBeenCalledTimes(3);
    expect(errorSpy).toHaveBeenCalledWith(
      '[auth] rate limiter unavailable:',
      expect.stringMatching(/JWT issued at future/i)
    );
  });
});
