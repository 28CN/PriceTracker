import { NextResponse } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const getWritableApiAuth = vi.fn();

vi.mock('@/lib/demoGuard', () => ({
  getWritableApiAuth: () => getWritableApiAuth()
}));

const PROD_ID = '11111111-1111-4111-8111-111111111111';

function createFakeSupabase({
  ownedProduct = { id: PROD_ID } as { id: string } | null,
  productLookupError = null as { code?: string; message: string } | null,
  archivedRow = { product_id: PROD_ID } as { product_id: string } | null,
  archivedLookupError = null as { code?: string; message: string } | null,
  deleteError = null as { code?: string; message: string } | null
} = {}) {
  const deletedCalls: Array<{ table: string; filters: Record<string, unknown> }> = [];
  const updatedTables: string[] = [];

  const from = (table: string) => {
    let action: 'select' | 'delete' | 'update' = 'select';
    const filters: Record<string, unknown> = {};
    const builder: Record<string, unknown> = {};
    builder.select = () => {
      action = 'select';
      return builder;
    };
    builder.delete = () => {
      action = 'delete';
      return builder;
    };
    builder.update = () => {
      action = 'update';
      updatedTables.push(table);
      return builder;
    };
    builder.eq = (col: string, val: unknown) => {
      filters[col] = val;
      return builder;
    };
    builder.in = (col: string, val: unknown) => {
      filters[col] = val;
      return builder;
    };
    builder.maybeSingle = async () => {
      if (table === 'products') {
        return { data: ownedProduct, error: productLookupError };
      }
      if (table === 'archived_products') {
        return { data: archivedRow, error: archivedLookupError };
      }
      return { data: null, error: null };
    };
    builder.then = (resolve: (r: unknown) => unknown, reject: (e: unknown) => unknown) => {
      if (action === 'delete') {
        deletedCalls.push({ table, filters });
        return Promise.resolve({ data: null, error: deleteError }).then(resolve, reject);
      }
      return Promise.resolve({ data: null, error: null }).then(resolve, reject);
    };
    return builder;
  };

  return {
    supabase: { from },
    deletedCalls,
    updatedTables
  };
}

async function restoreProduct(id: string) {
  const { POST } = await import('./route');
  return POST(
    new Request(`http://localhost/api/products/${id}/restore`, {
      method: 'POST'
    }),
    { params: Promise.resolve({ id }) }
  );
}

describe('POST /api/products/[id]/restore', () => {
  beforeEach(() => {
    getWritableApiAuth.mockReset();
  });

  it('deletes only the archived_products row for the owner', async () => {
    const db = createFakeSupabase();
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: db.supabase, userId: 'u1', isAdmin: false }
    });

    const res = await restoreProduct(PROD_ID);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(db.deletedCalls).toEqual([
      { table: 'archived_products', filters: { owner_id: 'u1', product_id: [PROD_ID] } }
    ]);
    expect(db.updatedTables).toEqual([]);
  });

  it('rejects invalid UUIDs with 404', async () => {
    const db = createFakeSupabase();
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: db.supabase, userId: 'u1', isAdmin: false }
    });

    const res = await restoreProduct('not-a-uuid');
    expect(res.status).toBe(404);
    expect(db.deletedCalls).toEqual([]);
  });

  it('rejects unowned or missing products with 404', async () => {
    const db = createFakeSupabase({ ownedProduct: null });
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: db.supabase, userId: 'u1', isAdmin: false }
    });

    const res = await restoreProduct(PROD_ID);
    expect(res.status).toBe(404);
    expect(db.deletedCalls).toEqual([]);
  });

  it('rejects products that are not archived with 404', async () => {
    const db = createFakeSupabase({ archivedRow: null });
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: db.supabase, userId: 'u1', isAdmin: false }
    });

    const res = await restoreProduct(PROD_ID);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'Product is not deleted.' });
    expect(db.deletedCalls).toEqual([]);
  });

  it('blocks demo accounts', async () => {
    getWritableApiAuth.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: 'Read-only demo account.' }, { status: 403 })
    });

    const res = await restoreProduct(PROD_ID);
    expect(res.status).toBe(403);
  });

  it('returns 503 when archived_products table is missing', async () => {
    const db = createFakeSupabase({
      archivedRow: null,
      archivedLookupError: { code: '42P01', message: 'relation "public.archived_products" does not exist' }
    });
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: db.supabase, userId: 'u1', isAdmin: false }
    });

    const res = await restoreProduct(PROD_ID);
    expect(res.status).toBe(503);
    expect(db.deletedCalls).toEqual([]);
  });

  it('returns 500 when unarchiving fails', async () => {
    const db = createFakeSupabase({
      deleteError: { code: 'XX000', message: 'boom' }
    });
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: db.supabase, userId: 'u1', isAdmin: false }
    });

    const res = await restoreProduct(PROD_ID);
    expect(res.status).toBe(500);
  });
});
