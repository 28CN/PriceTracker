import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const PAUSED_SHOPS_PATH = path.resolve(__dirname, '../paused-shops.json');

/** Normalise shop names and keys case-insensitively (e.g. "Big W" / "BigW" -> "bigw"). */
export function normaliseShopKey(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/^the\s+/, '')
    .replace(/[^a-z0-9]+/g, '');
}

/** True when CRAWL_INCLUDE_PAUSED=1 overrides the paused-shops list. */
export function includePausedEnv() {
  const raw = String(process.env.CRAWL_INCLUDE_PAUSED || '').trim().toLowerCase();
  return raw === '1' || raw === 'true';
}

/** Read canonical paused shop keys from paused-shops.json. */
export function loadPausedShops(filePath = PAUSED_SHOPS_PATH) {
  let raw;
  try {
    raw = JSON.parse(readFileSync(filePath, 'utf8'));
  } catch {
    return [];
  }
  const entries = Array.isArray(raw?.paused) ? raw.paused : [];
  const keys = [];
  const seen = new Set();
  for (const entry of entries) {
    const shop = typeof entry === 'string' ? entry : entry?.shop;
    const key = normaliseShopKey(shop);
    if (key && !seen.has(key)) {
      seen.add(key);
      keys.push(key);
    }
  }
  return keys;
}

function urlShopKeys(rawUrl) {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, '');
    const parts = host.split('.').filter(Boolean);
    const labels = parts.length > 1 ? parts.slice(0, -1) : parts;
    return labels.map((part) => normaliseShopKey(part)).filter(Boolean);
  } catch {
    return [];
  }
}

/** True when a shop key, display name, or URL matches a paused shop. */
export function isPausedShop(shopOrUrl, pausedList) {
  const raw = String(shopOrUrl || '').trim();
  if (!raw) return false;

  let list = pausedList;
  if (list === undefined) {
    if (includePausedEnv()) return false;
    list = loadPausedShops();
  }
  const pausedSet = new Set((list || []).map((item) => normaliseShopKey(item)).filter(Boolean));
  if (pausedSet.size === 0) return false;

  if (/^https?:\/\//i.test(raw)) {
    return urlShopKeys(raw).some((label) => pausedSet.has(label));
  }
  return pausedSet.has(normaliseShopKey(raw));
}
