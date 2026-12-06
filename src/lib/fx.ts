import type { SupabaseClient } from '@supabase/supabase-js';

import { formatMoney, toNumber } from './format';

export type DisplayCurrency = 'AUD' | 'RMB';

export type FetchedFxRate = {
  pair: 'AUD_CNY';
  rate: number;
  asOf: string;
  source: string;
};

export type FxRate = FetchedFxRate & {
  fetchedAt: string;
};

export const FX_PAIR = 'AUD_CNY' as const;
export const CURRENCY_PREFERENCE_KEY = 'currency';
export const CURRENCY_STORAGE_KEY = 'pt_currency';

// Historical AUD/CNY sits around 3.8–6.5; wide sanity bounds reject corrupted or inverted quotes.
export const MIN_AUD_CNY_RATE = 2;
export const MAX_AUD_CNY_RATE = 10;

export const FX_REFRESH_INTERVAL_MS = 20 * 60 * 60 * 1000;
export const FX_STALE_AFTER_DAYS = 7;

export const FRANKFURTER_AUD_CNY_URL = 'https://api.frankfurter.dev/v1/latest?base=AUD&symbols=CNY';
export const RBA_RSS_EXCHANGE_RATES_URL = 'https://www.rba.gov.au/rss/rss-cb-exchange-rates.xml';

const UPSTREAM_TIMEOUT_MS = 8_000;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

const rmbWholeFormatter = new Intl.NumberFormat('en-AU', {
  maximumFractionDigits: 0,
  minimumFractionDigits: 0
});

const rmbSmallFormatter = new Intl.NumberFormat('en-AU', {
  maximumFractionDigits: 1,
  minimumFractionDigits: 0
});

const fxDateFormatter = new Intl.DateTimeFormat('en-AU', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC'
});

export function isDisplayCurrency(value: unknown): value is DisplayCurrency {
  return value === 'AUD' || value === 'RMB';
}

export function parseDisplayCurrency(value: unknown): DisplayCurrency {
  return isDisplayCurrency(value) ? value : 'AUD';
}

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

export function isValidAudCnyRate(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= MIN_AUD_CNY_RATE &&
    value <= MAX_AUD_CNY_RATE
  );
}

export function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = ISO_DATE_RE.exec(value.trim());
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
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

export function isFxRateStale(
  asOf: string | null | undefined,
  now: Date | number = Date.now()
): boolean {
  if (!isValidIsoDate(asOf)) return true;
  const asOfMs = Date.parse(`${asOf}T00:00:00Z`);
  const nowMs = now instanceof Date ? now.getTime() : now;
  if (!Number.isFinite(asOfMs) || !Number.isFinite(nowMs)) return true;
  const ageDays = (nowMs - asOfMs) / 86_400_000;
  return ageDays > FX_STALE_AFTER_DAYS;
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

export function convertAudToRmb(audAmount: number, rate: number): number | null {
  if (!Number.isFinite(audAmount) || !isValidAudCnyRate(rate)) {
    return null;
  }
  return audAmount * rate;
}

export function formatRmbAmount(rmbAmount: number): string {
  if (!Number.isFinite(rmbAmount)) return '--';
  const sign = rmbAmount < 0 ? '−' : '';
  const abs = Math.abs(rmbAmount);
  const formatted = abs === 0 || abs >= 10 ? rmbWholeFormatter.format(abs) : rmbSmallFormatter.format(abs);
  return `≈ ${sign}¥${formatted}`;
}

/**
 * Format an AUD price for display. Uses approximate RMB (`≈ ¥123`) when RMB is
 * active and a valid exchange rate is available; degrades cleanly to AUD otherwise.
 */
export function formatDisplayMoney(
  value: number | string | null | undefined,
  currency: DisplayCurrency = 'AUD',
  rate: number | null | undefined = null
): string {
  const parsed = toNumber(value);
  if (parsed === null) return '--';
  if (currency === 'RMB' && isValidAudCnyRate(rate)) {
    const converted = convertAudToRmb(parsed, rate);
    if (converted !== null) {
      return formatRmbAmount(converted);
    }
  }
  return formatMoney(parsed);
}

export function formatFxDate(asOf: string): string {
  if (!isValidIsoDate(asOf)) return asOf;
  return fxDateFormatter.format(new Date(`${asOf}T00:00:00Z`));
}

export function formatFxInfoTip(
  fxRate: FxRate | null,
  now: Date | number = Date.now()
): string {
  if (!fxRate || !isValidAudCnyRate(fxRate.rate)) {
    return 'Exchange rate unavailable · showing AUD.';
  }
  const dateLabel = formatFxDate(fxRate.asOf);
  const staleNote = isFxRateStale(fxRate.asOf, now) ? ' · rate may be out of date' : '';
  return `${fxRate.source} rate · 1 AUD ≈ ¥${fxRate.rate.toFixed(2)} · updated ${dateLabel} · approx. only${staleNote}`;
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
