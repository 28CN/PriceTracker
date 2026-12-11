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

export const FX_STALE_AFTER_DAYS = 7;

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
