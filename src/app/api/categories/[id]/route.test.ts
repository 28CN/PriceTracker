import { NextResponse } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const getWritableApiAuth = vi.fn();

vi.mock('@/lib/demoGuard', () => ({
  getWritableApiAuth: () => getWritableApiAuth()
}));

const CAT_ID = '11111111-1111-4111-8111-111111111111';

function createFakeSupabase({
  owned = true,
  conflict = false,
  updatedRow = { id: CAT_ID, name: 'Diecast', is_public: true }
}: {
  owned?: boolean;
  conflict?: boolean;
  updatedRow?: { id: string; name: string; is_public: boolean } | null;
} = {}) {
  let lastUpdate: Record<string, unknown> | null = null;
  let selectStep = 0;

  const from = () => {
    let mode: 'select' | 'update' = 'select';
    const builder: Record<string, unknown> = {};
    builder.select = () => builder;
    builder.eq = () => builder;
    builder.ilike = () => builder;
    builder.neq = () => builder;
    builder.update = (patch: Record<string, unknown>) => {
      mode = 'update';
      lastUpdate = patch;
      return builder;
    };
    builder.maybeSingle = async () => {
      if (mode === 'update') {
        return { data: updatedRow, error: null };
      }
      selectStep += 1;
      if (selectStep === 1) {
        return { data: owned ? { id: CAT_ID } : null, error: null };
      }
      return { data: conflict ? { id: '22222222-2222-4222-8222-222222222222' } : null, error: null };
    };
    return builder;
  };

  return { supabase: { from }, getLastUpdate: () => lastUpdate };
}

async function patchCategory(id: string, body: unknown) {
  const { PATCH } = await import('./route');
  return PATCH(
    new Request(`http://localhost/api/categories/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }),
    { params: Promise.resolve({ id }) }
  );
}

describe('PATCH /api/categories/[id]', () => {
  beforeEach(() => {
    getWritableApiAuth.mockReset();
  });

  it('blocks demo accounts via getWritableApiAuth', async () => {
    getWritableApiAuth.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: 'Read-only demo account.' }, { status: 403 })
    });
    const res = await patchCategory(CAT_ID, { name: 'Diecast' });
    expect(res.status).toBe(403);
  });

  it('renames a category and trims whitespace', async () => {
    const db = createFakeSupabase({ updatedRow: { id: CAT_ID, name: 'Diecast', is_public: true } });
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: db.supabase, userId: 'u1', isAdmin: false }
    });

    const res = await patchCategory(CAT_ID, { name: '  Diecast  ' });
    expect(res.status).toBe(200);
    expect(db.getLastUpdate()).toEqual({ name: 'Diecast' });
    const body = await res.json();
    expect(body).toEqual({
      ok: true,
      category: { id: CAT_ID, name: 'Diecast', isPublic: true }
    });
  });

  it('rejects empty or over-60-character names with 400', async () => {
    const db = createFakeSupabase();
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: db.supabase, userId: 'u1', isAdmin: false }
    });

    expect((await patchCategory(CAT_ID, { name: '   ' })).status).toBe(400);
    expect((await patchCategory(CAT_ID, { name: 'x'.repeat(61) })).status).toBe(400);
  });

  it('returns 409 when another owned category has the same name case-insensitively', async () => {
    const db = createFakeSupabase({ owned: true, conflict: true });
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: db.supabase, userId: 'u1', isAdmin: false }
    });

    const res = await patchCategory(CAT_ID, { name: 'toys' });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'A category with that name already exists.' });
  });

  it('keeps category privacy toggle working', async () => {
    const db = createFakeSupabase({ updatedRow: { id: CAT_ID, name: 'Toys', is_public: false } });
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: db.supabase, userId: 'u1', isAdmin: false }
    });

    const res = await patchCategory(CAT_ID, { isPublic: false });
    expect(res.status).toBe(200);
    expect(db.getLastUpdate()).toEqual({ is_public: false });
  });
});
