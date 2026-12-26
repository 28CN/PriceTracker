import { NextResponse, type NextRequest } from 'next/server';

import {
  filterOutArchived,
  loadArchivedProductIds,
  unarchiveProductIds
} from '@/lib/archivedProducts';
import { consumeAuthRateLimit } from '@/lib/auth';

import { getItems, getPack, planPackAdd } from '@/lib/catalogue';
import { validateCategoryName } from '@/lib/categoryName';
import { getWritableApiAuth } from '@/lib/demoGuard';
import { escapeLike } from '@/lib/escapeLike';
import { dispatchCrawl } from '@/lib/github/dispatch';
import { isLinkPaused } from '@/lib/pausedShops';
import {
  analysePickAttach,
  planAttachOperations,
  type ExistingProductInput,
  type ShopConflictAction
} from '@/lib/pickAttach';
import { cleanHttpUrl } from '@/lib/productUrl';
import { isValidHttpUrl } from '@/lib/retailer';
import { absoluteUrl } from '@/lib/siteUrl';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import { isUuid } from '@/lib/validate';
import { restoreRemovedLinks } from '@/lib/removedLinks';

export const dynamic = 'force-dynamic';

const MAX_ITEMS = 60;

type TrackBody = {
  itemIds?: unknown;
  retailers?: unknown;
  perItemRetailers?: unknown;
  category?: 'pack' | null;
  categoryId?: unknown;
  categoryName?: unknown;
  packId?: unknown;
  skipPaused?: unknown;
  targetProductId?: unknown;
  shopActions?: unknown;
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

function parseShopActions(
  raw: unknown
): { ok: true; value: Record<string, ShopConflictAction> } | { ok: false; error: string } {
  if (raw === undefined || raw === null) {
    return { ok: true, value: {} };
  }
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Invalid shop actions.' };
  }
  const out: Record<string, ShopConflictAction> = Object.create(null);
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const cleanedKey = key.trim().toLowerCase();
    if (!cleanedKey) continue;
    if (value !== 'replace' && value !== 'keep') {
      return { ok: false, error: 'Choose keep or replace for each matching shop.' };
    }
    out[cleanedKey] = value;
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

async function queueAndDispatchCrawl(userId: string, productIds: string[]) {
  if (productIds.length === 0) return;

  try {
    const admin = createAdminSupabaseClient();
    const jobs = productIds.map((productId) => ({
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
      product_id: productIds[0],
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

    // Never trust URLs from the client: look up every item strictly from catalogue.json.
    const rawItems = getItems(rawIds);

    // Attach-to-existing mode: attach a single catalogue item's non-paused links to an owned product.
    if (body.targetProductId !== undefined && body.targetProductId !== null && body.targetProductId !== '') {
      if (typeof body.targetProductId !== 'string' || !isUuid(body.targetProductId)) {
        return NextResponse.json({ error: 'Product not found.' }, { status: 404 });
      }
      const targetProductId = body.targetProductId;
      const item = rawItems[0];
      if (!item) {
        return NextResponse.json({ error: 'Item not found.' }, { status: 404 });
      }

      const parsedActions = parseShopActions(body.shopActions);
      if (!parsedActions.ok) {
        return NextResponse.json({ error: parsedActions.error }, { status: 400 });
      }

      const [{ data: userProducts, error: productsError }, archivedIds] = await Promise.all([
        supabase
          .from('products')
          .select('id, name')
          .eq('owner_id', userId),
        loadArchivedProductIds(supabase, userId)
      ]);

      if (productsError) {
        return NextResponse.json({ error: 'Could not check your tracked list.' }, { status: 500 });
      }

      const productRows = filterOutArchived(
        (userProducts ?? []) as Array<{ id: string; name: string }>,
        archivedIds
      );
      const targetRow = productRows.find((row) => row.id === targetProductId);
      if (!targetRow) {
        return NextResponse.json({ error: 'Product not found.' }, { status: 404 });
      }

      const { data: rawLinks, error: linksError } = await supabase
        .from('tracked_links')
        .select('id, product_id, retailer, url, is_active, removed_at')
        .in(
          'product_id',
          productRows.map((row) => row.id)
        );

      if (linksError) {
        return NextResponse.json({ error: 'Could not check your tracked list.' }, { status: 500 });
      }

      const linksByProduct = new Map<string, ExistingProductInput['links'][number][]>();
      const rawLinkRows = (rawLinks ?? []) as Array<{
        id: string;
        product_id: string;
        retailer: string | null;
        url: string | null;
        is_active?: boolean | null;
        removed_at?: string | null;
      }>;
      // Removed shop URLs that this attach adds back to the target product are restored with their history.
      const removedOnTarget = rawLinkRows
        .filter((link) => link.removed_at && link.product_id === targetProductId && link.url)
        .map((link) => link.url as string);
      if (removedOnTarget.length > 0) {
        const wanted = new Set(item.links.map((link) => cleanHttpUrl(link.url) || link.url.trim()));
        const toRestore = removedOnTarget.filter((url) => wanted.has(cleanHttpUrl(url) || url.trim()));
        if (toRestore.length > 0) {
          const restored = await restoreRemovedLinks(supabase, targetProductId, toRestore);
          for (const link of rawLinkRows) {
            if (link.url && restored.has(link.url)) {
              link.removed_at = null;
              link.is_active = true;
            }
          }
        }
      }
      for (const link of rawLinkRows) {
        if (!link.url || link.removed_at) continue;
        const entry = {
          id: link.id,
          retailer: link.retailer ?? '',
          url: link.url,
          isActive: link.is_active !== false
        };
        const bucket = linksByProduct.get(link.product_id);
        if (bucket) bucket.push(entry);
        else linksByProduct.set(link.product_id, [entry]);
      }

      const allProducts: ExistingProductInput[] = productRows.map((row) => ({
        id: row.id,
        name: row.name,
        links: linksByProduct.get(row.id) ?? []
      }));
      const targetProduct = allProducts.find((p) => p.id === targetProductId)!;

      const analysis = analysePickAttach({
        pickLinks: item.links,
        targetProduct,
        allProducts
      });
      const ops = planAttachOperations(analysis, parsedActions.value);

      for (const replacement of ops.toReplace) {
        const { error: updateError } = await supabase
          .from('tracked_links')
          .update({
            url: replacement.url,
            retailer: replacement.retailer,
            is_active: true
          })
          .eq('id', replacement.existingLinkId);

        if (updateError) {
          console.error('[catalogue/track] replace link failed:', updateError.message);
          return NextResponse.json({ error: 'Could not update the existing shop link.' }, { status: 500 });
        }

        // Clear stale unread notices for the replaced link, matching PATCH /api/links/[id].
        const { error: noticeError } = await supabase
          .from('crawl_events')
          .update({ is_read: true })
          .eq('link_id', replacement.existingLinkId)
          .eq('is_read', false);
        if (noticeError) {
          console.warn('[catalogue/track] could not clear notices:', noticeError.message);
        }
      }

      if (ops.toAdd.length > 0) {
        const insertRows = ops.toAdd.map((link) => ({
          product_id: targetProductId,
          url: link.url,
          retailer: link.retailer,
          is_active: true
        }));
        const { error: insertError } = await supabase.from('tracked_links').insert(insertRows);
        if (insertError) {
          console.error('[catalogue/track] attach links failed:', insertError.message);
          return NextResponse.json({ error: 'Could not save shop links.' }, { status: 500 });
        }
      }

      if (ops.toAdd.length > 0 || ops.toReplace.length > 0) {
        await queueAndDispatchCrawl(userId, [targetProductId]);
      }

      return NextResponse.json({
        ok: true,
        attached: {
          itemId: item.id,
          productId: targetProductId,
          added: ops.toAdd.length,
          replaced: ops.toReplace.length,
          kept: ops.toKeep.length,
          skippedPaused: analysis.skippedPaused.length,
          alreadyTracked: analysis.alreadyOnTarget.length + analysis.alreadyElsewhere.length
        }
      });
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

    const skipPaused = body.skipPaused === true;
    const items = skipPaused
      ? rawItems.map((item) => ({
          ...item,
          links: item.links.filter((link) => !isLinkPaused(link))
        }))
      : rawItems;

    if (items.length === 0) {
      return NextResponse.json({ added: [], skipped: [] });
    }

    // Optional explicit category override for new product(s): categoryName or categoryId.
    let explicitCategoryMode: 'none' | 'id' | 'name' | 'uncategorised' = 'none';
    let explicitCategoryId: string | null = null;
    let explicitCategoryName: string | null = null;

    if (body.categoryName !== undefined && body.categoryName !== null) {
      const checked = validateCategoryName(body.categoryName);
      if (!checked.ok) {
        return NextResponse.json({ error: checked.error }, { status: 400 });
      }
      explicitCategoryMode = 'name';
      explicitCategoryName = checked.name;
    } else if (body.categoryId !== undefined) {
      if (body.categoryId === null || body.categoryId === '') {
        explicitCategoryMode = 'uncategorised';
      } else if (typeof body.categoryId === 'string') {
        if (!isUuid(body.categoryId)) {
          return NextResponse.json({ error: 'Category not found.' }, { status: 404 });
        }
        const { data: ownedCategory, error: catError } = await supabase
          .from('categories')
          .select('id')
          .eq('id', body.categoryId)
          .eq('owner_id', userId)
          .maybeSingle();
        if (catError) {
          return NextResponse.json({ error: 'Could not verify category.' }, { status: 500 });
        }
        if (!ownedCategory) {
          return NextResponse.json({ error: 'Category not found.' }, { status: 404 });
        }
        explicitCategoryMode = 'id';
        explicitCategoryId = ownedCategory.id;
      } else {
        return NextResponse.json({ error: 'Invalid category.' }, { status: 400 });
      }
    }

    const packId = typeof body.packId === 'string' ? body.packId.trim() : '';
    const requestedPack = packId ? getPack(packId) : undefined;
    const usePackCategory = explicitCategoryMode === 'none' && body.category !== null;

    const allCandidates = candidateUrlsFor(
      items.flatMap((item) => item.links.map((link) => link.url))
    );

    const existingUrls: string[] = [];
    const archivedByUrlKey = new Map<string, string>();
    const removedByUrlKey = new Map<string, string>();
    const archivedUrlsByProduct = new Map<string, Set<string>>();
    if (allCandidates.length > 0) {
      const [{ data: existingRows, error: dupError }, archivedIds] = await Promise.all([
        supabase
          .from('tracked_links')
          .select('url, product_id, removed_at, products!inner(owner_id)')
          .eq('products.owner_id', userId)
          .in('url', allCandidates),
        loadArchivedProductIds(supabase, userId)
      ]);

      if (dupError) {
        return NextResponse.json({ error: 'Could not check your tracked list.' }, { status: 500 });
      }
      for (const row of (existingRows || []) as Array<{ url?: unknown; product_id?: unknown; removed_at?: unknown }>) {
        const url = typeof row.url === 'string' ? row.url : '';
        const pid = typeof row.product_id === 'string' ? row.product_id : '';
        if (!url) continue;
        if (row.removed_at && pid && !archivedIds.has(pid)) {
          const normUrl = cleanHttpUrl(url) || url.trim();
          if (normUrl && !removedByUrlKey.has(normUrl)) removedByUrlKey.set(normUrl, pid);
          continue;
        }
        if (pid && archivedIds.has(pid)) {
          const normUrl = cleanHttpUrl(url) || url.trim();
          if (normUrl && !archivedByUrlKey.has(normUrl)) {
            archivedByUrlKey.set(normUrl, pid);
          }
          const existingSet = archivedUrlsByProduct.get(pid) ?? new Set<string>();
          existingSet.add(normUrl);
          archivedUrlsByProduct.set(pid, existingSet);
        } else {
          existingUrls.push(url);
        }
      }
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
        .ilike('name', escapeLike(categoryName))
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
    const unarchivedSet = new Set<string>();

    for (const entry of plan.toInsert) {
      let categoryId: string | null = null;
      if (explicitCategoryMode === 'id') {
        categoryId = explicitCategoryId;
      } else if (explicitCategoryMode === 'name') {
        categoryId = await resolveCategoryId(explicitCategoryName);
      } else if (explicitCategoryMode === 'uncategorised') {
        categoryId = null;
      } else if (usePackCategory) {
        const categoryName =
          requestedPack?.category || getPack(entry.item.packIds[0] || '')?.category || null;
        categoryId = await resolveCategoryId(categoryName);
      }

      // If this user previously archived the same product, un-archive it instead of creating a duplicate.
      let archivedMatchId: string | null = null;
      for (const link of entry.item.links) {
        const key = cleanHttpUrl(link.url) || link.url.trim();
        const found = archivedByUrlKey.get(key);
        if (found && !unarchivedSet.has(found)) {
          archivedMatchId = found;
          break;
        }
      }

      if (archivedMatchId) {
        const unarchived = await unarchiveProductIds(supabase, userId, [archivedMatchId]);
        if (unarchived) {
          unarchivedSet.add(archivedMatchId);
          if (explicitCategoryMode !== 'none' || usePackCategory) {
            await supabase
              .from('products')
              .update({ category_id: categoryId })
              .eq('id', archivedMatchId)
              .eq('owner_id', userId);
          }
          const alreadyOnArchived = archivedUrlsByProduct.get(archivedMatchId) ?? new Set<string>();
          const missingLinks = entry.links.filter((link) => {
            const key = cleanHttpUrl(link.url) || link.url.trim();
            return !alreadyOnArchived.has(key);
          });
          await restoreRemovedLinks(
            supabase,
            archivedMatchId,
            entry.links.map((link) => link.url)
          );
          if (missingLinks.length > 0) {
            await supabase.from('tracked_links').insert(
              missingLinks.map((link) => ({
                product_id: archivedMatchId,
                url: link.url,
                retailer: link.retailer,
                is_active: true
              }))
            );
          }
          added.push({ itemId: entry.item.id, productId: archivedMatchId });
          continue;
        }
      }

      // Same shop URL was removed from a product earlier: restore that link and its history.
      const removedMatchId = entry.links
        .map((link) => removedByUrlKey.get(cleanHttpUrl(link.url) || link.url.trim()))
        .find((pid): pid is string => Boolean(pid));
      if (removedMatchId) {
        await restoreRemovedLinks(
          supabase,
          removedMatchId,
          entry.links.map((link) => link.url)
        );
        added.push({ itemId: entry.item.id, productId: removedMatchId });
        continue;
      }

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

    if (added.length > 0) {
      await queueAndDispatchCrawl(
        userId,
        added.map((entry) => entry.productId)
      );
    }

    return NextResponse.json({ added, skipped: plan.skipped });
  } catch (error) {
    console.error('[catalogue/track] POST failed:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
  }
}
