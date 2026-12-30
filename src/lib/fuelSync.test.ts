import { describe, expect, it, vi } from 'vitest';

import { FUEL_REQUEST_SPACING_MS, syncFuelPricesIfDue } from './fuelSync';

function makeXml(day: string, price: string) {
  return `<?xml version="1.0" encoding="UTF-8"?><rss><channel><item>
    <price>${price}</price>
    <brand>Vibe</brand>
    <date>${day}</date>
    <trading-name>Vibe Como</trading-name>
    <location>Como</location>
    <address>247 Canning Hwy</address>
    <latitude>-31.9945</latitude>
    <longitude>115.8627</longitude>
  </item></channel></rss>`;
}

describe('syncFuelPricesIfDue', () => {
  it('skips cleanly when fuel_refresh_state table has not been migrated yet', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchRss = vi.fn();
    const outcome = await syncFuelPricesIfDue({
      store: {
        readState: async () => ({ state: null, missingTable: true }),
        markAttempt: vi.fn(),
        upsertPrices: vi.fn(),
        pruneOlderThan: vi.fn(),
        saveSuccess: vi.fn()
      },
      fetchRss,
      sleep: vi.fn(),
      now: () => Date.parse('2026-12-07T06:40:00Z')
    });
    expect(outcome).toBe('not_due');
    expect(fetchRss).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('fetches 4 fuel types with 2s spacing, conditional GET, upserts, and prunes >14 days', async () => {
    const sleep = vi.fn<(ms: number) => Promise<void>>(async () => {});
    const upsertPrices = vi.fn<(rows: unknown[]) => Promise<void>>(async () => {});
    const upsertDailySummaries = vi.fn<(rows: unknown[]) => Promise<void>>(async () => {});
    const pruneOlderThan = vi.fn<(cutoff: string) => Promise<void>>(async () => {});
    const saveSuccess = vi.fn(async () => {});
    const fetchRss = vi.fn<
      (url: string, headers: Record<string, string>) => Promise<{
        status: number;
        text: string;
        etag: string | null;
        lastModified: string | null;
      }>
    >(async (url) => ({
      status: 200,
      text: makeXml('2026-12-08', url.includes('Product=6') ? '209.9' : '189.9'),
      etag: '"v2"',
      lastModified: 'Mon, 07 Dec 2026 06:35:00 GMT'
    }));

    // 14:40 AWST (06:40 UTC): morning already done, tomorrow due
    const outcome = await syncFuelPricesIfDue({
      store: {
        readState: async () => ({
          state: {
            last_attempt_at: '2026-12-06T23:00:00Z',
            last_ok_at: '2026-12-06T23:00:00Z',
            last_morning_day: '2026-12-07',
            last_tomorrow_day: '2026-12-07',
            etags: { '1:tomorrow': { etag: '"v1"' } }
          }
        }),
        markAttempt: vi.fn(async () => {}),
        upsertPrices,
        upsertDailySummaries,
        pruneOlderThan,
        saveSuccess
      },
      fetchRss,
      sleep,
      now: () => Date.parse('2026-12-07T06:40:00Z')
    });

    expect(outcome).toBe('started');
    expect(fetchRss).toHaveBeenCalledTimes(4);
    expect(fetchRss.mock.calls[0][1]).toEqual({ 'If-None-Match': '"v1"' });
    expect(sleep).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledWith(FUEL_REQUEST_SPACING_MS);
    expect(upsertPrices).toHaveBeenCalledTimes(1);
    expect(upsertPrices.mock.calls[0][0]).toHaveLength(4);
    expect(upsertDailySummaries).toHaveBeenCalledTimes(1);
    expect(upsertDailySummaries.mock.calls[0][0]).toHaveLength(4);
    expect(pruneOlderThan).toHaveBeenCalledWith('2026-11-23');
    expect(saveSuccess).toHaveBeenCalledWith(
      expect.objectContaining({
        last_tomorrow_day: '2026-12-08'
      })
    );
  });

  it('returns not_due when both morning and tomorrow slots are already fresh', async () => {
    const fetchRss = vi.fn();
    const outcome = await syncFuelPricesIfDue({
      store: {
        readState: async () => ({
          state: {
            last_attempt_at: '2026-12-07T06:40:00Z',
            last_ok_at: '2026-12-07T06:40:00Z',
            last_morning_day: '2026-12-07',
            last_tomorrow_day: '2026-12-08',
            etags: {}
          }
        }),
        markAttempt: vi.fn(),
        upsertPrices: vi.fn(),
        pruneOlderThan: vi.fn(),
        saveSuccess: vi.fn()
      },
      fetchRss,
      sleep: vi.fn(),
      now: () => Date.parse('2026-12-07T08:00:00Z')
    });

    expect(outcome).toBe('not_due');
    expect(fetchRss).not.toHaveBeenCalled();
  });
});
