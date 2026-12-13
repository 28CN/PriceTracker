import type { SupabaseClient } from '@supabase/supabase-js';

export function isMissingArchivedProductsTable(
  error: { code?: string | null; message?: string | null } | null | undefined
): boolean {
  if (!error) return false;
  if (error.code === '42P01' || error.code === 'PGRST205' || error.code === '42501') return true;
  const msg = error.message ?? '';
  return /archived_products|does not exist|schema cache|permission denied|42P01|PGRST205|42501/i.test(msg);
}

/**
 * Filter out any items whose `id` is in `archivedIds`.
 * Preserves order and returns the original array reference when nothing is archived.
 */
export function filterOutArchived<T extends { id: string }>(
  items: readonly T[],
  archivedIds: ReadonlySet<string>
): T[] {
  if (archivedIds.size === 0) return [...items];
  return items.filter((item) => !archivedIds.has(item.id));
}

/**
 * Loads archived product IDs for the given owner (or all visible archived IDs under RLS).
 * Never throws if the `archived_products` table has not been migrated yet or is unreadable
 * by anon viewers on public watchlists.
 */
export async function loadArchivedProductIds(
  supabase: SupabaseClient,
  ownerId?: string
): Promise<Set<string>> {
  try {
    let query = supabase.from('archived_products').select('product_id');
    if (ownerId) {
      query = query.eq('owner_id', ownerId);
    }
    const { data, error } = await query;

    if (error) {
      if (!isMissingArchivedProductsTable(error)) {
        console.warn('[archived_products] could not load archived products:', error.message);
      }
      return new Set();
    }

    const ids = new Set<string>();
    for (const row of (data ?? []) as Array<{ product_id?: unknown }>) {
      if (typeof row.product_id === 'string' && row.product_id.trim()) {
        ids.add(row.product_id.trim());
      }
    }
    return ids;
  } catch {
    return new Set();
  }
}

/**
 * Check whether a single product is archived.
 * Falls back to `false` if the `archived_products` table is not present yet.
 */
export async function isProductArchived(
  supabase: SupabaseClient,
  productId: string,
  ownerId?: string
): Promise<boolean> {
  try {
    let query = supabase
      .from('archived_products')
      .select('product_id')
      .eq('product_id', productId);
    if (ownerId) {
      query = query.eq('owner_id', ownerId);
    }
    const { data, error } = await query.maybeSingle();

    if (error) {
      if (!isMissingArchivedProductsTable(error)) {
        console.warn('[archived_products] could not check archived state:', error.message);
      }
      return false;
    }

    return Boolean(data && typeof (data as { product_id?: unknown }).product_id === 'string');
  } catch {
    return false;
  }
}

/**
 * Remove one or more products from `archived_products` when the owner explicitly tracks them again.
 * Never throws when the table is missing.
 */
export async function unarchiveProductIds(
  supabase: SupabaseClient,
  ownerId: string,
  productIds: readonly string[]
): Promise<boolean> {
  const uniqueIds = [...new Set(productIds.filter(Boolean))];
  if (uniqueIds.length === 0) return true;

  try {
    const { error } = await supabase
      .from('archived_products')
      .delete()
      .eq('owner_id', ownerId)
      .in('product_id', uniqueIds);

    if (error) {
      if (!isMissingArchivedProductsTable(error)) {
        console.warn('[archived_products] could not unarchive products:', error.message);
        return false;
      }
      return true;
    }
    return true;
  } catch {
    return false;
  }
}
