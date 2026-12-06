// Read-only loader for active weekend trip runs.
// Uses the caller's Supabase client (authenticated RLS or admin for /s/[token]).
import {
  assembleTripRuns,
  type TripRun,
  type TripRunItemRow,
  type TripRunRow
} from '@/lib/tripRun';

export const TRIP_RUN_COLUMNS = 'id, shop_group, status, created_at, updated_at';
export const TRIP_RUN_ITEM_COLUMNS =
  'trip_id, product_id, shop_key, checked_at, checked_by_label';

type QueryResult<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

type TripRunsReader = {
  from: (table: 'trip_runs' | 'trip_run_items') => {
    select: (columns: string) => {
      eq: (column: string, value: string) => {
        eq: (column: string, value: string) => {
          order: (column: string, options: { ascending: boolean }) => QueryResult<TripRunRow>;
        };
      };
      in: (column: string, values: string[]) => QueryResult<TripRunItemRow>;
    };
  };
};

/**
 * Load active trip runs (and their items) for one owner.
 * Gracefully returns [] if the table is not yet migrated or on read error.
 */
export async function loadActiveTripRuns(db: unknown, ownerId: string): Promise<TripRun[]> {
  try {
    const client = db as TripRunsReader;
    const { data: runs, error: runsError } = await client
      .from('trip_runs')
      .select(TRIP_RUN_COLUMNS)
      .eq('owner_id', ownerId)
      .eq('status', 'active')
      .order('updated_at', { ascending: false });

    if (runsError || !Array.isArray(runs) || runs.length === 0) return [];

    const tripIds = runs.map((run) => run.id);
    const { data: items, error: itemsError } = await client
      .from('trip_run_items')
      .select(TRIP_RUN_ITEM_COLUMNS)
      .in('trip_id', tripIds);

    if (itemsError || !Array.isArray(items)) return [];

    return assembleTripRuns(runs, items);
  } catch {
    return [];
  }
}
