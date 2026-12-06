import { dispatchCrawl, type DispatchResult } from '@/lib/github/dispatch';
import { DEALS_WORKFLOW } from '@/lib/dealsRefresh';
import { syncFuelPricesIfDue } from '@/lib/fuelSync';
import { FX_PAIR, fetchLatestAudCny, isFxRefreshDue } from '@/lib/fx';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';

export const PRICES_WORKFLOW = 'crawl-prices.yml';

export type Claim = { deals: boolean; prices: boolean; at: string };
export type Outcome = 'started' | 'not_due' | 'failed';

type Deps = {
  claim: () => Promise<Claim>;
  release: (task: 'prices', at: string) => Promise<void>;
  dispatchDeals: () => Promise<DispatchResult>;
  dispatchPrices: () => Promise<DispatchResult>;
  syncFuel?: () => Promise<Outcome>;
  refreshFx?: () => Promise<Outcome>;
};

export async function refreshFxRateIfDue(
  admin = createAdminSupabaseClient(),
  fetchLatest = fetchLatestAudCny,
  now: Date | number = Date.now()
): Promise<Outcome> {
  try {
    const { data, error } = await admin
      .from('fx_rates')
      .select('fetched_at')
      .eq('pair', FX_PAIR)
      .maybeSingle();

    if (error) {
      console.warn(`[scheduled] fx read failed: ${error.message}`);
      return 'failed';
    }

    const fetchedAt =
      data && typeof (data as { fetched_at?: unknown }).fetched_at === 'string'
        ? (data as { fetched_at: string }).fetched_at
        : null;
    if (!isFxRefreshDue(fetchedAt, now)) {
      return 'not_due';
    }

    const latest = await fetchLatest();
    if (!latest) {
      console.warn('[scheduled] fx upstream fetch failed (ECB and RBA)');
      return 'failed';
    }

    const nowIso = (now instanceof Date ? now : new Date(now)).toISOString();
    const { error: upsertError } = await admin.from('fx_rates').upsert(
      {
        pair: latest.pair,
        rate: latest.rate,
        as_of: latest.asOf,
        source: latest.source,
        fetched_at: nowIso
      },
      { onConflict: 'pair' }
    );

    if (upsertError) {
      console.warn(`[scheduled] fx upsert failed: ${upsertError.message}`);
      return 'failed';
    }

    return 'started';
  } catch (error) {
    console.warn(`[scheduled] fx refresh failed: ${error instanceof Error ? error.message : 'unknown error'}`);
    return 'failed';
  }
}

const defaultDeps: Deps = {
  async claim() {
    const { data, error } = await createAdminSupabaseClient().rpc('claim_scheduled_work');
    if (error) throw new Error(error.message);
    return data as Claim;
  },
  async release(task, at) {
    const { error } = await createAdminSupabaseClient().rpc('release_scheduled_task', {
      p_task: task,
      p_claimed_at: at
    });
    if (error) throw new Error(error.message);
  },
  // The crawler re-checks should_run('schedule'), so a late or doubled tick only fetches when due.
  dispatchDeals: () => dispatchCrawl({ mode: 'schedule' }, { workflowId: DEALS_WORKFLOW }),
  dispatchPrices: () => dispatchCrawl({}, { workflowId: PRICES_WORKFLOW }),
  syncFuel: () => syncFuelPricesIfDue(),
  refreshFx: () => refreshFxRateIfDue()
};

/** One hourly tick: start whatever the database says is due. Never throws. */
export async function runScheduledWork(
  deps: Deps = defaultDeps
): Promise<{ deals: Outcome; prices: Outcome; fuel: Outcome; fx: Outcome }> {
  const fuelRunner = deps.syncFuel ?? (async () => 'not_due' as const);
  let claim: Claim;
  try {
    claim = await deps.claim();
  } catch (error) {
    console.warn(`[scheduled] claim failed: ${error instanceof Error ? error.message : 'unknown error'}`);
    return { deals: 'failed', prices: 'failed', fuel: 'failed', fx: 'not_due' };
  }

  const start = async (due: boolean, dispatch: () => Promise<DispatchResult>, name: string): Promise<Outcome> => {
    if (!due) return 'not_due';
    const result = await dispatch();
    if (result.ok) return 'started';
    console.warn(`[scheduled] ${name} not started: ${result.reason}${result.status ? ` ${result.status}` : ''}`);
    return 'failed';
  };

  const runFx = async (): Promise<Outcome> => {
    if (!deps.refreshFx) return 'not_due';
    try {
      return await deps.refreshFx();
    } catch (error) {
      console.warn(`[scheduled] fx failed: ${error instanceof Error ? error.message : 'unknown error'}`);
      return 'failed';
    }
  };

  const [deals, prices, fuel, fx] = await Promise.all([
    start(claim.deals, deps.dispatchDeals, 'deals'),
    start(claim.prices, deps.dispatchPrices, 'prices'),
    fuelRunner().catch((error) => {
      console.warn(`[scheduled] fuel failed: ${error instanceof Error ? error.message : 'unknown error'}`);
      return 'failed' as const;
    }),
    runFx()
  ]);
  if (prices === 'failed') {
    // Let the next hour (until 05:00 UTC) try again.
    await deps.release('prices', claim.at).catch(() => {});
  }
  return { deals, prices, fuel, fx };
}
