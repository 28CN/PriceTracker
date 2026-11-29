import { NextResponse, type NextRequest } from 'next/server';

import { consumeAuthRateLimit } from '@/lib/auth';

import { getItems, getPack, planPackAdd } from '@/lib/catalogue';
import { getWritableApiAuth } from '@/lib/demoGuard';
import { dispatchCrawl } from '@/lib/github/dispatch';
import { cleanHttpUrl } from '@/lib/productUrl';
import { isValidHttpUrl } from '@/lib/retailer';
import { absoluteUrl } from '@/lib/siteUrl';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

const MAX_ITEMS = 60;

type TrackBody = {
  itemIds?: unknown;
  retailers?: unknown;
  perItemRetailers?: unknown;
  category?: 'pack' | null;
  packId?: unknown;
};

const MAX_SHOPS_PER_ITEM = 50;

function parsePerItemRetailers(
  raw: unknown
): { ok: true; value: Record<string, string[]> | undefined } | { ok: false; error: string } {
  if (raw === undefined || raw === null) {
    return { ok: true, value: undefined };
  }
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Invalid shop selection.' };
  }

  const entries = Object.entries(raw as Record<string, unknown>);
  if (entries.length > MAX_ITEMS) {
    return {
      ok: false,
      error: `You can choose shops for at most ${MAX_ITEMS} products at a time.`
    };
  }

  const out: Record<string, string[]> = Object.create(null);

  for (const [rawItemId, rawList] of entries) {
    const itemId = rawItemId.trim();
    if (!itemId || !Array.isArray(rawList) || rawList.length > MAX_SHOPS_PER_ITEM) {
      return { ok: false, error: 'Invalid shop selection.' };
    }

    const item = getItems([itemId])[0];
    if (!item) {
      return { ok: false, error: 'Invalid shop selection.' };
    }

    const knownByLower = new Map(
      item.links.map((link) => [link.retailer.trim().toLowerCase(), link.retailer])
    );
    const chosen: string[] = [];
    const seen = new Set<string>();

    for (const entry of rawList) {
      if (typeof entry !== 'string') {
        return { ok: false, error: 'Invalid shop selection.' };
      }
      const key = entry.trim().toLowerCase();
      const canonical = key ? knownByLower.get(key) : undefined;
      if (!canonical) {
        return { ok: false, error: 'Invalid shop selection.' };
      }
      if (!seen.has(key)) {
        seen.add(key);
        chosen.push(canonical);
      }
    }

    out[itemId] = chosen;
  }

  return { ok: true, value: out };
}

function candidateUrlsFor(urls: string[]): string[] {
  const out = new Set<string>();
  for (const raw of urls) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    out.add(trimmed);
    const cleaned = cleanHttpUrl(trimmed);
    if (cleaned) {
      out.add(cleaned);
      if (!cleaned.endsWith('/')) out.add(`${cleaned}/`);
    }
  }
  return [...out];
}

function resolveProductImageUrl(raw: string | null | undefined): string | null {
  const trimmed = (raw || '').trim();
  if (!trimmed || trimmed.includes('..')) return null;
  const candidate = trimmed.startsWith('/catalogue/') ? absoluteUrl(trimmed) : trimmed;
  return candidate.startsWith('https://') && candidate.length < 2000 && isValidHttpUrl(candidate)
    ? candidate
    : null;
}

export async function POST(request: NextRequest) {
  try {
    const guard = await getWritableApiAuth();
    if (!guard.ok) return guard.response;
    const allowed = await consumeAuthRateLimit(
      request,
      'write',
      `${guard.auth.userId}:catalogue`,
      20,
      3600,
      true
    );
    if (!allowed) {
      return NextResponse.json({ error: 'Too many changes. Try again later.' }, { status: 429 });
    }
    const { supabase, userId } = guard.auth;

    const body = (await request.json().catch(() => ({}))) as TrackBody;
    if (!Array.isArray(body.itemIds)) {
      return NextResponse.json({ error: 'Choose at least one product.' }, { status: 400 });
    }

    const rawIds = body.itemIds
      .filter((id): id is string => typeof id === 'string')
      .map((id) => id.trim())
      .filter(Boolean);

    if (rawIds.length === 0) {
      return NextResponse.json({ error: 'Choose at least one product.' }, { status: 400 });
    }
    if (rawIds.length > MAX_ITEMS) {
      return NextResponse.json(
        { error: `You can add at most ${MAX_ITEMS} products at a time.` },
        { status: 400 }
      );
    }

    const retailers = Array.isArray(body.retailers)
      ? body.retailers
          .filter((r): r is string => typeof r === 'string')
          .map((r) => r.trim())
          .filter(Boolean)
      : undefined;

    const parsedPerItem = parsePerItemRetailers(body.perItemRetailers);
    if (!parsedPerItem.ok) {
      return NextResponse.json({ error: parsedPerItem.error }, { status: 400 });
    }
    const perItemRetailers = parsedPerItem.value;

    const packId = typeof body.packId === 'string' ? body.packId.trim() : '';
    const requestedPack = packId ? getPack(packId) : undefined;
    const usePackCategory = body.category !== null;

    // Never trust URLs from the client: look up every item strictly from catalogue.json.
    const items = getItems(rawIds);
    if (items.length === 0) {
      return NextResponse.json({ added: [], skipped: [] });
    }

    const allCandidates = candidateUrlsFor(
      items.flatMap((item) => item.links.map((link) => link.url))
    );

    let existingUrls: string[] = [];
    if (allCandidates.length > 0) {
      const { data: existingRows, error: dupError } = await supabase
        .from('tracked_links')
        .select('url, products!inner(owner_id)')
        .eq('products.owner_id', userId)
        .in('url', allCandidates);

      if (dupError) {
        return NextResponse.json({ error: 'Could not check your tracked list.' }, { status: 500 });
      }
      existingUrls = ((existingRows || []) as Array<{ url?: unknown }>)
        .map((row) => (typeof row.url === 'string' ? row.url : ''))
        .filter(Boolean);
    }

    const plan = planPackAdd({ items, retailers, perItemRetailers, existingUrls });

    const categoryCache = new Map<string, string | null>();
    async function resolveCategoryId(categoryName: string | null): Promise<string | null> {
      if (!categoryName) return null;
      const cacheKey = categoryName.toLowerCase();
      if (categoryCache.has(cacheKey)) return categoryCache.get(cacheKey) ?? null;

      const { data: existing } = await supabase
        .from('categories')
        .select('id')
        .eq('owner_id', userId)
        .ilike('name', categoryName)
        .maybeSingle();

      if (existing?.id) {
        categoryCache.set(cacheKey, existing.id);
        return existing.id;
      }

      const { data: created, error: createError } = await supabase
        .from('categories')
        .insert({ name: categoryName, owner_id: userId })
        .select('id')
        .single();

      if (createError || !created?.id) {
        throw new Error(createError?.message || 'Could not create category.');
      }

      categoryCache.set(cacheKey, created.id);
      return created.id;
    }

    const added: Array<{ itemId: string; productId: string }> = [];

    for (const entry of plan.toInsert) {
      const categoryName = usePackCategory
        ? requestedPack?.category || getPack(entry.item.packIds[0] || '')?.category || null
        : null;
      const categoryId = await resolveCategoryId(categoryName);

      const imageUrl = resolveProductImageUrl(entry.item.image);

      const { data: product, error: productError } = await supabase
        .from('products')
        .insert({
          name: entry.item.name,
          category_id: categoryId,
          target_price: null,
          owner_id: userId,
          ...(imageUrl ? { image_url: imageUrl } : {})
        })
        .select('id')
        .single();

      if (productError || !product?.id) {
        return NextResponse.json({ error: 'Could not save products.' }, { status: 500 });
      }

      const linkRows = entry.links.map((link) => ({
        product_id: product.id,
        url: link.url,
        retailer: link.retailer,
        is_active: true
      }));

      const { error: linkError } = await supabase.from('tracked_links').insert(linkRows);
      if (linkError) {
        return NextResponse.json({ error: 'Could not save shop links.' }, { status: 500 });
      }

      added.push({ itemId: entry.item.id, productId: product.id });
    }

    // Queue first prices via the existing crawl_jobs + dispatchCrawl mechanism.
    if (added.length > 0) {
      try {
        const admin = createAdminSupabaseClient();
        const jobs = added.map(({ productId }) => ({
          requested_by: userId,
          product_id: productId,
          link_id: null,
          status: 'pending'
        }));
        const { error: jobError } = await admin.from('crawl_jobs').insert(jobs);
        if (jobError && !/crawl_jobs|does not exist|42P01/i.test(jobError.message)) {
          console.warn('[catalogue/track] could not queue crawl_jobs:', jobError.message);
        }
      } catch (error) {
        console.warn(
          '[catalogue/track] crawl_jobs skipped:',
          error instanceof Error ? error.message : String(error)
        );
      }

      try {
        const dispatch = await dispatchCrawl({
          product_id: added[0].productId,
          link_id: '',
          force_refresh: 'true'
        });
        if (!dispatch.ok && dispatch.reason !== 'NOT_CONFIGURED') {
          console.warn(`[catalogue/track] ${dispatch.message}`);
        }
      } catch (error) {
        console.warn(
          '[catalogue/track] dispatch failed:',
          error instanceof Error ? error.message : String(error)
        );
      }
    }

    return NextResponse.json({ added, skipped: plan.skipped });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown server error.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
