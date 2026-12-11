import pausedShopsConfig from '../../paused-shops.json';
import { retailerKey } from './retailer';

export type PausedShopEntry = {
  shop: string;
  since?: string;
  reason?: string;
};

export const PAUSED_PRICE_LABEL = 'Last price before the outage';
export const PAUSED_PRICE_TIP_LABEL = 'About paused shop price';

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec'
] as const;

const rawPaused: unknown = (pausedShopsConfig as { paused?: unknown } | null | undefined)?.paused;

const RAW_ENTRIES: readonly PausedShopEntry[] = Array.isArray(rawPaused)
  ? rawPaused.filter(
      (entry): entry is PausedShopEntry =>
        Boolean(entry) &&
        typeof entry === 'object' &&
        typeof (entry as { shop?: unknown }).shop === 'string' &&
        (entry as { shop: string }).shop.trim().length > 0
    )
  : [];

export const PAUSED_SHOPS: readonly PausedShopEntry[] = RAW_ENTRIES;

function normaliseKey(raw: string): string {
  return raw.trim().toLowerCase().replace(/^the\s+/, '').replace(/[^a-z0-9]+/g, '');
}

/**
 * Resolve a shop name, canonical slug, or URL to a comparable key.
 * Matches case-insensitively and normalises spacing/punctuation (e.g. "Big W" / "BigW" -> "bigw").
 */
export function pausedShopKey(retailerOrUrl: string | null | undefined): string | null {
  const raw = (retailerOrUrl ?? '').trim();
  if (!raw) return null;

  const canonical = retailerKey(raw);
  if (canonical) return canonical;

  if (/^https?:\/\//i.test(raw)) {
    try {
      const host = new URL(raw).hostname.toLowerCase().replace(/^www\./, '');
      const first = host.split('.')[0];
      return first ? normaliseKey(first) : null;
    } catch {
      return null;
    }
  }

  const norm = normaliseKey(raw);
  return norm || null;
}

function buildPausedMap(entries: readonly PausedShopEntry[]): Map<string, PausedShopEntry> {
  const map = new Map<string, PausedShopEntry>();
  for (const entry of entries) {
    const key = pausedShopKey(entry.shop);
    if (key && !map.has(key)) {
      map.set(key, entry);
    }
  }
  return map;
}

const DEFAULT_PAUSED_MAP = buildPausedMap(RAW_ENTRIES);

/** Return the matching paused-shops.json entry for a shop name, key, or URL, or null. */
export function pausedShopEntry(
  retailerOrUrl: string | null | undefined,
  entries?: readonly PausedShopEntry[]
): PausedShopEntry | null {
  const key = pausedShopKey(retailerOrUrl);
  if (!key) return null;
  const map = entries ? buildPausedMap(entries) : DEFAULT_PAUSED_MAP;
  return map.get(key) ?? null;
}

/** True when a shop name, canonical key, or product URL belongs to a paused shop. */
export function isShopPaused(
  retailerOrUrl: string | null | undefined,
  entries?: readonly PausedShopEntry[]
): boolean {
  return pausedShopEntry(retailerOrUrl, entries) !== null;
}

/** True when either the URL or retailer label on a link belongs to a paused shop. */
export function isLinkPaused(
  link: { retailer?: string | null; url?: string | null } | null | undefined,
  entries?: readonly PausedShopEntry[]
): boolean {
  if (!link) return false;
  return isShopPaused(link.url, entries) || isShopPaused(link.retailer, entries);
}

function formatSinceShort(since?: string | null): string | null {
  if (!since) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(since.trim());
  if (!match) return null;
  const monthIndex = Number(match[2]) - 1;
  const day = Number(match[3]);
  if (monthIndex < 0 || monthIndex > 11 || day < 1 || day > 31) return null;
  return `${day} ${SHORT_MONTHS[monthIndex]}`;
}

/** Plain-language tooltip explaining why a paused shop's last known price is shown. */
export function pausedShopTip(
  retailerOrUrl?: string | null,
  entries?: readonly PausedShopEntry[]
): string {
  const entry = retailerOrUrl ? pausedShopEntry(retailerOrUrl, entries) : null;
  const sinceLabel = formatSinceShort(entry?.since);
  if (sinceLabel) {
    return `This shop's site has been offline since ${sinceLabel}. We keep the last price we saw and will check again when it is back.`;
  }
  return "This shop's site is currently offline. We keep the last price we saw and will check again when it is back.";
}
