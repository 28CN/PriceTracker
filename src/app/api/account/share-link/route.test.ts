// GET/POST/DELETE /api/account/share-link with auth guards and Supabase clients mocked.
import { NextRequest, NextResponse } from 'next/server';
import { beforeEach, describe, expect, test, vi } from 'vitest';

import { hashShareToken, isShareTokenShape } from '@/lib/shareLink';

const getApiAuth = vi.fn();
const getWritableApiAuth = vi.fn();
const consumeAuthRateLimit = vi.fn();

const selectColumns = vi.fn();
const selectMaybeSingle = vi.fn();
const updatePayload = vi.fn();
const updateEq = vi.fn();
const updateIs = vi.fn();
const insertPayload = vi.fn();

vi.mock('@/lib/auth', () => ({
  getApiAuth: () => getApiAuth(),
  consumeAuthRateLimit: (...args: unknown[]) => consumeAuthRateLimit(...args)
}));

vi.mock('@/lib/demoGuard', () => ({
  getWritableApiAuth: () => getWritableApiAuth()
}));

vi.mock('@/lib/siteUrl', () => ({
  absoluteUrl: (path: string) => `https://pt.example${path}`
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminSupabaseClient: () => ({
    from: (table: string) => {
      if (table !== 'share_links') {
        throw new Error(`Unexpected admin table: ${table}`);
      }
      return {
        update: (payload: Record<string, unknown>) => {
          updatePayload(payload);
          return {
            eq: (col: string, val: unknown) => {
              updateEq(col, val);
              return {
                is: (isCol: string, isVal: unknown) => updateIs(isCol, isVal)
              };
            }
          };
        },
        insert: (payload: Record<string, unknown>) => insertPayload(payload)
      };
    }
  })
}));

function makeUserSupabase() {
  return {
    from: (table: string) => {
      if (table !== 'share_links') {
        throw new Error(`Unexpected user table: ${table}`);
      }
      return {
        select: (cols: string) => {
          selectColumns(cols);
          return {
            eq: () => ({
              is: () => ({
                maybeSingle: selectMaybeSingle
              })
            })
          };
        }
      };
    }
  };
}

const { GET, POST, DELETE } = await import('./route.ts');

function postRequest() {
  return new NextRequest('https://pt.example/api/account/share-link', {
    method: 'POST',
    headers: { origin: 'https://pt.example' }
  });
}

describe('/api/account/share-link', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    selectColumns.mockReset();
    selectMaybeSingle.mockReset().mockResolvedValue({ data: null, error: null });
    updatePayload.mockReset();
    updateEq.mockReset();
    updateIs.mockReset().mockResolvedValue({ error: null });
    insertPayload.mockReset().mockResolvedValue({ error: null });
    consumeAuthRateLimit.mockReset().mockResolvedValue(true);

    getApiAuth.mockReset().mockResolvedValue({
      userId: 'user-123',
      isAdmin: false,
      supabase: makeUserSupabase()
    });
    getWritableApiAuth.mockReset().mockResolvedValue({
      ok: true,
      auth: { userId: 'user-123', isAdmin: false, supabase: makeUserSupabase() }
    });
  });

  test('POST creates a 43-char token URL, revokes any live link, and stores only its sha256 hash', async () => {
    const res = await POST(postRequest());
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('private, no-store');

    const body = (await res.json()) as { url: string };
    expect(body.url.startsWith('https://pt.example/s/')).toBe(true);
    const token = body.url.slice('https://pt.example/s/'.length);
    expect(isShareTokenShape(token)).toBe(true);

    expect(consumeAuthRateLimit).toHaveBeenCalledWith(
      expect.any(NextRequest),
      'write',
      'user-123:share-link',
      10,
      3600,
      true
    );

    expect(updatePayload).toHaveBeenCalledWith({
      revoked_at: expect.any(String)
    });
    expect(updateEq).toHaveBeenCalledWith('owner_id', 'user-123');
    expect(updateIs).toHaveBeenCalledWith('revoked_at', null);

    expect(insertPayload).toHaveBeenCalledWith({
      owner_id: 'user-123',
      token_hash: hashShareToken(token)
    });
    const inserted = insertPayload.mock.calls[0][0] as Record<string, unknown>;
    expect(JSON.stringify(inserted)).not.toContain(token);
  });

  test('POST returns 429 when rate limited and does not touch the database', async () => {
    consumeAuthRateLimit.mockResolvedValue(false);

    const res = await POST(postRequest());
    expect(res.status).toBe(429);
    expect(updatePayload).not.toHaveBeenCalled();
    expect(insertPayload).not.toHaveBeenCalled();
  });

  test('POST returns guard response for demo / signed-out / cross-site callers', async () => {
    getWritableApiAuth.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: 'Demo mode is read-only.' }, { status: 403 })
    });

    const res = await POST(postRequest());
    expect(res.status).toBe(403);
    expect(consumeAuthRateLimit).not.toHaveBeenCalled();
    expect(insertPayload).not.toHaveBeenCalled();
  });

  test('POST hides DB error details with a generic 500', async () => {
    insertPayload.mockResolvedValue({ error: { message: 'duplicate key value violates unique' } });

    const res = await POST(postRequest());
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Something went wrong. Try again.' });
    expect(console.error).toHaveBeenCalled();
  });

  test('GET returns live link metadata and never includes token or hash', async () => {
    selectMaybeSingle.mockResolvedValue({
      data: {
        created_at: '2026-11-29T08:00:00.000Z',
        last_viewed_at: '2026-11-29T09:15:00.000Z',
        token_hash: 'deadbeef'.repeat(8),
        token: 'should-never-appear'
      },
      error: null
    });

    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('private, no-store');

    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toEqual({
      active: true,
      createdAt: '2026-11-29T08:00:00.000Z',
      lastViewedAt: '2026-11-29T09:15:00.000Z'
    });
    expect(selectColumns).toHaveBeenCalledWith('created_at, last_viewed_at');
    expect('token' in body).toBe(false);
    expect('token_hash' in body).toBe(false);
    expect('tokenHash' in body).toBe(false);
  });

  test('GET returns inactive status when no live link exists', async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      active: false,
      createdAt: null,
      lastViewedAt: null
    });
  });

  test('GET returns 401 when signed out', async () => {
    getApiAuth.mockResolvedValue(null);

    const res = await GET();
    expect(res.status).toBe(401);
  });

  test('DELETE revokes the caller live link and returns ok', async () => {
    const res = await DELETE();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(updatePayload).toHaveBeenCalledWith({
      revoked_at: expect.any(String)
    });
    expect(updateEq).toHaveBeenCalledWith('owner_id', 'user-123');
    expect(updateIs).toHaveBeenCalledWith('revoked_at', null);
  });

  test('DELETE hides DB error details with a generic 500', async () => {
    updateIs.mockResolvedValue({ error: { message: 'connection terminated' } });

    const res = await DELETE();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Something went wrong. Try again.' });
    expect(console.error).toHaveBeenCalled();
  });
});
