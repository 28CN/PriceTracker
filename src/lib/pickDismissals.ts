import type { SupabaseClient } from '@supabase/supabase-js';

export const PICK_ITEM_ID_MAX_LENGTH = 200;

export function parseDismissItemId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > PICK_ITEM_ID_MAX_LENGTH) return null;
  return trimmed;
}

export function isMissingPickDismissalsTable(
  error: { code?: string | null; message?: string | null } | null | undefined
): boolean {
  if (!error) return false;
  if (error.code === '42P01' || error.code === 'PGRST205') return true;
  const msg = error.message ?? '';
  return /pick_dismissals|does not exist|schema cache|42P01|PGRST205/i.test(msg);
}

/**
 * Loads the current user's dismissed catalogue item IDs.
 * Never throws when the table does not exist yet (before migration is applied).
 */
export async function loadDismissedPickIds(
  supabase: SupabaseClient,
  userId: string
): Promise<Set<string>> {
  try {
    const { data, error } = await supabase
      .from('pick_dismissals')
      .select('item_id')
      .eq('owner_id', userId);

    if (error) {
      if (!isMissingPickDismissalsTable(error)) {
        console.warn('[pick_dismissals] could not load dismissals:', error.message);
      }
      return new Set();
    }

    const ids = new Set<string>();
    for (const row of (data ?? []) as Array<{ item_id?: unknown }>) {
      if (typeof row.item_id === 'string' && row.item_id.trim()) {
        ids.add(row.item_id.trim());
      }
    }
    return ids;
  } catch {
    return new Set();
  }
}
