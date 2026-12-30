import {
  FUEL_RETENTION_DAYS,
  FUEL_TYPES,
  addIsoDays,
  fuelWatchRssUrl,
  parseFuelWatchRss,
  shouldSyncFuelSlots,
  type FuelPriceRow,
  type FuelRefreshStateRow,
  type FuelTypeId
} from '@/lib/fuel';
import { buildFuelDailySummaries, type FuelDailySummaryRow } from '@/lib/fuelCycle';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';

export const FUEL_REQUEST_SPACING_MS = 2_000;
const FUEL_FETCH_TIMEOUT_MS = 12_000;
const FUEL_USER_AGENT = 'PriceTracker/1.0 (+https://pricetracker-au.vercel.app; WA FuelWatch RSS)';

export type FuelSyncOutcome = 'started' | 'not_due' | 'failed';

type ValidatorEntry = { etag?: string; last_modified?: string };
type ValidatorMap = Record<string, ValidatorEntry>;

type FuelSyncStore = {
  readState: () => Promise<{ state: FuelRefreshStateRow | null; missingTable?: boolean }>;
  markAttempt: (nowIso: string) => Promise<void>;
  upsertPrices: (rows: Array<FuelPriceRow & { fetched_at: string }>) => Promise<void>;
  upsertDailySummaries?: (rows: FuelDailySummaryRow[]) => Promise<void>;
  pruneOlderThan: (cutoffDay: string) => Promise<void>;
  saveSuccess: (patch: {
    last_ok_at: string;
    last_morning_day?: string;
    last_tomorrow_day?: string;
    etags: ValidatorMap;
  }) => Promise<void>;
};

export type FuelSyncDeps = {
  store: FuelSyncStore;
  fetchRss: (url: string, headers: Record<string, string>) => Promise<{
    status: number;
    text: string;
    etag: string | null;
    lastModified: string | null;
  }>;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
};

function isMissingRelationError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  if (error.code === '42P01' || error.code === 'PGRST205') return true;
  return (
    /fuel_refresh_state|fuel_prices|fuel_daily_summary/i.test(error.message ?? '') &&
    /does not exist|schema cache/i.test(error.message ?? '')
  );
}

function createDefaultStore(): FuelSyncStore {
  return {
    async readState() {
      const supabase = createAdminSupabaseClient();
      const { data, error } = await supabase
        .from('fuel_refresh_state')
        .select('last_attempt_at, last_ok_at, last_morning_day, last_tomorrow_day, etags')
        .eq('id', true)
        .maybeSingle();

      if (error) {
        if (isMissingRelationError(error)) return { state: null, missingTable: true };
        throw new Error(error.message);
      }
      return { state: (data as FuelRefreshStateRow | null) ?? null };
    },

    async markAttempt(nowIso) {
      const supabase = createAdminSupabaseClient();
      const { error } = await supabase
        .from('fuel_refresh_state')
        .upsert({ id: true, last_attempt_at: nowIso, last_dispatch_at: nowIso }, { onConflict: 'id' });
      if (error) throw new Error(error.message);
    },

    async upsertPrices(rows) {
      if (rows.length === 0) return;
      const supabase = createAdminSupabaseClient();
      const chunkSize = 500;
      for (let i = 0; i < rows.length; i += chunkSize) {
        const chunk = rows.slice(i, i + chunkSize);
        const { error } = await supabase
          .from('fuel_prices')
          .upsert(chunk, { onConflict: 'day,fuel_type,station_key' });
        if (error) throw new Error(error.message);
      }
    },

    async upsertDailySummaries(rows) {
      if (rows.length === 0) return;
      const supabase = createAdminSupabaseClient();
      const { error } = await supabase
        .from('fuel_daily_summary')
        .upsert(rows, { onConflict: 'day,fuel_type' });
      if (error) {
        if (isMissingRelationError(error)) {
          console.warn('[fuel] fuel_daily_summary table not found yet; skipping summary upsert');
          return;
        }
        throw new Error(error.message);
      }
    },

    async pruneOlderThan(cutoffDay) {
      // Only prunes rolling 14-day cache in public.fuel_prices; never touches price_history.
      const supabase = createAdminSupabaseClient();
      const { error } = await supabase.from('fuel_prices').delete().lt('day', cutoffDay);
      if (error) throw new Error(error.message);
    },

    async saveSuccess(patch) {
      const supabase = createAdminSupabaseClient();
      const { error } = await supabase
        .from('fuel_refresh_state')
        .upsert({ id: true, ...patch }, { onConflict: 'id' });
      if (error) throw new Error(error.message);
    }
  };
}

const defaultDeps: FuelSyncDeps = {
  store: createDefaultStore(),
  async fetchRss(url, headers) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FUEL_FETCH_TIMEOUT_MS);
    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'User-Agent': FUEL_USER_AGENT,
          Accept: 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.1',
          ...headers
        },
        cache: 'no-store',
        signal: controller.signal
      });
      const text = response.status === 304 ? '' : await response.text();
      return {
        status: response.status,
        text,
        etag: response.headers.get('etag'),
        lastModified: response.headers.get('last-modified')
      };
    } finally {
      clearTimeout(timer);
    }
  },
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now: () => Date.now()
};

/**
 * Polite WA FuelWatch RSS sync: at most 2x/day (morning today + post-2:35 PM
 * AWST tomorrow), conditional GET, 2-second spacing between requests, rolling
 * 14-day retention in public.fuel_prices. Never throws.
 */
export async function syncFuelPricesIfDue(deps: FuelSyncDeps = defaultDeps): Promise<FuelSyncOutcome> {
  try {
    const nowMs = deps.now();
    const nowIso = new Date(nowMs).toISOString();

    const { state, missingTable } = await deps.store.readState();
    if (missingTable) {
      console.warn('[fuel] fuel_refresh_state table not found yet; skipping sync');
      return 'not_due';
    }

    const plan = shouldSyncFuelSlots(state, nowMs);
    if (!plan.fetchToday && !plan.fetchTomorrow) {
      return 'not_due';
    }

    await deps.store.markAttempt(nowIso);

    const daysToFetch: Array<{ param: 'today' | 'tomorrow'; isoDay: string }> = [];
    if (plan.fetchToday) daysToFetch.push({ param: 'today', isoDay: plan.todayDay });
    if (plan.fetchTomorrow) daysToFetch.push({ param: 'tomorrow', isoDay: plan.tomorrowDay });

    const nextEtags: ValidatorMap = { ...(state?.etags ?? {}) };
    const collected: Array<FuelPriceRow & { fetched_at: string }> = [];

    let requestsSent = 0;
    let anyError = false;
    let todayCount = 0;
    let tomorrowCount = 0;
    let todayNotModified = false;
    let tomorrowNotModified = false;

    for (const slot of daysToFetch) {
      for (const fuel of FUEL_TYPES) {
        if (requestsSent > 0) {
          await deps.sleep(FUEL_REQUEST_SPACING_MS);
        }
        requestsSent += 1;

        const key = `${fuel.id}:${slot.param}`;
        const prev = nextEtags[key];
        const reqHeaders: Record<string, string> = {};
        if (prev?.etag) reqHeaders['If-None-Match'] = prev.etag;
        if (prev?.last_modified) reqHeaders['If-Modified-Since'] = prev.last_modified;

        try {
          const res = await deps.fetchRss(fuelWatchRssUrl(fuel.id as FuelTypeId, slot.param), reqHeaders);
          if (res.status === 304) {
            if (slot.param === 'today') todayNotModified = true;
            else tomorrowNotModified = true;
            continue;
          }
          if (res.status < 200 || res.status >= 300) {
            console.warn(`[fuel] RSS ${key} returned HTTP ${res.status}`);
            anyError = true;
            continue;
          }

          if (res.etag || res.lastModified) {
            nextEtags[key] = {
              ...(res.etag ? { etag: res.etag } : {}),
              ...(res.lastModified ? { last_modified: res.lastModified } : {})
            };
          }

          const parsed = parseFuelWatchRss(res.text, fuel.id, slot.isoDay);
          for (const row of parsed) {
            // Only accept tomorrow rows whose date matches tomorrowDay (avoid storing today's fallback if unpublished).
            if (slot.param === 'tomorrow' && row.day !== plan.tomorrowDay) continue;
            collected.push({ ...row, fetched_at: nowIso });
            if (slot.param === 'today') todayCount += 1;
            else tomorrowCount += 1;
          }
        } catch (error) {
          console.warn(
            `[fuel] RSS ${key} failed: ${error instanceof Error ? error.message : 'unknown error'}`
          );
          anyError = true;
        }
      }
    }

    if (collected.length > 0) {
      await deps.store.upsertPrices(collected);
      if (deps.store.upsertDailySummaries) {
        await deps.store.upsertDailySummaries(buildFuelDailySummaries(collected, nowIso));
      }
      await deps.store.pruneOlderThan(addIsoDays(plan.todayDay, -FUEL_RETENTION_DAYS));
    }

    const patch: {
      last_ok_at: string;
      last_morning_day?: string;
      last_tomorrow_day?: string;
      etags: ValidatorMap;
    } = {
      last_ok_at: nowIso,
      etags: nextEtags
    };

    if (plan.fetchToday && (todayCount > 0 || todayNotModified)) {
      patch.last_morning_day = plan.todayDay;
    }
    if (plan.fetchTomorrow && (tomorrowCount > 0 || tomorrowNotModified)) {
      patch.last_tomorrow_day = plan.tomorrowDay;
    }

    if (collected.length > 0 || todayNotModified || tomorrowNotModified) {
      await deps.store.saveSuccess(patch);
      return 'started';
    }

    return anyError ? 'failed' : 'not_due';
  } catch (error) {
    console.warn(`[fuel] sync failed: ${error instanceof Error ? error.message : 'unknown error'}`);
    return 'failed';
  }
}
