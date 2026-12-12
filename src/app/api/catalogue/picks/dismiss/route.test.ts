import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const getApiAuth = vi.fn();
const consumeAuthRateLimit = vi.fn();
const getWritableApiAuth = vi.fn();

vi.mock('@/lib/auth', () => ({
  getApiAuth: () => getApiAuth(),
  consumeAuthRateLimit: (...args: unknown[]) => consumeAuthRateLimit(...args)
}));

vi.mock('@/lib/demoGuard', () => ({
  getWritableApiAuth: () => getWritableApiAuth()
}));

function fakeDb(result: { data: unknown; error: unknown }) {
  const calls: Array<{ op: string; args: unknown[] }> = [];
  const from = (table: string) => {
    calls.push({ op: 'from', args: [table] });
    const builder: Record<string, unknown> = {};
    for (const op of ['select', 'eq', 'upsert', 'delete']) {
      builder[op] = (...args: unknown[]) => {
        calls.push({ op, args });
        return builder;
      };
    }
    builder.then = (resolve: (r: unknown) => unknown, reject: (e: unknown) => unknown) =>
      Promise.resolve(result).then(resolve, reject);
    return builder;
  };
  return { supabase: { from }, calls };
}

describe('/api/catalogue/picks/dismiss', () => {
  beforeEach(() => {
    getApiAuth.mockReset();
    consumeAuthRateLimit.mockReset();
    getWritableApiAuth.mockReset();
    consumeAuthRateLimit.mockResolvedValue(true);
  });

  it('GET returns 401 when signed out and dismissed ids when signed in', async () => {
    const { GET } = await import('./route');

    getApiAuth.mockResolvedValue(null);
    const res401 = await GET();
    expect(res401.status).toBe(401);

    const db = fakeDb({ data: [{ item_id: 'item-a' }, { item_id: 'item-b' }], error: null });
    getApiAuth.mockResolvedValue({ supabase: db.supabase, userId: 'u1', isAdmin: false });
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ itemIds: ['item-a', 'item-b'] });
  });

  it('POST validates itemId, blocks demo via getWritableApiAuth, and upserts dismissal', async () => {
    const { POST } = await import('./route');

    getWritableApiAuth.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: 'Read-only demo account.' }, { status: 403 })
    });
    const resDemo = await POST(
      new Request('http://localhost/api/catalogue/picks/dismiss', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ itemId: 'item-a' })
      }) as unknown as NextRequest
    );
    expect(resDemo.status).toBe(403);

    const db = fakeDb({ data: null, error: null });
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: db.supabase, userId: 'u1', isAdmin: false }
    });

    const resBad = await POST(
      new Request('http://localhost/api/catalogue/picks/dismiss', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ itemId: '   ' })
      }) as unknown as NextRequest
    );
    expect(resBad.status).toBe(400);

    const resOk = await POST(
      new Request('http://localhost/api/catalogue/picks/dismiss', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ itemId: 'hot-wheels-5-pack' })
      }) as unknown as NextRequest
    );
    expect(resOk.status).toBe(200);
    expect(await resOk.json()).toEqual({ ok: true, itemId: 'hot-wheels-5-pack', persisted: true });
  });

  it('DELETE restores a dismissed item and tolerates missing table before migration', async () => {
    const { DELETE } = await import('./route');

    const db = fakeDb({
      data: null,
      error: { code: '42P01', message: 'relation "public.pick_dismissals" does not exist' }
    });
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: db.supabase, userId: 'u1', isAdmin: false }
    });

    const res = await DELETE(
      new Request('http://localhost/api/catalogue/picks/dismiss?itemId=hot-wheels-5-pack', {
        method: 'DELETE'
      }) as unknown as NextRequest
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, itemId: 'hot-wheels-5-pack', persisted: false });
  });
});
