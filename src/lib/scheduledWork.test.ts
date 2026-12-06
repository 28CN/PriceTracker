import { describe, expect, it, vi } from 'vitest';

import { refreshFxRateIfDue, runScheduledWork } from './scheduledWork';

const ok = async () => ({ ok: true as const });
const refused = async () => ({ ok: false as const, reason: 'HTTP_ERROR' as const, status: 403, message: 'no' });
const at = '2026-11-30T03:00:00Z';

describe('runScheduledWork', () => {
  it('starts only what the database claimed', async () => {
    const dispatchDeals = vi.fn(ok);
    const dispatchPrices = vi.fn(ok);
    const release = vi.fn(async () => {});
    const refreshFx = vi.fn(async () => 'started' as const);
    const result = await runScheduledWork({
      claim: async () => ({ deals: true, prices: false, at }),
      release,
      dispatchDeals,
      dispatchPrices,
      syncFuel: async () => 'started',
      refreshFx
    });
    expect(result).toEqual({ deals: 'started', prices: 'not_due', fuel: 'started', fx: 'started' });
    expect(dispatchDeals).toHaveBeenCalledTimes(1);
    expect(dispatchPrices).not.toHaveBeenCalled();
    expect(release).not.toHaveBeenCalled();
    expect(refreshFx).toHaveBeenCalledTimes(1);
  });

  it('releases the price claim when GitHub refuses, so the next hour retries', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const release = vi.fn(async () => {});
    const result = await runScheduledWork({
      claim: async () => ({ deals: false, prices: true, at }),
      release,
      dispatchDeals: ok,
      dispatchPrices: refused,
      syncFuel: async () => 'not_due'
    });
    expect(result).toEqual({ deals: 'not_due', prices: 'failed', fuel: 'not_due', fx: 'not_due' });
    expect(release).toHaveBeenCalledWith('prices', at);
  });

  it('never throws when the claim fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const result = await runScheduledWork({
      claim: async () => {
        throw new Error('down');
      },
      release: async () => {},
      dispatchDeals: ok,
      dispatchPrices: ok
    });
    expect(result).toEqual({ deals: 'failed', prices: 'failed', fuel: 'failed', fx: 'not_due' });
  });
});

describe('refreshFxRateIfDue', () => {
  const now = Date.parse('2026-12-06T12:00:00Z');

  it('skips upstream fetch when cached rate was fetched within 20h', async () => {
    const upsert = vi.fn();
    const admin = {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: { fetched_at: '2026-12-06T00:00:00Z' }, error: null })
          })
        }),
        upsert
      })
    };
    const fetchLatest = vi.fn();
    const outcome = await refreshFxRateIfDue(admin as never, fetchLatest, now);
    expect(outcome).toBe('not_due');
    expect(fetchLatest).not.toHaveBeenCalled();
    expect(upsert).not.toHaveBeenCalled();
  });

  it('upserts AUD_CNY when missing or older than 20h', async () => {
    const upsert = vi.fn(async () => ({ error: null }));
    const admin = {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: null })
          })
        }),
        upsert
      })
    };
    const fetchLatest = vi.fn(async () => ({
      pair: 'AUD_CNY' as const,
      rate: 4.6512,
      asOf: '2026-12-06',
      source: 'ECB'
    }));
    const outcome = await refreshFxRateIfDue(admin as never, fetchLatest, now);
    expect(outcome).toBe('started');
    expect(upsert).toHaveBeenCalledWith(
      {
        pair: 'AUD_CNY',
        rate: 4.6512,
        as_of: '2026-12-06',
        source: 'ECB',
        fetched_at: '2026-12-06T12:00:00.000Z'
      },
      { onConflict: 'pair' }
    );
  });

  it('returns failed without throwing when upstream fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const admin = {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: { fetched_at: '2026-12-04T00:00:00Z' }, error: null })
          })
        }),
        upsert: vi.fn()
      })
    };
    const outcome = await refreshFxRateIfDue(admin as never, async () => null, now);
    expect(outcome).toBe('failed');
  });
});
