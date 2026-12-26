import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';

import {
  filterOutArchived,
  isMissingArchivedProductsTable,
  isProductArchived,
  loadArchivedProductIds,
  loadArchivedProducts,
  unarchiveProductIds
} from './archivedProducts';

function makeFakeClient(handler: {
  selectResult?: { data: unknown; error: { code?: string; message: string } | null };
  maybeSingleResult?: { data: unknown; error: { code?: string; message: string } | null };
  deleteResult?: { data: unknown; error: { code?: string; message: string } | null };
}) {
  const calls: Array<{ action: string; filters: Record<string, unknown> }> = [];
  const supabase = {
    from: () => {
      let action = 'select';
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
      builder.eq = (col: string, val: unknown) => {
        filters[col] = val;
        return builder;
      };
      builder.in = (col: string, val: unknown) => {
        filters[col] = val;
        return builder;
      };
      builder.maybeSingle = async () => {
        calls.push({ action: 'maybeSingle', filters });
        return handler.maybeSingleResult ?? { data: null, error: null };
      };
      builder.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => {
        calls.push({ action, filters });
        const result =
          action === 'delete'
            ? (handler.deleteResult ?? { data: null, error: null })
            : (handler.selectResult ?? { data: [], error: null });
        return Promise.resolve(result).then(resolve, reject);
      };
      return builder;
    }
  } as unknown as SupabaseClient;

  return { supabase, calls };
}

describe('isMissingArchivedProductsTable', () => {
  it('recognises missing table, schema cache and permission denied errors', () => {
    expect(isMissingArchivedProductsTable({ code: '42P01', message: 'relation does not exist' })).toBe(true);
    expect(isMissingArchivedProductsTable({ code: 'PGRST205', message: 'Could not find table in schema cache' })).toBe(true);
    expect(isMissingArchivedProductsTable({ code: '42501', message: 'permission denied for table archived_products' })).toBe(true);
    expect(isMissingArchivedProductsTable({ code: '23505', message: 'duplicate key value' })).toBe(false);
    expect(isMissingArchivedProductsTable(null)).toBe(false);
  });
});

describe('filterOutArchived', () => {
  it('removes archived items while preserving order', () => {
    const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    expect(filterOutArchived(items, new Set(['b']))).toEqual([{ id: 'a' }, { id: 'c' }]);
    expect(filterOutArchived(items, new Set())).toEqual(items);
  });
});

describe('loadArchivedProductIds', () => {
  it('returns archived product IDs for the owner', async () => {
    const { supabase, calls } = makeFakeClient({
      selectResult: {
        data: [{ product_id: 'p1' }, { product_id: 'p2' }, { product_id: '' }],
        error: null
      }
    });
    const ids = await loadArchivedProductIds(supabase, 'u1');
    expect([...ids]).toEqual(['p1', 'p2']);
    expect(calls[0].filters).toEqual({ owner_id: 'u1' });
  });

  it('falls back to an empty set when the migration is not applied yet', async () => {
    const { supabase } = makeFakeClient({
      selectResult: {
        data: null,
        error: { code: '42P01', message: 'relation "public.archived_products" does not exist' }
      }
    });
    const ids = await loadArchivedProductIds(supabase, 'u1');
    expect(ids.size).toBe(0);
  });
});

describe('isProductArchived', () => {
  it('returns true when row exists and false when missing or table absent', async () => {
    const found = makeFakeClient({ maybeSingleResult: { data: { product_id: 'p1' }, error: null } });
    expect(await isProductArchived(found.supabase, 'p1', 'u1')).toBe(true);

    const missing = makeFakeClient({ maybeSingleResult: { data: null, error: null } });
    expect(await isProductArchived(missing.supabase, 'p1', 'u1')).toBe(false);

    const noTable = makeFakeClient({
      maybeSingleResult: { data: null, error: { code: 'PGRST205', message: 'schema cache' } }
    });
    expect(await isProductArchived(noTable.supabase, 'p1', 'u1')).toBe(false);
  });
});

describe('unarchiveProductIds', () => {
  it('deletes matching archived_products rows for the owner', async () => {
    const { supabase, calls } = makeFakeClient({ deleteResult: { data: null, error: null } });
    expect(await unarchiveProductIds(supabase, 'u1', ['p1', 'p1', 'p2'])).toBe(true);
    expect(calls).toEqual([{ action: 'delete', filters: { owner_id: 'u1', product_id: ['p1', 'p2'] } }]);
  });
});

describe('loadArchivedProducts', () => {
  it('returns an empty list without querying products when nothing is archived', async () => {
    const queriedTables: string[] = [];
    const supabase = {
      from: (table: string) => {
        queriedTables.push(table);
        const builder: Record<string, unknown> = {};
        builder.select = () => builder;
        builder.eq = () => builder;
        builder.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
          Promise.resolve({ data: [], error: null }).then(resolve, reject);
        return builder;
      }
    } as unknown as SupabaseClient;

    expect(await loadArchivedProducts(supabase, 'u1', [])).toEqual([]);
    expect(queriedTables).toEqual(['archived_products']);
  });

  it('maps archived product details with category names', async () => {
    const supabase = {
      from: (table: string) => {
        const builder: Record<string, unknown> = {};
        builder.select = () => builder;
        builder.eq = () => builder;
        builder.in = () => builder;
        builder.order = () => builder;
        builder.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => {
          const result =
            table === 'archived_products'
              ? { data: [{ product_id: 'p1' }, { product_id: 'p2' }], error: null }
              : {
                  data: [
                    { id: 'p1', name: 'Apples', category_id: 'c1' },
                    { id: 'p2', name: 'Bananas', category_id: null }
                  ],
                  error: null
                };
          return Promise.resolve(result).then(resolve, reject);
        };
        return builder;
      }
    } as unknown as SupabaseClient;

    const result = await loadArchivedProducts(supabase, 'u1', [{ id: 'c1', name: 'Fruit' }]);
    expect(result).toEqual([
      { id: 'p1', name: 'Apples', categoryName: 'Fruit' },
      { id: 'p2', name: 'Bananas', categoryName: null }
    ]);
  });

  it('returns an empty list when the products query fails', async () => {
    const supabase = {
      from: (table: string) => {
        const builder: Record<string, unknown> = {};
        builder.select = () => builder;
        builder.eq = () => builder;
        builder.in = () => builder;
        builder.order = () => builder;
        builder.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => {
          const result =
            table === 'archived_products'
              ? { data: [{ product_id: 'p1' }], error: null }
              : { data: null, error: { message: 'boom' } };
          return Promise.resolve(result).then(resolve, reject);
        };
        return builder;
      }
    } as unknown as SupabaseClient;

    expect(await loadArchivedProducts(supabase, 'u1', [])).toEqual([]);
  });
});
