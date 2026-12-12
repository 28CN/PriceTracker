import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const getWritableApiAuth = vi.fn();
const createAdminSupabaseClient = vi.fn();
const dispatchCrawl = vi.fn();

vi.mock('@/lib/demoGuard', () => ({
  getWritableApiAuth: () => getWritableApiAuth()
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminSupabaseClient: () => createAdminSupabaseClient()
}));

vi.mock('@/lib/github/dispatch', () => ({
  dispatchCrawl: (inputs: Record<string, string>) => dispatchCrawl(inputs)
}));

vi.mock('@/lib/catalogue', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/catalogue')>();
  const mockItems = [
    {
      id: 'milk-2l',
      name: 'Dairy Farmers Full Cream Milk 2L',
      packIds: ['dairy'],
      image: 'https://cdn.productimages.coles.com.au/productimages/1.jpg',
      links: [
        { retailer: 'Woolworths', url: 'https://www.woolworths.com.au/shop/productdetails/88436/dairy-farmers', price: 4.7, size: '2L' },
        { retailer: 'Coles', url: 'https://www.coles.com.au/product/dairy-farmers-2l-1234', price: 4.7, size: '2L' }
      ]
    },
    {
      id: 'coles-milk-3l',
      name: 'Coles Full Cream Milk 3L',
      packIds: ['dairy'],
      image: null,
      links: [
        { retailer: 'Coles', url: 'https://www.coles.com.au/product/coles-milk-3l-5678', price: 4.5, size: '3L' }
      ]
    },
    {
      id: 'hosted-milk',
      name: 'A2 Full Cream Milk 2L',
      packIds: ['dairy'],
      image: '/catalogue/hosted-milk.webp',
      links: [
        { retailer: 'Woolworths', url: 'https://www.woolworths.com.au/shop/productdetails/99999/a2-milk', price: 6.5, size: '2L' }
      ]
    }
  ];
  const mockPacks = [
    { id: 'dairy', name: 'Milk & dairy', icon: 'Milk', category: 'Dairy', itemIds: ['milk-2l', 'coles-milk-3l', 'hosted-milk'] }
  ];
  return {
    ...actual,
    getPack: (id: string) => mockPacks.find((p) => p.id === id),
    getItems: (ids: readonly string[]) => {
      const seen = new Set<string>();
      const out = [];
      for (const id of ids) {
        if (seen.has(id)) continue;
        seen.add(id);
        const found = mockItems.find((i) => i.id === id);
        if (found) out.push(found);
      }
      return out;
    }
  };
});

function createFakeSupabase({
  existingUrls = [],
  existingCategory = null,
  userProducts = [],
  userLinks = []
}: {
  existingUrls?: string[];
  existingCategory?: { id: string } | null;
  userProducts?: Array<{ id: string; name: string }>;
  userLinks?: Array<{ id: string; product_id: string; retailer: string; url: string; is_active?: boolean }>;
} = {}) {
  const insertedProducts: Array<Record<string, unknown>> = [];
  const insertedLinks: Array<Record<string, unknown>> = [];
  const updatedLinks: Array<Record<string, unknown>> = [];
  const updatedNotices: Array<Record<string, unknown>> = [];
  const insertedCategories: Array<Record<string, unknown>> = [];
  let seq = 0;

  const from = (table: string) => {
    const state = { action: 'select' as 'select' | 'insert' | 'update', payload: null as unknown };
    const builder: Record<string, unknown> = {};
    for (const op of ['select', 'eq', 'in', 'ilike']) {
      builder[op] = () => builder;
    }
    builder.insert = (payload: unknown) => {
      state.action = 'insert';
      state.payload = payload;
      if (table === 'products') {
        insertedProducts.push(payload as Record<string, unknown>);
      } else if (table === 'tracked_links') {
        const rows = Array.isArray(payload) ? payload : [payload];
        insertedLinks.push(...(rows as Array<Record<string, unknown>>));
      } else if (table === 'categories') {
        insertedCategories.push(payload as Record<string, unknown>);
      }
      return builder;
    };
    builder.update = (payload: unknown) => {
      state.action = 'update';
      state.payload = payload;
      if (table === 'tracked_links') {
        updatedLinks.push(payload as Record<string, unknown>);
      } else if (table === 'crawl_events') {
        updatedNotices.push(payload as Record<string, unknown>);
      }
      return builder;
    };
    builder.maybeSingle = async () => {
      if (table === 'categories') return { data: existingCategory, error: null };
      return { data: null, error: null };
    };
    builder.single = async () => {
      seq += 1;
      if (table === 'categories') return { data: { id: `cat-${seq}` }, error: null };
      if (table === 'products') return { data: { id: `prod-${seq}` }, error: null };
      return { data: null, error: null };
    };
    builder.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => {
      if (table === 'products' && state.action === 'select') {
        return Promise.resolve({ data: userProducts, error: null }).then(resolve, reject);
      }
      if (table === 'tracked_links' && state.action === 'select') {
        if (userLinks.length > 0) {
          return Promise.resolve({ data: userLinks, error: null }).then(resolve, reject);
        }
        return Promise.resolve({
          data: existingUrls.map((url) => ({ url })),
          error: null
        }).then(resolve, reject);
      }
      return Promise.resolve({ data: [], error: null }).then(resolve, reject);
    };
    return builder;
  };

  return {
    supabase: { from },
    insertedProducts,
    insertedLinks,
    updatedLinks,
    updatedNotices,
    insertedCategories
  };
}

function createFakeAdmin() {
  const jobs: Array<Record<string, unknown>> = [];
  return {
    jobs,
    admin: {
      from: (table: string) => ({
        insert: async (rows: Array<Record<string, unknown>>) => {
          if (table === 'crawl_jobs') jobs.push(...rows);
          return { data: rows, error: null };
        }
      })
    }
  };
}

async function post(body: unknown) {
  const { POST } = await import('./route');
  return POST(
    new Request('http://localhost/api/catalogue/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }) as unknown as NextRequest
  );
}

describe('POST /api/catalogue/track', () => {
  beforeEach(() => {
    getWritableApiAuth.mockReset();
    createAdminSupabaseClient.mockReset();
    dispatchCrawl.mockReset();
    dispatchCrawl.mockResolvedValue({ ok: true });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('returns 401 when signed out', async () => {
    getWritableApiAuth.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
    });
    const res = await post({ itemIds: ['milk-2l'] });
    expect(res.status).toBe(401);
  });

  it('returns 403 for the read-only demo account', async () => {
    getWritableApiAuth.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: 'Read-only demo account.' }, { status: 403 })
    });
    const res = await post({ itemIds: ['milk-2l'] });
    expect(res.status).toBe(403);
  });

  it('rejects requests over 60 items', async () => {
    const db = createFakeSupabase();
    getWritableApiAuth.mockResolvedValue({ ok: true, auth: { supabase: db.supabase, userId: 'u1', isAdmin: false } });
    const res = await post({ itemIds: Array.from({ length: 61 }, (_, i) => `item-${i}`) });
    expect(res.status).toBe(400);
  });

  it('ignores unknown item ids and inserts known items with pack category and crawl jobs', async () => {
    const db = createFakeSupabase();
    const { admin, jobs } = createFakeAdmin();
    getWritableApiAuth.mockResolvedValue({ ok: true, auth: { supabase: db.supabase, userId: 'u1', isAdmin: false } });
    createAdminSupabaseClient.mockReturnValue(admin);

    const res = await post({ itemIds: ['milk-2l', 'not-a-real-item'], packId: 'dairy' });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.added).toHaveLength(1);
    expect(body.added[0].itemId).toBe('milk-2l');
    expect(body.skipped).toEqual([]);
    expect(db.insertedCategories).toEqual([{ name: 'Dairy', owner_id: 'u1' }]);
    expect(db.insertedProducts).toHaveLength(1);
    expect(db.insertedLinks).toHaveLength(2);
    expect(jobs).toHaveLength(1);
    expect(dispatchCrawl).toHaveBeenCalledTimes(1);
  });

  it('skips duplicate items already tracked by the user', async () => {
    const db = createFakeSupabase({
      existingUrls: ['https://www.coles.com.au/product/dairy-farmers-2l-1234'],
      existingCategory: { id: 'cat-existing' }
    });
    const { admin } = createFakeAdmin();
    getWritableApiAuth.mockResolvedValue({ ok: true, auth: { supabase: db.supabase, userId: 'u1', isAdmin: false } });
    createAdminSupabaseClient.mockReturnValue(admin);

    const res = await post({ itemIds: ['milk-2l', 'coles-milk-3l'], packId: 'dairy' });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.added.map((a: { itemId: string }) => a.itemId)).toEqual(['coles-milk-3l']);
    expect(body.skipped).toEqual([{ itemId: 'milk-2l', reason: 'tracked' }]);
    expect(db.insertedCategories).toHaveLength(0);
    expect(db.insertedProducts[0].category_id).toBe('cat-existing');
  });

  it('applies retailer filter and skips items with no link at chosen shops', async () => {
    const db = createFakeSupabase({ existingCategory: { id: 'cat-1' } });
    const { admin } = createFakeAdmin();
    getWritableApiAuth.mockResolvedValue({ ok: true, auth: { supabase: db.supabase, userId: 'u1', isAdmin: false } });
    createAdminSupabaseClient.mockReturnValue(admin);

    const res = await post({
      itemIds: ['milk-2l', 'coles-milk-3l'],
      retailers: ['Woolworths'],
      packId: 'dairy'
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.added.map((a: { itemId: string }) => a.itemId)).toEqual(['milk-2l']);
    expect(body.skipped).toEqual([{ itemId: 'coles-milk-3l', reason: 'no_shop' }]);
    expect(db.insertedLinks).toHaveLength(1);
    expect(db.insertedLinks[0].retailer).toBe('Woolworths');
  });

  it('turns local /catalogue/ images into absolute https URLs using siteUrl', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://pricetracker.example');
    const db = createFakeSupabase({ existingCategory: { id: 'cat-1' } });
    const { admin } = createFakeAdmin();
    getWritableApiAuth.mockResolvedValue({ ok: true, auth: { supabase: db.supabase, userId: 'u1', isAdmin: false } });
    createAdminSupabaseClient.mockReturnValue(admin);

    const res = await post({ itemIds: ['hosted-milk'], packId: 'dairy' });
    expect(res.status).toBe(200);
    expect(db.insertedProducts).toHaveLength(1);
    expect(db.insertedProducts[0].image_url).toBe('https://pricetracker.example/catalogue/hosted-milk.webp');
  });

  it('omits image_url for local /catalogue/ images when siteUrl is not https', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', '');
    vi.stubEnv('NEXT_PUBLIC_APP_URL', '');
    vi.stubEnv('APP_URL', '');
    vi.stubEnv('VERCEL_ENV', '');
    vi.stubEnv('VERCEL_URL', '');
    vi.stubEnv('VERCEL_PROJECT_PRODUCTION_URL', '');
    const db = createFakeSupabase({ existingCategory: { id: 'cat-1' } });
    const { admin } = createFakeAdmin();
    getWritableApiAuth.mockResolvedValue({ ok: true, auth: { supabase: db.supabase, userId: 'u1', isAdmin: false } });
    createAdminSupabaseClient.mockReturnValue(admin);

    const res = await post({ itemIds: ['hosted-milk'], packId: 'dairy' });
    expect(res.status).toBe(200);
    expect(db.insertedProducts).toHaveLength(1);
    expect(db.insertedProducts[0]).not.toHaveProperty('image_url');
  });

  it('applies perItemRetailers over retailers and leaves category null when category is null', async () => {
    const db = createFakeSupabase();
    const { admin } = createFakeAdmin();
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: db.supabase, userId: 'u1', isAdmin: false }
    });
    createAdminSupabaseClient.mockReturnValue(admin);

    const res = await post({
      itemIds: ['milk-2l', 'coles-milk-3l'],
      retailers: ['Woolworths', 'Coles'],
      perItemRetailers: {
        'milk-2l': ['Woolworths'],
        'coles-milk-3l': ['Coles']
      },
      category: null
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.added.map((a: { itemId: string }) => a.itemId)).toEqual([
      'milk-2l',
      'coles-milk-3l'
    ]);
    expect(db.insertedCategories).toHaveLength(0);
    expect(db.insertedProducts.every((p) => p.category_id === null)).toBe(true);
    expect(db.insertedLinks).toHaveLength(2);
    expect(db.insertedLinks.map((l) => l.retailer)).toEqual(['Woolworths', 'Coles']);
  });

  it('rejects perItemRetailers with unknown retailers for that item', async () => {
    const db = createFakeSupabase();
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: db.supabase, userId: 'u1', isAdmin: false }
    });

    const res = await post({
      itemIds: ['coles-milk-3l'],
      perItemRetailers: { 'coles-milk-3l': ['Woolworths'] }
    });
    expect(res.status).toBe(400);
    expect(db.insertedProducts).toHaveLength(0);
  });

  it('rejects perItemRetailers with unknown item ids, non-object shape, or >60 entries', async () => {
    const db = createFakeSupabase();
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: db.supabase, userId: 'u1', isAdmin: false }
    });

    const resUnknownItem = await post({
      itemIds: ['milk-2l'],
      perItemRetailers: { 'does-not-exist': ['Coles'] }
    });
    expect(resUnknownItem.status).toBe(400);

    const resArray = await post({
      itemIds: ['milk-2l'],
      perItemRetailers: ['Woolworths']
    });
    expect(resArray.status).toBe(400);

    const resNonString = await post({
      itemIds: ['milk-2l'],
      perItemRetailers: { 'milk-2l': [123] }
    });
    expect(resNonString.status).toBe(400);

    const tooMany: Record<string, string[]> = {};
    for (let i = 0; i < 61; i += 1) {
      tooMany[`item-${i}`] = ['Woolworths'];
    }
    const resTooMany = await post({
      itemIds: ['milk-2l'],
      perItemRetailers: tooMany
    });
    expect(resTooMany.status).toBe(400);
  });

  it('supports explicit categoryName and skipPaused when adding a new product from a pick', async () => {
    const db = createFakeSupabase();
    const { admin } = createFakeAdmin();
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: db.supabase, userId: 'u1', isAdmin: false }
    });
    createAdminSupabaseClient.mockReturnValue(admin);

    const res = await post({
      itemIds: ['milk-2l'],
      categoryName: 'Fridge',
      skipPaused: true
    });
    expect(res.status).toBe(200);
    expect(db.insertedCategories).toEqual([{ name: 'Fridge', owner_id: 'u1' }]);
    expect(db.insertedProducts).toHaveLength(1);
    // Woolworths link is paused and skipped; Coles link is inserted.
    expect(db.insertedLinks).toHaveLength(1);
    expect(db.insertedLinks[0].retailer).toBe('Coles');
  });

  it('attaches pick links to an existing product: skips paused shops, updates conflicts in place on replace, and adds new shops', async () => {
    const prodId = '11111111-1111-4111-8111-111111111111';
    const db = createFakeSupabase({
      userProducts: [{ id: prodId, name: 'My Milk' }],
      userLinks: [
        {
          id: 'lnk-coles-old',
          product_id: prodId,
          retailer: 'Coles',
          url: 'https://www.coles.com.au/product/old-milk-0001',
          is_active: true
        }
      ]
    });
    const { admin } = createFakeAdmin();
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: db.supabase, userId: 'u1', isAdmin: false }
    });
    createAdminSupabaseClient.mockReturnValue(admin);

    // Keep existing Coles link: no insert, no update, Woolworths paused skipped.
    const resKeep = await post({
      itemIds: ['milk-2l'],
      targetProductId: prodId,
      shopActions: { coles: 'keep' }
    });
    expect(resKeep.status).toBe(200);
    const keepBody = await resKeep.json();
    expect(keepBody.attached).toMatchObject({
      productId: prodId,
      added: 0,
      replaced: 0,
      kept: 1,
      skippedPaused: 1
    });
    expect(db.insertedLinks).toHaveLength(0);
    expect(db.updatedLinks).toHaveLength(0);

    // Replace existing Coles link in place (preserves price_history, never duplicates).
    const resReplace = await post({
      itemIds: ['milk-2l'],
      targetProductId: prodId,
      shopActions: { coles: 'replace' }
    });
    expect(resReplace.status).toBe(200);
    const replaceBody = await resReplace.json();
    expect(replaceBody.attached).toMatchObject({
      productId: prodId,
      added: 0,
      replaced: 1,
      kept: 0,
      skippedPaused: 1
    });
    expect(db.insertedLinks).toHaveLength(0);
    expect(db.updatedLinks).toEqual([
      {
        url: 'https://www.coles.com.au/product/dairy-farmers-2l-1234',
        retailer: 'Coles',
        is_active: true
      }
    ]);
    expect(db.updatedNotices).toEqual([{ is_read: true }]);
  });
});
