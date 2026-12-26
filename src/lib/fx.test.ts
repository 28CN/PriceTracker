import { describe, expect, it, vi } from 'vitest';

import {
  CURRENCY_PREFERENCE_KEY,
  CURRENCY_STORAGE_KEY,
  FRANKFURTER_AUD_CNY_URL,
  FX_MEMORY_CACHE_TTL_MS,
  FX_PAIR,
  RBA_RSS_EXCHANGE_RATES_URL,
  clearFxRateCache,
  convertAudToRmb,
  fetchCachedFxRate,
  fetchLatestAudCny,
  formatDisplayMoney,
  formatFxInfoTip,
  formatRmbAmount,
  isDisplayCurrency,
  isFxRateStale,
  isFxRefreshDue,
  isValidAudCnyRate,
  isValidIsoDate,
  parseCurrencyPreference,
  parseDisplayCurrency,
  parseFrankfurterAudCny,
  parseRbaRssAudCny
} from './fx';

const SAMPLE_RBA_RSS = `<?xml version="1.0" encoding="utf-8"?>
<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"
  xmlns:dc="http://purl.org/dc/elements/1.1/"
  xmlns:cb="http://www.cbwiki.net/wiki/index.php/Specification_1.2/">
  <item>
    <title>AU: 0.6512 USD = 1 AUD 2026-12-06 RBA</title>
    <dc:date>2026-12-06T16:00:00+11:00</dc:date>
    <cb:baseCurrency>AUD</cb:baseCurrency>
    <cb:targetCurrency>USD</cb:targetCurrency>
    <cb:value decimals="4">0.6512</cb:value>
  </item>
  <item>
    <title>AU: 4.6512 CNY = 1 AUD 2026-12-06 RBA</title>
    <dc:date>2026-12-06T16:00:00+11:00</dc:date>
    <cb:baseCurrency>AUD</cb:baseCurrency>
    <cb:targetCurrency>CNY</cb:targetCurrency>
    <cb:value decimals="4">4.6512</cb:value>
  </item>
</rdf:RDF>`;

describe('fx helpers and validation', () => {
  it('exports expected constants', () => {
    expect(FX_PAIR).toBe('AUD_CNY');
    expect(CURRENCY_PREFERENCE_KEY).toBe('currency');
    expect(CURRENCY_STORAGE_KEY).toBe('pt_currency');
  });

  it('validates and parses display currency preferences', () => {
    expect(isDisplayCurrency('AUD')).toBe(true);
    expect(isDisplayCurrency('RMB')).toBe(true);
    expect(isDisplayCurrency('USD')).toBe(false);
    expect(isDisplayCurrency(null)).toBe(false);

    expect(parseDisplayCurrency('RMB')).toBe('RMB');
    expect(parseDisplayCurrency('AUD')).toBe('AUD');
    expect(parseDisplayCurrency('CNY')).toBe('AUD');

    expect(parseCurrencyPreference('RMB')).toBe('RMB');
    expect(parseCurrencyPreference({ currency: 'AUD' })).toBe('AUD');
    expect(parseCurrencyPreference({ currency: 'EUR' })).toBeNull();
    expect(parseCurrencyPreference(['RMB'])).toBeNull();
    expect(parseCurrencyPreference(null)).toBeNull();
  });

  it('enforces strict bounds on AUD/CNY rates and ISO dates', () => {
    expect(isValidAudCnyRate(4.65)).toBe(true);
    expect(isValidAudCnyRate(2)).toBe(true);
    expect(isValidAudCnyRate(10)).toBe(true);
    expect(isValidAudCnyRate(0)).toBe(false);
    expect(isValidAudCnyRate(-4.65)).toBe(false);
    expect(isValidAudCnyRate(1.5)).toBe(false);
    expect(isValidAudCnyRate(12)).toBe(false);
    expect(isValidAudCnyRate(Number.NaN)).toBe(false);
    expect(isValidAudCnyRate(Number.POSITIVE_INFINITY)).toBe(false);
    expect(isValidAudCnyRate('4.65')).toBe(false);

    expect(isValidIsoDate('2026-12-06')).toBe(true);
    expect(isValidIsoDate('2026-02-29')).toBe(false);
    expect(isValidIsoDate('2024-02-29')).toBe(true);
    expect(isValidIsoDate('not-a-date')).toBe(false);
  });

  it('detects refresh due (>20h) and stale rates (>7d)', () => {
    const now = Date.parse('2026-12-06T12:00:00Z');
    expect(isFxRefreshDue(null, now)).toBe(true);
    expect(isFxRefreshDue('2026-12-05T17:00:00Z', now)).toBe(false); // 19h ago
    expect(isFxRefreshDue('2026-12-05T15:00:00Z', now)).toBe(true); // 21h ago

    expect(isFxRateStale('2026-12-04', now)).toBe(false);
    expect(isFxRateStale('2026-11-28', now)).toBe(true);
    expect(isFxRateStale(null, now)).toBe(true);
  });
});

describe('upstream rate parsers and fetch fallback', () => {
  it('parses valid Frankfurter/ECB JSON and rejects out-of-bounds payloads', () => {
    expect(
      parseFrankfurterAudCny({
        amount: 1,
        base: 'AUD',
        date: '2026-12-06',
        rates: { CNY: 4.6512345 }
      })
    ).toEqual({
      pair: 'AUD_CNY',
      rate: 4.651235,
      asOf: '2026-12-06',
      source: 'ECB'
    });

    expect(
      parseFrankfurterAudCny({
        base: 'USD',
        date: '2026-12-06',
        rates: { CNY: 7.2 }
      })
    ).toBeNull();

    expect(
      parseFrankfurterAudCny({
        base: 'AUD',
        date: '2026-12-06',
        rates: { CNY: 0.21 }
      })
    ).toBeNull();
  });

  it('parses valid RBA RSS XML and rejects malformed feeds', () => {
    expect(parseRbaRssAudCny(SAMPLE_RBA_RSS)).toEqual({
      pair: 'AUD_CNY',
      rate: 4.6512,
      asOf: '2026-12-06',
      source: 'RBA'
    });

    expect(parseRbaRssAudCny('<rss><item><cb:targetCurrency>USD</cb:targetCurrency></item></rss>')).toBeNull();
  });

  it('uses Frankfurter first and falls back to RBA when Frankfurter fails', async () => {
    const fetchMock = vi.fn<typeof fetch>(async (url) => {
      if (url === FRANKFURTER_AUD_CNY_URL) {
        return new Response(
          JSON.stringify({ amount: 1, base: 'AUD', date: '2026-12-06', rates: { CNY: 4.72 } }),
          { status: 200 }
        );
      }
      return new Response('unexpected', { status: 500 });
    });

    const primary = await fetchLatestAudCny(fetchMock);
    expect(primary).toEqual({ pair: 'AUD_CNY', rate: 4.72, asOf: '2026-12-06', source: 'ECB' });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const fallbackMock = vi.fn<typeof fetch>(async (url) => {
      if (url === FRANKFURTER_AUD_CNY_URL) {
        return new Response('down', { status: 503 });
      }
      if (url === RBA_RSS_EXCHANGE_RATES_URL) {
        return new Response(SAMPLE_RBA_RSS, { status: 200 });
      }
      return new Response('not found', { status: 404 });
    });

    const fallback = await fetchLatestAudCny(fallbackMock);
    expect(fallback).toEqual({ pair: 'AUD_CNY', rate: 4.6512, asOf: '2026-12-06', source: 'RBA' });
    expect(fallbackMock).toHaveBeenCalledTimes(2);
  });

  it('returns null without throwing when both upstreams fail', async () => {
    const failingFetch = vi.fn<typeof fetch>(async () => {
      throw new Error('network down');
    });
    expect(await fetchLatestAudCny(failingFetch)).toBeNull();
  });
});

describe('conversion and display formatting', () => {
  it('converts AUD to RMB and rejects invalid rates or amounts', () => {
    expect(convertAudToRmb(100, 4.65)).toBeCloseTo(465, 5);
    expect(convertAudToRmb(100, 0)).toBeNull();
    expect(convertAudToRmb(Number.NaN, 4.65)).toBeNull();
  });

  it('formats RMB cleanly for whole, small, large, and zero amounts', () => {
    expect(formatRmbAmount(0)).toBe('≈ ¥0');
    expect(formatRmbAmount(4.65)).toBe('≈ ¥4.7');
    expect(formatRmbAmount(123.4)).toBe('≈ ¥123');
    expect(formatRmbAmount(1395.2)).toBe('≈ ¥1,395');
  });

  it('formats display money in AUD or approximate RMB and degrades gracefully when rate is absent', () => {
    expect(formatDisplayMoney(26.45, 'AUD', 4.65)).toBe('$26.45');
    expect(formatDisplayMoney(26.45, 'RMB', 4.65)).toBe('≈ ¥123');
    expect(formatDisplayMoney(2, 'RMB', 4.65)).toBe('≈ ¥9.3');
    expect(formatDisplayMoney(26.45, 'RMB', null)).toBe('$26.45');
    expect(formatDisplayMoney(26.45, 'RMB', 999)).toBe('$26.45');
    expect(formatDisplayMoney(null, 'RMB', 4.65)).toBe('--');
  });

  it('formats accessible InfoTip copy including stale warning and fallback', () => {
    const now = Date.parse('2026-12-06T12:00:00Z');
    expect(
      formatFxInfoTip(
        { pair: 'AUD_CNY', rate: 4.6512, asOf: '2026-12-05', source: 'ECB', fetchedAt: '2026-12-06T00:00:00Z' },
        now
      )
    ).toBe('ECB rate · 1 AUD ≈ ¥4.65 · updated 5 Dec 2026 · approx. only');

    expect(
      formatFxInfoTip(
        { pair: 'AUD_CNY', rate: 4.6512, asOf: '2026-11-20', source: 'ECB', fetchedAt: '2026-11-20T00:00:00Z' },
        now
      )
    ).toBe('ECB rate · 1 AUD ≈ ¥4.65 · updated 20 Nov 2026 · approx. only · rate may be out of date');

    expect(formatFxInfoTip(null, now)).toBe('Exchange rate unavailable · showing AUD.');
  });
});

describe('fetchCachedFxRate', () => {
  it('reuses a valid rate within TTL, expires after TTL, and never caches errors', async () => {
    clearFxRateCache();
    let calls = 0;
    let shouldFail = true;
    const supabase = {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => {
              calls += 1;
              if (shouldFail) return { data: null, error: { message: 'temporary error' } };
              return {
                data: {
                  pair: 'AUD_CNY',
                  rate: '4.68',
                  as_of: '2026-12-26',
                  source: 'ECB',
                  fetched_at: '2026-12-26T00:00:00Z'
                },
                error: null
              };
            }
          })
        })
      })
    } as unknown as Parameters<typeof fetchCachedFxRate>[0];

    const t0 = Date.parse('2026-12-26T08:00:00Z');
    expect(await fetchCachedFxRate(supabase, t0)).toBeNull();
    expect(calls).toBe(1);

    shouldFail = false;
    const first = await fetchCachedFxRate(supabase, t0 + 1000);
    expect(first?.rate).toBe(4.68);
    expect(calls).toBe(2);

    const second = await fetchCachedFxRate(supabase, t0 + 60_000);
    expect(second?.rate).toBe(4.68);
    expect(calls).toBe(2);

    const refreshed = await fetchCachedFxRate(supabase, t0 + FX_MEMORY_CACHE_TTL_MS + 2000);
    expect(refreshed?.rate).toBe(4.68);
    expect(calls).toBe(3);

    clearFxRateCache();
  });
});
