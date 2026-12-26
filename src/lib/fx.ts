import type { SupabaseClient } from '@supabase/supabase-js';

import { toNumber } from './format';
import {
  CURRENCY_PREFERENCE_KEY,
  FX_PAIR,
  isDisplayCurrency,
  isValidAudCnyRate,
  isValidIsoDate,
  type DisplayCurrency,
  type FetchedFxRate,
  type FxRate
} from './fxFormat';

export {
  convertAudToRmb,
  CURRENCY_PREFERENCE_KEY,
  CURRENCY_STORAGE_KEY,
  formatDisplayMoney,
  formatFxDate,
  formatFxInfoTip,
  formatRmbAmount,
  FX_PAIR,
  FX_STALE_AFTER_DAYS,
  isDisplayCurrency,
  isFxRateStale,
  isValidAudCnyRate,
  isValidIsoDate,
  MAX_AUD_CNY_RATE,
  MIN_AUD_CNY_RATE,
  parseDisplayCurrency,
  type DisplayCurrency,
  type FetchedFxRate,
  type FxRate
} from './fxFormat';

export const FX_REFRESH_INTERVAL_MS = 20 * 60 * 60 * 1000;

export const FRANKFURTER_AUD_CNY_URL = 'https://api.frankfurter.dev/v1/latest?base=AUD&symbols=CNY';
export const RBA_RSS_EXCHANGE_RATES_URL = 'https://www.rba.gov.au/rss/rss-cb-exchange-rates.xml';

const UPSTREAM_TIMEOUT_MS = 8_000;

/**
 * Parse a currency preference stored in user_preferences.value (jsonb).
 * Accepts either a JSON string ("RMB") or an object ({ currency: "RMB" }).
 */
export function parseCurrencyPreference(value: unknown): DisplayCurrency | null {
  if (isDisplayCurrency(value)) return value;
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const candidate = (value as Record<string, unknown>).currency;
    if (isDisplayCurrency(candidate)) return candidate;
  }
  return null;
}

export function isFxRefreshDue(
  fetchedAt: string | null | undefined,
  now: Date | number = Date.now()
): boolean {
  if (!fetchedAt) return true;
  const fetchedMs = Date.parse(fetchedAt);
  const nowMs = now instanceof Date ? now.getTime() : now;
  if (!Number.isFinite(fetchedMs) || !Number.isFinite(nowMs)) return true;
  return nowMs - fetchedMs > FX_REFRESH_INTERVAL_MS;
}

export function parseFrankfurterAudCny(payload: unknown): FetchedFxRate | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  const record = payload as Record<string, unknown>;
  const base = typeof record.base === 'string' ? record.base.trim().toUpperCase() : '';
  if (base && base !== 'AUD') return null;

  const date = typeof record.date === 'string' ? record.date.trim() : '';
  if (!isValidIsoDate(date)) return null;

  const rates = record.rates;
  if (!rates || typeof rates !== 'object' || Array.isArray(rates)) return null;
  const rawRate = toNumber((rates as Record<string, unknown>).CNY as number | string | null | undefined);
  if (!isValidAudCnyRate(rawRate)) return null;

  return {
    pair: FX_PAIR,
    rate: Number(rawRate.toFixed(6)),
    asOf: date,
    source: 'ECB'
  };
}

/**
 * Parse AUD -> CNY from the RBA exchange-rates RSS feed.
 * Each <item> carries <cb:targetCurrency>CNY</cb:targetCurrency>,
 * <cb:value>4.6512</cb:value>, and <dc:date>2026-12-06T...</dc:date>.
 */
export function parseRbaRssAudCny(xml: string): FetchedFxRate | null {
  if (typeof xml !== 'string' || xml.length === 0) return null;
  const items = xml.match(/<item\b[\s\S]*?<\/item>/gi);
  if (!items) return null;

  for (const item of items) {
    const target = /<cb:targetCurrency>\s*([A-Z]{3})\s*<\/cb:targetCurrency>/i.exec(item)?.[1];
    if (target?.toUpperCase() !== 'CNY') continue;

    const base = /<cb:baseCurrency>\s*([A-Z]{3})\s*<\/cb:baseCurrency>/i.exec(item)?.[1];
    if (base && base.toUpperCase() !== 'AUD') continue;

    const rawValue = /<cb:value\b[^>]*>\s*([0-9]+(?:\.[0-9]+)?)\s*<\/cb:value>/i.exec(item)?.[1];
    const rate = toNumber(rawValue);
    if (!isValidAudCnyRate(rate)) return null;

    const rawDate =
      /<dc:date>\s*(\d{4}-\d{2}-\d{2})/i.exec(item)?.[1] ??
      /<cb:observationPeriod>\s*(\d{4}-\d{2}-\d{2})/i.exec(item)?.[1] ??
      '';
    if (!isValidIsoDate(rawDate)) return null;

    return {
      pair: FX_PAIR,
      rate: Number(rate.toFixed(6)),
      asOf: rawDate,
      source: 'RBA'
    };
  }

  return null;
}

type FetchLike = typeof fetch;

/**
 * Fetch the latest AUD -> CNY rate from Frankfurter (ECB), falling back to RBA RSS.
 * Server-side only; never throws.
 */
export async function fetchLatestAudCny(fetchImpl: FetchLike = fetch): Promise<FetchedFxRate | null> {
  try {
    const response = await fetchImpl(FRANKFURTER_AUD_CNY_URL, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)
    });
    if (response.ok) {
      const json: unknown = await response.json().catch(() => null);
      const parsed = parseFrankfurterAudCny(json);
      if (parsed) return parsed;
    }
  } catch {
    // Fall through to RBA fallback.
  }

  try {
    const response = await fetchImpl(RBA_RSS_EXCHANGE_RATES_URL, {
      headers: { Accept: 'application/rss+xml, application/xml, text/xml' },
      cache: 'no-store',
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)
    });
    if (response.ok) {
      const xml = await response.text();
      const parsed = parseRbaRssAudCny(xml);
      if (parsed) return parsed;
    }
  } catch {
    // Both upstreams failed.
  }

  return null;
}

/** Null when nothing has been saved for this account yet or on read error. */
export async function fetchCurrencyPreference(
  supabase: Pick<SupabaseClient, 'from'>,
  userId: string
): Promise<DisplayCurrency | null> {
  const { data, error } = await supabase
    .from('user_preferences')
    .select('value')
    .eq('user_id', userId)
    .eq('key', CURRENCY_PREFERENCE_KEY)
    .maybeSingle();

  if (error) {
    console.error('[fx] could not read currency preference:', error.message);
    return null;
  }
  return parseCurrencyPreference(data?.value);
}

/** Latest cached AUD -> CNY rate from public.fx_rates, or null if unavailable. */
export async function fetchLatestFxRate(
  supabase: Pick<SupabaseClient, 'from'>
): Promise<FxRate | null> {
  const { data, error } = await supabase
    .from('fx_rates')
    .select('pair, rate, as_of, source, fetched_at')
    .eq('pair', FX_PAIR)
    .maybeSingle();

  if (error || !data) {
    return null;
  }

  const row = data as {
    pair?: unknown;
    rate?: number | string | null;
    as_of?: unknown;
    source?: unknown;
    fetched_at?: unknown;
  };
  const rate = toNumber(row.rate);
  if (
    row.pair !== FX_PAIR ||
    !isValidAudCnyRate(rate) ||
    !isValidIsoDate(row.as_of) ||
    typeof row.source !== 'string' ||
    !row.source.trim() ||
    typeof row.fetched_at !== 'string'
  ) {
    return null;
  }

  return {
    pair: FX_PAIR,
    rate,
    asOf: row.as_of,
    source: row.source.trim(),
    fetchedAt: row.fetched_at
  };
}

// Public, non-user daily exchange rate: safe to cache briefly in-process so warm
// server renders skip a redundant Postgres round-trip on every page request.
export const FX_MEMORY_CACHE_TTL_MS = 15 * 60 * 1000;

let cachedFxRate: { rate: FxRate; expiresAt: number } | null = null;
let inflightFxRate: Promise<FxRate | null> | null = null;

export function clearFxRateCache(): void {
  cachedFxRate = null;
  inflightFxRate = null;
}

export async function fetchCachedFxRate(
  supabase: Pick<SupabaseClient, 'from'>,
  now = Date.now()
): Promise<FxRate | null> {
  if (cachedFxRate && cachedFxRate.expiresAt > now) {
    return cachedFxRate.rate;
  }
  if (inflightFxRate) {
    return inflightFxRate;
  }
  const pending = fetchLatestFxRate(supabase)
    .then((rate) => {
      if (rate) {
        cachedFxRate = { rate, expiresAt: now + FX_MEMORY_CACHE_TTL_MS };
      }
      return rate;
    })
    .finally(() => {
      if (inflightFxRate === pending) inflightFxRate = null;
    });
  inflightFxRate = pending;
  return pending;
}
