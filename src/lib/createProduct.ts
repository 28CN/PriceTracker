import type { SupabaseClient } from '@supabase/supabase-js';

import { loadArchivedProductIds, unarchiveProductIds } from '@/lib/archivedProducts';
import { escapeLike } from '@/lib/escapeLike';
import { cleanHttpUrl } from '@/lib/productUrl';
import { detectRetailer, isValidHttpUrl } from '@/lib/retailer';
import { clampText, isUuid } from '@/lib/validate';
import { restoreRemovedLinks } from '@/lib/removedLinks';

export type IncomingProductLink = { url?: string; retailer?: string };

export type CleanedProductLink = { url: string; retailer: string };

export type ProductCreatePayload = {
  name?: unknown;
  categoryId?: unknown;
  newCategoryName?: unknown;
  targetPrice?: unknown;
  links?: unknown;
  imageUrl?: unknown;
};

export type ValidatedProductInput = {
  name: string;
  links: CleanedProductLink[];
  categoryId: string | null;
  newCategoryName: string;
  targetPrice: number | null;
  imageUrl: string | null;
};

export type ProductValidationResult =
  | { ok: true; data: ValidatedProductInput }
  | { ok: false; status: number; error: string; code?: string };

export type ProductCreateResult =
  | { ok: true; productId: string }
  | { ok: false; status: number; error: string; code?: string };

/**
 * Shared validation for creating a product and its shop links.
 * Reused by POST /api/products and POST /api/list/import so URL/SSRF
 * and field limits stay identical.
 */
export function validateProductInput(body: ProductCreatePayload): ProductValidationResult {
  const rawName = typeof body.name === 'string' ? body.name.trim() : '';
  if (!rawName) {
    return { ok: false, status: 400, error: 'Product name is required.' };
  }
  const name = clampText(rawName, 200);
  if (!name) {
    return { ok: false, status: 400, error: 'Product name must be 200 characters or less.' };
  }

  const rawLinks = Array.isArray(body.links) ? (body.links as IncomingProductLink[]) : [];
  if (rawLinks.length > 20) {
    return { ok: false, status: 400, error: 'Add at most 20 links at once.' };
  }

  const cleanedLinks: CleanedProductLink[] = rawLinks
    .map((link) => ({
      url: typeof link?.url === 'string' ? link.url.trim() : '',
      retailer: typeof link?.retailer === 'string' ? link.retailer.trim() : ''
    }))
    .filter((link) => link.url.length > 0);

  const tooLongUrl = cleanedLinks.find((link) => link.url.length > 2048);
  if (tooLongUrl) {
    return { ok: false, status: 400, error: 'Link URL must be 2048 characters or less.' };
  }

  const invalid = cleanedLinks.find((link) => !isValidHttpUrl(link.url));
  if (invalid) {
    return { ok: false, status: 400, error: `Not a valid link: ${invalid.url}` };
  }

  const tooLongRetailer = cleanedLinks.find((link) => link.retailer.length > 80);
  if (tooLongRetailer) {
    return { ok: false, status: 400, error: 'Retailer name must be 80 characters or less.' };
  }

  const categoryId = typeof body.categoryId === 'string' && body.categoryId ? body.categoryId : null;
  const rawNewCategoryName =
    typeof body.newCategoryName === 'string' ? body.newCategoryName.trim() : '';
  if (rawNewCategoryName && !clampText(rawNewCategoryName, 60)) {
    return { ok: false, status: 400, error: 'Category name must be 60 characters or less.' };
  }

  const targetPriceRaw = body.targetPrice;
  const targetPrice =
    targetPriceRaw === null || targetPriceRaw === undefined || targetPriceRaw === ''
      ? null
      : Number(targetPriceRaw);

  if (targetPrice !== null && !Number.isFinite(targetPrice)) {
    return { ok: false, status: 400, error: 'Goal price must be a number.' };
  }
  if (targetPrice !== null && (targetPrice < 0 || targetPrice > 1_000_000)) {
    return {
      ok: false,
      status: 400,
      error: 'Goal price must be between 0 and 1,000,000.'
    };
  }

  const rawImage = typeof body.imageUrl === 'string' ? body.imageUrl.trim() : '';
  if (rawImage.length > 2048) {
    return { ok: false, status: 400, error: 'Image URL must be 2048 characters or less.' };
  }
  const imageUrl =
    rawImage.startsWith('https://') && isValidHttpUrl(rawImage) ? rawImage : null;

  return {
    ok: true,
    data: {
      name,
      links: cleanedLinks,
      categoryId,
      newCategoryName: rawNewCategoryName,
      targetPrice,
      imageUrl
    }
  };
}

/**
 * Shared database creation for a product and its tracked links.
 * Checks duplicate links, resolves/verifies category ownership, inserts
 * into products and tracked_links. Never overwrites or deletes existing rows.
 */
export async function createProductWithLinks(
  supabase: SupabaseClient,
  userId: string,
  input: ValidatedProductInput,
  options?: { verifiedCategoryId?: boolean }
): Promise<ProductCreateResult> {
  let archivedMatchProductId: string | null = null;
  let removedMatchProductId: string | null = null;
  const archivedMatchedUrls = new Set<string>();
  if (input.links.length > 0) {
    const candidates = input.links.flatMap((link) => [link.url, cleanHttpUrl(link.url) || link.url]);
    const [{ data: duplicate }, archivedIds] = await Promise.all([
      supabase
        .from('tracked_links')
        .select('id, product_id, url, removed_at, products!inner(owner_id)')
        .eq('products.owner_id', userId)
        .in('url', candidates)
        .limit(20),
      loadArchivedProductIds(supabase, userId)
    ]);
    const rows = (duplicate ?? []) as Array<{ id?: string; product_id?: string; url?: string; removed_at?: string | null }>;
    const activeDup = rows.find(
      (row) => !row.removed_at && !(row.product_id && archivedIds.has(row.product_id))
    );
    if (activeDup) {
      return {
        ok: false,
        status: 409,
        error: "You're already tracking this.",
        code: 'duplicate'
      };
    }
    const removedDup = rows.find(
      (row) => row.removed_at && row.product_id && !archivedIds.has(row.product_id)
    );
    if (removedDup?.product_id) removedMatchProductId = removedDup.product_id;
    const archivedDup = rows.find((row) => row.product_id && archivedIds.has(row.product_id));
    if (archivedDup?.product_id) {
      archivedMatchProductId = archivedDup.product_id;
      for (const row of rows) {
        if (row.product_id === archivedMatchProductId && row.url) {
          archivedMatchedUrls.add(cleanHttpUrl(row.url) || row.url.trim());
        }
      }
    }
  }

  let categoryId = input.categoryId;

  if (categoryId && !options?.verifiedCategoryId) {
    if (!isUuid(categoryId)) {
      return { ok: false, status: 404, error: 'Category not found.' };
    }
    const { data: ownedCategory } = await supabase
      .from('categories')
      .select('id')
      .eq('id', categoryId)
      .eq('owner_id', userId)
      .maybeSingle();
    if (!ownedCategory) {
      return { ok: false, status: 404, error: 'Category not found.' };
    }
  }

  if (!categoryId && input.newCategoryName) {
    const { data: existing } = await supabase
      .from('categories')
      .select('id')
      .eq('owner_id', userId)
      .ilike('name', escapeLike(input.newCategoryName))
      .maybeSingle();

    if (existing) {
      categoryId = existing.id;
    } else {
      const { data: created, error: categoryError } = await supabase
        .from('categories')
        .insert({ name: input.newCategoryName, owner_id: userId })
        .select('id')
        .single();

      if (categoryError) {
        console.error('[products]', categoryError.message);
        return { ok: false, status: 500, error: 'Something went wrong. Try again.' };
      }
      categoryId = created.id;
    }
  }

  if (removedMatchProductId && !archivedMatchProductId) {
    // The same shop URL was removed from a product earlier: bring that link (and its history) back.
    await restoreRemovedLinks(
      supabase,
      removedMatchProductId,
      input.links.map((link) => link.url)
    );
    return { ok: true, productId: removedMatchProductId };
  }

  if (archivedMatchProductId) {
    const unarchived = await unarchiveProductIds(supabase, userId, [archivedMatchProductId]);
    if (unarchived) {
      const patch: Record<string, unknown> = {
        name: input.name,
        category_id: categoryId,
        target_price: input.targetPrice
      };
      if (input.imageUrl) patch.image_url = input.imageUrl;
      await supabase
        .from('products')
        .update(patch)
        .eq('id', archivedMatchProductId)
        .eq('owner_id', userId);

      const missingLinks = input.links.filter((link) => {
        const key = cleanHttpUrl(link.url) || link.url.trim();
        return !archivedMatchedUrls.has(key);
      });
      if (missingLinks.length > 0) {
        await supabase.from('tracked_links').insert(
          missingLinks.map((link) => ({
            product_id: archivedMatchProductId,
            url: link.url,
            retailer: link.retailer || detectRetailer(link.url) || 'Unknown shop',
            is_active: true
          }))
        );
      }
      await restoreRemovedLinks(
        supabase,
        archivedMatchProductId,
        input.links.map((link) => link.url)
      );
      return { ok: true, productId: archivedMatchProductId };
    }
  }

  const { data: product, error: productError } = await supabase
    .from('products')
    .insert({
      name: input.name,
      category_id: categoryId,
      target_price: input.targetPrice,
      owner_id: userId,
      ...(input.imageUrl ? { image_url: input.imageUrl } : {})
    })
    .select('id')
    .single();

  if (productError) {
    console.error('[products]', productError.message);
    return { ok: false, status: 500, error: 'Something went wrong. Try again.' };
  }

  if (input.links.length > 0) {
    const rows = input.links.map((link) => ({
      product_id: product.id,
      url: link.url,
      retailer: link.retailer || detectRetailer(link.url) || 'Unknown shop',
      is_active: true
    }));

    const { error: linkError } = await supabase.from('tracked_links').insert(rows);
    if (linkError) {
      console.error('[products]', linkError.message);
      return { ok: false, status: 500, error: 'Something went wrong. Try again.' };
    }
  }

  return { ok: true, productId: product.id };
}
