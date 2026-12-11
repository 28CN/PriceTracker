import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';

import { fetchProducts } from './queries';

function createFakeSupabase() {
  const tablesQueried: string[] = [];

  const supabase = {
    from(table: string) {
      tablesQueried.push(table);
      const result = (() => {
        if (table === 'products') {
          return {
            data: [
              {
                id: 'prod-1',
                name: 'Sample Lego Set',
                target_price: 49,
                category_id: 'cat-1',
                image_url: null,
                categories: { id: 'cat-1', name: 'Toys' }
              }
            ],
            error: null
          };
        }
        if (table === 'tracked_links') {
          return {
            data: [
              {
                id: 'link-1',
                product_id: 'prod-1',
                retailer: 'Kmart',
                url: 'https://www.kmart.com.au/product/1',
                is_active: true,
                stock_status: 'unknown',
                stock_checked_at: null,
                image_url: null,
                image_candidates: null,
                created_at: '2026-12-01T00:00:00Z',
                pack_size: null,
                previous_pack_size: null,
                pack_size_changed_at: null
              }
            ],
            error: null
          };
        }
        if (table === 'crawl_events') {
          return { data: [], error: null };
        }
        if (table === 'crawl_jobs') {
          return { data: [], error: null };
        }
        return { data: [], error: null };
      })();

      const builder = {
        select: () => builder,
        order: () => builder,
        eq: () => builder,
        in: () => builder,
        ilike: () => builder,
        gte: () => builder,
        limit: () => builder,
        then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve)
      };
      return builder;
    },
    rpc: vi.fn(async () => ({
      data: [{ link_id: 'link-1', price: 39, created_at: new Date().toISOString() }],
      error: null
    }))
  } as unknown as SupabaseClient;

  return { supabase, tablesQueried };
}

describe('fetchProducts', () => {
  it('skips crawl_events and crawl_jobs when includeOwnerMetadata is false (public watchlist)', async () => {
    const { supabase, tablesQueried } = createFakeSupabase();

    const products = await fetchProducts(supabase, 'owner-1', { includeOwnerMetadata: false });

    expect(products).toHaveLength(1);
    expect(products[0]?.lowestPrice).toBe(39);
    expect(tablesQueried).not.toContain('crawl_events');
    expect(tablesQueried).not.toContain('crawl_jobs');
  });

  it('queries crawl_events and crawl_jobs by default for owners', async () => {
    const { supabase, tablesQueried } = createFakeSupabase();

    const products = await fetchProducts(supabase, 'owner-1');

    expect(products).toHaveLength(1);
    expect(tablesQueried).toContain('crawl_events');
    expect(tablesQueried).toContain('crawl_jobs');
  });

  it('skips crawl_jobs when includeCheckStates is false (e.g. Price watch)', async () => {
    const { supabase, tablesQueried } = createFakeSupabase();

    const products = await fetchProducts(supabase, 'owner-1', { includeCheckStates: false });

    expect(products).toHaveLength(1);
    expect(tablesQueried).toContain('crawl_events');
    expect(tablesQueried).not.toContain('crawl_jobs');
  });
});
