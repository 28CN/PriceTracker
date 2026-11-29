import { NextResponse } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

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

const FIND_ID = '11111111-1111-4111-8111-111111111111';

const SAMPLE_FIND = {
  id: FIND_ID,
  follow_key: 'hot wheels premium',
  retailer: 'Target',
  url: 'https://www.target.com.au/p/hot-wheels-premium-car/65532553',
  name: 'Hot Wheels Premium Car Culture Assorted',
  image_url: 'https://assets.target.com.au/65532553.webp',
  price: 8
};

function createFakeSupabase({
  followsKey = true,
  existingUrls = [],
  existingCategory = null
}: {
  followsKey?: boolean;
  existingUrls?: string[];
  existingCategory?: { id: string } | null;
} = {}) {
  const insertedProducts: Array<Record<string, unknown>> = [];
  const insertedLinks: Array<Record<string, unknown>> = [];
  const insertedCategories: Array<Record<string, unknown>> = [];
  let seq = 0;

  const from = (table: string) => {
    const state = { action: 'select' as 'select' | 'insert' };
    const builder: Record<string, unknown> = {};
    for (const op of ['select', 'eq', 'ilike']) {
      builder[op] = () => builder;
    }
    builder.insert = (payload: Record<string, unknown>) => {
      state.action = 'insert';
      if (table === 'products') insertedProducts.push(payload);
      if (table === 'tracked_links') insertedLinks.push(payload);
      if (table === 'categories') insertedCategories.push(payload);
      return builder;
    };
    builder.maybeSingle = async () => {
      if (table === 'deal_brand_prefs') {
        return { data: followsKey ? { brand_key: SAMPLE_FIND.follow_key } : null, error: null };
      }
      if (table === 'categories') {
        return { data: existingCategory, error: null };
      }
      return { data: null, error: null };
    };
    builder.single = async () => {
      seq += 1;
      if (table === 'categories') return { data: { id: `cat-${seq}` }, error: null };
      if (table === 'products') return { data: { id: `prod-${seq}` }, error: null };
      return { data: null, error: null };
    };
    builder.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => {
      if (table === 'tracked_links' && state.action === 'select') {
        return Promise.resolve({
          data: existingUrls.map((url) => ({ url })),
          error: null
        }).then(resolve, reject);
      }
      return Promise.resolve({ data: [], error: null }).then(resolve, reject);
    };
    return builder;
  };

  return { supabase: { from }, insertedProducts, insertedLinks, insertedCategories };
}

function createFakeAdmin(find: Record<string, unknown> | null = SAMPLE_FIND) {
  const jobs: Array<Record<string, unknown>> = [];
  return {
    jobs,
    admin: {
      from: (table: string) => {
        if (table === 'series_finds') {
          const builder: Record<string, unknown> = {};
          builder.select = () => builder;
          builder.eq = () => builder;
          builder.maybeSingle = async () => ({ data: find, error: null });
          return builder;
        }
        return {
          insert: async (rows: Array<Record<string, unknown>>) => {
            if (table === 'crawl_jobs') jobs.push(...rows);
            return { data: rows, error: null };
          }
        };
      }
    }
  };
}

async function post(body: unknown) {
  const { POST } = await import('./route');
  return POST(
    new Request('http://localhost/api/follows/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    })
  );
}

describe('POST /api/follows/track', () => {
  beforeEach(() => {
    getWritableApiAuth.mockReset();
    createAdminSupabaseClient.mockReset();
    dispatchCrawl.mockReset();
    dispatchCrawl.mockResolvedValue({ ok: true });
  });

  it('returns 403 for read-only demo accounts', async () => {
    getWritableApiAuth.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: 'Read-only demo account.' }, { status: 403 })
    });
    const res = await post({ findId: FIND_ID });
    expect(res.status).toBe(403);
  });

  it('rejects invalid findId and ignores any client-supplied url', async () => {
    const db = createFakeSupabase();
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: db.supabase, userId: 'u1', isAdmin: false }
    });
    const res = await post({ findId: 'not-a-uuid', url: 'https://evil.example/' });
    expect(res.status).toBe(400);
  });

  it('returns 403 when user does not follow the find key', async () => {
    const db = createFakeSupabase({ followsKey: false });
    const { admin } = createFakeAdmin();
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: db.supabase, userId: 'u1', isAdmin: false }
    });
    createAdminSupabaseClient.mockReturnValue(admin);

    const res = await post({ findId: FIND_ID });
    expect(res.status).toBe(403);
    expect(db.insertedProducts).toHaveLength(0);
  });

  it('inserts product under Followed category, tracked_link, and queues crawl', async () => {
    const db = createFakeSupabase();
    const { admin, jobs } = createFakeAdmin();
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: db.supabase, userId: 'u1', isAdmin: false }
    });
    createAdminSupabaseClient.mockReturnValue(admin);

    const res = await post({ findId: FIND_ID, url: 'https://evil.example/ignored' });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ ok: true, tracked: true, alreadyTracked: false });
    expect(db.insertedCategories).toEqual([{ name: 'Followed', owner_id: 'u1' }]);
    expect(db.insertedProducts).toHaveLength(1);
    expect(db.insertedLinks).toEqual([
      {
        product_id: body.productId,
        url: SAMPLE_FIND.url,
        retailer: 'Target',
        is_active: true
      }
    ]);
    expect(jobs).toHaveLength(1);
    expect(dispatchCrawl).toHaveBeenCalledTimes(1);
  });

  it('skips insert when URL is already tracked by the user', async () => {
    const db = createFakeSupabase({
      existingUrls: [`${SAMPLE_FIND.url}/?utm_medium=social`],
      existingCategory: { id: 'cat-existing' }
    });
    const { admin, jobs } = createFakeAdmin();
    getWritableApiAuth.mockResolvedValue({
      ok: true,
      auth: { supabase: db.supabase, userId: 'u1', isAdmin: false }
    });
    createAdminSupabaseClient.mockReturnValue(admin);

    const res = await post({ findId: FIND_ID });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ ok: true, tracked: true, alreadyTracked: true });
    expect(db.insertedProducts).toHaveLength(0);
    expect(jobs).toHaveLength(0);
    expect(dispatchCrawl).not.toHaveBeenCalled();
  });
});
