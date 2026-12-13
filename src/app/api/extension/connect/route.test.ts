import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const getWritableApiAuth = vi.fn();
const consumeAuthRateLimit = vi.fn();
const createAdminSupabaseClient = vi.fn();

vi.mock('@/lib/demoGuard', () => ({ getWritableApiAuth: () => getWritableApiAuth() }));
vi.mock('@/lib/auth', () => ({
  consumeAuthRateLimit: (...args: unknown[]) => consumeAuthRateLimit(...args)
}));
vi.mock('@/lib/supabase/admin', () => ({
  createAdminSupabaseClient: () => createAdminSupabaseClient()
}));

const { POST } = await import('./route');

function makeRequest(body?: Record<string, unknown>, query = '') {
  return new NextRequest(`https://pricetracker-au.vercel.app/api/extension/connect${query}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined
  });
}

describe('POST /api/extension/connect', () => {
  beforeEach(() => {
    getWritableApiAuth.mockReset();
    consumeAuthRateLimit.mockReset().mockResolvedValue(true);
    createAdminSupabaseClient.mockReset();
  });

  it('returns guard response when signed out or demo', async () => {
    getWritableApiAuth.mockResolvedValue({
      ok: false,
      response: new Response(JSON.stringify({ error: 'Sign in required.' }), { status: 401 })
    });
    const res = await POST(makeRequest());
    expect(res.status).toBe(401);
  });

  it('mints a ptx_ token, stores only its sha256 hash, and evicts oldest beyond 10', async () => {
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: {}, userId: 'u1', isAdmin: false }
    });

    const existingTen = Array.from({ length: 10 }, (_, i) => ({
      id: `tok-${i + 1}`,
      label: 'extension',
      created_at: `2026-12-01T00:0${i}:00Z`
    }));
    const revokedIds: string[] = [];
    const insertedRows: Array<Record<string, unknown>> = [];

    createAdminSupabaseClient.mockReturnValue({
      from(table: string) {
        if (table === 'extension_tokens') {
          return {
            select() {
              return {
                eq() {
                  return {
                    is() {
                      return {
                        gt() {
                          return {
                            order: async () => ({ data: existingTen, error: null })
                          };
                        }
                      };
                    }
                  };
                }
              };
            },
            update() {
              return {
                eq() {
                  return {
                    in(_col: string, ids: string[]) {
                      revokedIds.push(...ids);
                      return Promise.resolve({ error: null });
                    }
                  };
                }
              };
            },
            insert(row: Record<string, unknown>) {
              insertedRows.push(row);
              return Promise.resolve({ error: null });
            }
          };
        }
        if (table === 'profiles') {
          return {
            select() {
              return {
                eq() {
                  return {
                    maybeSingle: async () => ({ data: { username: 'alice' }, error: null })
                  };
                }
              };
            }
          };
        }
        throw new Error(`unexpected table ${table}`);
      }
    });

    const res = await POST(makeRequest({ label: 'Chrome extension' }));
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('private, no-store');

    const json = (await res.json()) as { ok: boolean; token: string; username: string; label: string };
    expect(json.ok).toBe(true);
    expect(json.token).toMatch(/^ptx_[A-Za-z0-9_-]{43}$/);
    expect(json.username).toBe('alice');
    expect(json.label).toBe('Chrome extension');

    expect(revokedIds).toEqual(['tok-1']);
    expect(insertedRows).toHaveLength(1);
    expect(insertedRows[0].owner_id).toBe('u1');
    expect(insertedRows[0].token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(insertedRows[0].token_hash).not.toBe(json.token);
  });
});
