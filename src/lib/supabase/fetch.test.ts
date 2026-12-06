import { describe, expect, it, vi } from 'vitest';

import { createResilientFetch, isClockSkewRejection } from './fetch';

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

describe('isClockSkewRejection', () => {
  it('matches 401 and 403 responses with JWT issued at future', async () => {
    expect(
      await isClockSkewRejection(
        jsonResponse(401, { code: 'PGRST303', message: 'JWT issued at future' })
      )
    ).toBe(true);
    expect(
      await isClockSkewRejection(jsonResponse(403, { message: 'JWT issued at future' }))
    ).toBe(true);
  });

  it('does not match expired JWTs, other 401/403 errors, or 500s', async () => {
    expect(
      await isClockSkewRejection(jsonResponse(401, { code: 'PGRST303', message: 'JWT expired' }))
    ).toBe(false);
    expect(
      await isClockSkewRejection(
        jsonResponse(403, { code: '42501', message: 'permission denied for table crawl_events' })
      )
    ).toBe(false);
    expect(
      await isClockSkewRejection(jsonResponse(500, { message: 'JWT issued at future' }))
    ).toBe(false);
    expect(await isClockSkewRejection(jsonResponse(200, { ok: true }))).toBe(false);
  });
});

describe('createResilientFetch', () => {
  it('retries clock-skew rejections and returns the first successful response', async () => {
    const baseFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse(401, { code: 'PGRST303', message: 'JWT issued at future' })
      )
      .mockResolvedValueOnce(jsonResponse(200, true));

    const wrapped = createResilientFetch({ baseFetch, delaysMs: [0, 0] });
    const res = await wrapped('https://example.supabase.co/rest/v1/rpc/consume_auth_rate_limit', {
      method: 'POST',
      body: '{}'
    });

    expect(baseFetch).toHaveBeenCalledTimes(2);
    expect(baseFetch.mock.calls[0]?.[1]?.cache).toBe('no-store');
    expect(res.status).toBe(200);
    expect(await res.json()).toBe(true);
  });

  it('does not retry non-skew auth rejections or server errors', async () => {
    const baseFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(401, { code: 'PGRST303', message: 'JWT expired' }))
      .mockResolvedValueOnce(jsonResponse(500, { message: 'Internal server error' }));

    const wrapped = createResilientFetch({ baseFetch, delaysMs: [0, 0] });
    const first = await wrapped('https://example.supabase.co/rest/v1/products');
    const second = await wrapped('https://example.supabase.co/rest/v1/products');

    expect(first.status).toBe(401);
    expect(second.status).toBe(500);
    expect(baseFetch).toHaveBeenCalledTimes(2);
  });

  it('stops after exhausting configured retry delays', async () => {
    const baseFetch = vi
      .fn<typeof fetch>()
      .mockImplementation(async () =>
        jsonResponse(401, { code: 'PGRST303', message: 'JWT issued at future' })
      );

    const wrapped = createResilientFetch({ baseFetch, delaysMs: [0, 0, 0] });
    const res = await wrapped('https://example.supabase.co/rest/v1/rpc/consume_auth_rate_limit', {
      method: 'POST'
    });

    expect(baseFetch).toHaveBeenCalledTimes(4);
    expect(res.status).toBe(401);
  });
});
