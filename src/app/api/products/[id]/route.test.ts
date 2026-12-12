import { NextResponse } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const getWritableApiAuth = vi.fn();

vi.mock('@/lib/demoGuard', () => ({
  getWritableApiAuth: () => getWritableApiAuth()
}));

const PROD_ID = '11111111-1111-4111-8111-111111111111';
const CAT_ID = '22222222-2222-4222-8222-222222222222';
const NEW_CAT_ID = '33333333-3333-4333-8333-333333333333';

function createFakeSupabase({
  ownedCategory = { id: CAT_ID },
  existingByName = null as { id: string } | null
}: {
  ownedCategory?: { id: string } | null;
  existingByName?: { id: string } | null;
} = {}) {
  let productPatch: Record<string, unknown> | null = null;
  const insertedCategories: Array<Record<string, unknown>> = [];

  const from = (table: string) => {
    let usedIlike = false;
    const builder: Record<string, unknown> = {};
    builder.select = () => builder;
    builder.eq = () => builder;
    builder.ilike = () => {
      usedIlike = true;
      return builder;
    };
    builder.insert = (row: Record<string, unknown>) => {
      if (table === 'categories') insertedCategories.push(row);
      return builder;
    };
    builder.update = (patch: Record<string, unknown>) => {
      if (table === 'products') productPatch = patch;
      return builder;
    };
    builder.maybeSingle = async () => {
      if (table === 'categories') {
        return { data: usedIlike ? existingByName : ownedCategory, error: null };
      }
      return { data: null, error: null };
    };
    builder.single = async () => {
      if (table === 'categories') return { data: { id: NEW_CAT_ID }, error: null };
      return { data: null, error: null };
    };
    builder.then = (resolve: (r: unknown) => unknown, reject: (e: unknown) => unknown) =>
      Promise.resolve({ data: null, error: null }).then(resolve, reject);
    return builder;
  };

  return {
    supabase: { from },
    getProductPatch: () => productPatch,
    insertedCategories
  };
}

async function patchProduct(id: string, body: unknown) {
  const { PATCH } = await import('./route');
  return PATCH(
    new Request(`http://localhost/api/products/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }),
    { params: Promise.resolve({ id }) }
  );
}

describe('PATCH /api/products/[id] category updates', () => {
  beforeEach(() => {
    getWritableApiAuth.mockReset();
  });

  it('moves a product to an owned categoryId or null (Uncategorised)', async () => {
    const db = createFakeSupabase({ ownedCategory: { id: CAT_ID } });
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: db.supabase, userId: 'u1', isAdmin: false }
    });

    const resMove = await patchProduct(PROD_ID, { categoryId: CAT_ID });
    expect(resMove.status).toBe(200);
    expect(db.getProductPatch()).toEqual({ category_id: CAT_ID });

    const resClear = await patchProduct(PROD_ID, { categoryId: null });
    expect(resClear.status).toBe(200);
    expect(db.getProductPatch()).toEqual({ category_id: null });
  });

  it('rejects unowned categoryId with 404', async () => {
    const db = createFakeSupabase({ ownedCategory: null });
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: db.supabase, userId: 'u1', isAdmin: false }
    });

    const res = await patchProduct(PROD_ID, { categoryId: CAT_ID });
    expect(res.status).toBe(404);
  });

  it('creates or finds category when categoryName is provided', async () => {
    const dbCreate = createFakeSupabase({ existingByName: null });
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: dbCreate.supabase, userId: 'u1', isAdmin: false }
    });

    const resCreate = await patchProduct(PROD_ID, { categoryName: 'Diecast Cars' });
    expect(resCreate.status).toBe(200);
    expect(dbCreate.insertedCategories).toEqual([{ name: 'Diecast Cars', owner_id: 'u1' }]);
    expect(dbCreate.getProductPatch()).toEqual({ category_id: NEW_CAT_ID });

    const dbExisting = createFakeSupabase({ existingByName: { id: CAT_ID } });
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: dbExisting.supabase, userId: 'u1', isAdmin: false }
    });
    const resReuse = await patchProduct(PROD_ID, { categoryName: 'toys' });
    expect(resReuse.status).toBe(200);
    expect(dbExisting.insertedCategories).toHaveLength(0);
    expect(dbExisting.getProductPatch()).toEqual({ category_id: CAT_ID });
  });

  it('blocks demo accounts', async () => {
    getWritableApiAuth.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: 'Read-only demo account.' }, { status: 403 })
    });
    const res = await patchProduct(PROD_ID, { categoryId: null });
    expect(res.status).toBe(403);
  });
});
