import type { SupabaseClient } from '@supabase/supabase-js';

import {
  ACTIVITY_LOOKBACK_DAYS,
  ACTIVITY_WINDOW_DAYS,
  buildActivity,
  MAX_ACTIVITY_ENTRIES,
  type ActivityDailyRow,
  type ActivityEntry,
  type ActivityFind
} from '@/lib/activity';
import { toNumber } from '@/lib/format';
import { fetchProducts } from '@/lib/queries';
import type { ProductView } from '@/lib/types';
import { loadDaily, loadOutOfStockEvents } from '@/lib/watchData';

const DAY_MS = 86_400_000;
const MAX_FOLLOW_PREFS = 100;

type PrefRow = {
  brand_key: string;
  label: string;
};

type FindRow = {
  id: string;
  follow_key: string;
  retailer: string;
  url: string;
  name: string;
  price: number | string | null;
  first_seen_at: string;
};

export type ActivityView = {
  products: ProductView[];
  entries: ActivityEntry[];
};

async function loadRecentFinds(
  db: SupabaseClient,
  userId: string,
  sinceIso: string
): Promise<ActivityFind[]> {
  try {
    const { data: prefData, error: prefError } = await db
      .from('deal_brand_prefs')
      .select('brand_key, label')
      .eq('user_id', userId)
      .eq('state', 'follow')
      .limit(MAX_FOLLOW_PREFS);

    if (prefError || !prefData || prefData.length === 0) {
      return [];
    }

    const prefs = prefData as PrefRow[];
    const labelByKey = new Map(prefs.map((pref) => [pref.brand_key, pref.label]));
    const keys = [...labelByKey.keys()];

    const { data: findsData, error: findsError } = await db
      .from('series_finds')
      .select('id, follow_key, retailer, url, name, price, first_seen_at')
      .in('follow_key', keys)
      .gte('first_seen_at', sinceIso)
      .order('first_seen_at', { ascending: false })
      .limit(MAX_ACTIVITY_ENTRIES);

    if (findsError || !findsData) {
      return [];
    }

    return (findsData as FindRow[]).map((row) => ({
      id: row.id,
      series: labelByKey.get(row.follow_key) ?? row.follow_key,
      title: row.name,
      retailer: row.retailer,
      url: row.url,
      price: toNumber(row.price),
      createdAt: row.first_seen_at
    }));
  } catch {
    return [];
  }
}

/** Everything the Activity page needs for one person, read-only. Never throws. */
export async function loadActivity(
  db: SupabaseClient,
  userId: string,
  now: Date = new Date()
): Promise<ActivityView> {
  try {
    const windowSince = new Date(now.getTime() - ACTIVITY_WINDOW_DAYS * DAY_MS).toISOString();
    const fromDay = new Date(now.getTime() - ACTIVITY_LOOKBACK_DAYS * DAY_MS)
      .toISOString()
      .slice(0, 10);

    const [products, finds] = await Promise.all([
      fetchProducts(db, userId, { includeCheckStates: false }).catch(() => [] as ProductView[]),
      loadRecentFinds(db, userId, windowSince)
    ]);

    const linkIds = products.flatMap((product) => product.links.map((link) => link.id));

    const [rawDaily, lastOutOfStock] =
      linkIds.length > 0
        ? await Promise.all([
            loadDaily(db, linkIds, fromDay).catch(() => []),
            loadOutOfStockEvents(db, linkIds, windowSince).catch(() => new Map<string, string>())
          ])
        : [[], new Map<string, string>()];

    const dailyRows: ActivityDailyRow[] = rawDaily.map((row) => ({
      linkId: row.link_id,
      day: row.day,
      minPrice: Number(row.min_price),
      lastAt: row.last_at
    }));

    const entries = buildActivity(
      {
        products,
        dailyRows,
        finds,
        lastOutOfStock
      },
      now
    );

    return { products, entries };
  } catch {
    return { products: [], entries: [] };
  }
}
