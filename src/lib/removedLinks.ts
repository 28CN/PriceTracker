import type { SupabaseClient } from '@supabase/supabase-js';

import { cleanHttpUrl } from '@/lib/productUrl';

/**
 * Shop links are removed softly: DELETE /api/links/[id] sets tracked_links.removed_at
 * instead of deleting the row, so the link's price_history rows are kept.
 * Removed links are hidden everywhere; adding the same URL to the same product
 * again clears removed_at and brings the history back.
 */

type MaybeError = { code?: string | null; message?: string | null } | null | undefined;

/** True when the removed_at migration has not been applied yet. */
export function isMissingRemovedAt(error: MaybeError): boolean {
  if (!error) return false;
  const msg = error.message ?? '';
  return /removed_at/i.test(msg);
}

export function isRemoved(row: { removed_at?: string | null } | null | undefined): boolean {
  return Boolean(row && row.removed_at);
}

/** Drop softly removed links from a list of rows (rows without the column count as kept). */
export function filterOutRemoved<T extends { removed_at?: string | null }>(rows: readonly T[] | null | undefined): T[] {
  return (rows ?? []).filter((row) => !isRemoved(row));
}

function urlKey(url: string): string {
  return (cleanHttpUrl(url) || url.trim()).replace(/\/$/, '');
}

/**
 * Restore softly removed links of productId whose URL matches one of urls.
 * Returns the set of input URLs that were restored (their history comes back with them).
 * Never throws; if the column is missing nothing is restored.
 */
export async function restoreRemovedLinks(
  supabase: SupabaseClient,
  productId: string,
  urls: readonly string[]
): Promise<Set<string>> {
  const restored = new Set<string>();
  if (urls.length === 0) return restored;
  try {
    const { data, error } = await supabase
      .from('tracked_links')
      .select('id, url, removed_at')
      .eq('product_id', productId)
      .not('removed_at', 'is', null);
    if (error || !data) return restored;

    const removedRows = (data as Array<{ id: string; url: string | null }>).filter((row) => row.url);
    for (const url of urls) {
      const key = urlKey(url);
      const match = removedRows.find((row) => urlKey(row.url as string) === key);
      if (!match) continue;
      const { error: updateError } = await supabase
        .from('tracked_links')
        .update({ removed_at: null, is_active: true })
        .eq('id', match.id);
      if (!updateError) {
        restored.add(url);
        removedRows.splice(removedRows.indexOf(match), 1);
      }
    }
  } catch {
    // ignore: fall back to inserting a new link
  }
  return restored;
}
