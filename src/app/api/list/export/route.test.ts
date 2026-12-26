// GET /api/list/export with auth guard, fetchProducts, and Supabase mocked.
import { beforeEach, describe, expect, test, vi } from 'vitest';

import { LIST_CSV_HEADERS, parseCsv } from '@/lib/listCsv';
import type { ProductView } from '@/lib/types';

const getApiAuth = vi.fn();
const fetchProducts = vi.fn();
const statsSelect = vi.fn();
const statsIn = vi.fn();

vi.mock('@/lib/auth', () => ({
  getApiAuth: () => getApiAuth()
}));

vi.mock('@/lib/queries', () => ({
  fetchProducts: (...args: unknown[]) => fetchProducts(...args)
}));

function makeSupabase() {
  return {
    from: (table: string) => {
      if (table !== 'price_link_stats') {
        throw new Error(`Unexpected table: ${table}`);
      }
      return {
        select: (cols: string) => {
          statsSelect(cols);
          return {
            in: (col: string, ids: string[]) => statsIn(col, ids)
          };
        }
      };
    }
  };
}

const { GET } = await import('./route.ts');

const SAMPLE_PRODUCTS: ProductView[] = [
  {
    id: 'prod-1',
    name: '=SUM(1,2) Tea',
    categoryId: 'cat-1',
    categoryName: 'Pantry',
    targetPrice: 4.5,
    imageUrl: null,
    lowestPrice: 5,
    lowestRetailer: 'Coles',
    links: [
      {
        id: 'link-1',
        retailer: 'Coles',
        url: 'https://www.coles.com.au/product/tea-1',
        isActive: true,
        stockStatus: 'in_stock',
        latestPrice: 5,
        priceStale: false,
        latestAt: '2026-12-06T04:00:00.000Z',
        imageUrl: null,
        imageCandidates: [],
        createdAt: null
      }
    ]
  },
  {
    id: 'prod-2',
    name: 'No Links Product',
    categoryId: null,
    categoryName: null,
    targetPrice: null,
    imageUrl: null,
    lowestPrice: null,
    lowestRetailer: null,
    links: []
  }
];

describe('GET /api/list/export', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    statsSelect.mockReset();
    statsIn.mockReset().mockResolvedValue({
      data: [{ link_id: 'link-1', all_time_low: '3.75', avg_90d: '5.50' }],
      error: null
    });
    fetchProducts.mockReset().mockResolvedValue(SAMPLE_PRODUCTS);
    getApiAuth.mockReset().mockResolvedValue({
      userId: 'user-123',
      isAdmin: false,
      supabase: makeSupabase()
    });
  });

  test('returns 401 when signed out', async () => {
    getApiAuth.mockResolvedValue(null);

    const res = await GET();
    expect(res.status).toBe(401);
    expect(fetchProducts).not.toHaveBeenCalled();
  });

  test('exports UTF-8 BOM CSV with Perth filename, headers, stats, and injection protection', async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/csv; charset=utf-8');
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    expect(res.headers.get('content-disposition')).toMatch(
      /^attachment; filename="pricetracker-list-\d{4}-\d{2}-\d{2}\.csv"$/
    );

    expect(fetchProducts).toHaveBeenCalledWith(expect.anything(), 'user-123', {
      includeCheckStates: false
    });
    expect(statsSelect).toHaveBeenCalledWith('link_id, all_time_low, avg_90d');
    expect(statsIn).toHaveBeenCalledWith('link_id', ['link-1']);

    const bytes = new Uint8Array(await res.arrayBuffer());
    // UTF-8 BOM (EF BB BF) must be present on the wire so Excel opens UTF-8 cleanly.
    expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
    expect(text.startsWith('\uFEFF')).toBe(true);
    expect(text.includes('\r\n')).toBe(true);

    const parsed = parseCsv(text);
    expect(parsed.error).toBeNull();
    expect(parsed.rows).toEqual([
      [...LIST_CSV_HEADERS],
      [
        "'=SUM(1,2) Tea",
        'Pantry',
        '4.50',
        'Coles',
        'https://www.coles.com.au/product/tea-1',
        '5.00',
        '5.50',
        '3.75',
        '2026-12-06'
      ],
      ['No Links Product', '', '', '', '', '', '', '', '']
    ]);
  });

  test('leaves usual and lowest ever blank if price_link_stats query fails', async () => {
    statsIn.mockResolvedValue({ data: null, error: { message: 'view unavailable' } });

    const res = await GET();
    expect(res.status).toBe(200);

    const parsed = parseCsv(await res.text());
    expect(parsed.rows[1][6]).toBe('');
    expect(parsed.rows[1][7]).toBe('');
  });

  test('hides unexpected errors behind generic 500', async () => {
    fetchProducts.mockRejectedValue(new Error('db connection dropped'));

    const res = await GET();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Something went wrong. Try again.' });
  });
});
