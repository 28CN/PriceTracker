/**
 * Pure planning helpers for scripts/finds/run.mjs:
 * key normalisation, title matching, upsert splitting, and auto-add planning.
 */

export const MAX_FOLLOW_KEYS = 40;
export const AUTO_ADD_WINDOW_DAYS = 3;
export const MAX_AUTO_ADD_PER_USER_KEY = 5;

const TRACKING_PREFIXES = ['utm_'];
const TRACKING_KEYS = new Set([
  'gclid',
  'gclsrc',
  'dclid',
  'fbclid',
  'msclkid',
  'srsltid',
  'mc_cid',
  'mc_eid',
  '_ga',
  'yclid',
  'twclid'
]);

/** Normalise shop names/keys case-insensitively (e.g. "Big W" / "BigW" -> "bigw"). */
export function normaliseShopKey(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^the\s+/, '')
    .replace(/[^a-z0-9]+/g, '');
}

/** Split a list of shop keys into active vs paused shops using normalised matching. */
export function filterActiveShops(shops, pausedShops = []) {
  const pausedSet = new Set((pausedShops || []).map((s) => normaliseShopKey(s)).filter(Boolean));
  const active = [];
  const paused = [];
  for (const shop of shops || []) {
    if (pausedSet.has(normaliseShopKey(shop))) {
      paused.push(shop);
    } else {
      active.push(shop);
    }
  }
  return { active, paused };
}

/** Lowercase, strip accents and punctuation, collapse spaces (mirrors brandKey). */
export function normaliseText(raw) {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normaliseFollowKey(raw) {
  const key = normaliseText(raw).slice(0, 40).trim();
  return key || null;
}

function expandSeriesAliases(normalised) {
  return normalised.replace(/\bhotwheels\b/g, 'hot wheels');
}

/**
 * True when `productName` contains ALL words of `followKey` (case-insensitive,
 * normalised like brandKey, treating "hotwheels" as "hot wheels").
 */
export function matchesFollowKey(productName, followKey) {
  const normKey = expandSeriesAliases(normaliseText(followKey));
  const normName = expandSeriesAliases(normaliseText(productName));
  if (!normKey || !normName) return false;

  const keyWords = normKey.split(' ').filter(Boolean);
  if (keyWords.length === 0) return false;

  const nameWords = new Set(normName.split(' ').filter(Boolean));
  return keyWords.every((word) => nameWords.has(word));
}

/** Clean an http(s) URL for duplicate comparison (matches src/lib/productUrl.ts). */
export function cleanHttpUrl(raw) {
  if (typeof raw !== 'string') return null;
  let url;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  url.hash = '';
  url.hostname = url.hostname.toLowerCase();
  for (const key of [...url.searchParams.keys()]) {
    const lower = key.toLowerCase();
    if (TRACKING_KEYS.has(lower) || TRACKING_PREFIXES.some((prefix) => lower.startsWith(prefix))) {
      url.searchParams.delete(key);
    }
  }
  if (url.pathname.length > 1 && url.pathname.endsWith('/')) {
    url.pathname = url.pathname.slice(0, -1);
  }
  return url.toString();
}

/** Clean an https URL for storage in series_finds (<= 2000 chars). */
export function cleanHttpsUrl(raw) {
  const cleaned = cleanHttpUrl(raw);
  if (!cleaned || !cleaned.startsWith('https://') || cleaned.length > 2000) return null;
  return cleaned;
}

function sanitisePrice(value) {
  if (value === null || value === undefined || value === '') return null;
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num * 100) / 100;
}

/** Deduplicate followed brand prefs into at most `maxKeys` { key, label } targets. */
export function pickDistinctFollows(rows, maxKeys = MAX_FOLLOW_KEYS) {
  const byKey = new Map();
  for (const row of rows || []) {
    if (!row || row.state !== 'follow') continue;
    const key = normaliseFollowKey(row.brand_key || row.label);
    if (!key || byKey.has(key)) continue;
    const label = typeof row.label === 'string' && row.label.trim() ? row.label.trim().slice(0, 40) : key;
    byKey.set(key, { key, label });
    if (byKey.size >= maxKeys) break;
  }
  return [...byKey.values()];
}

/** Parse comma-separated FINDS_KEYS env override for dry runs. */
export function parseFindsKeysEnv(raw, maxKeys = MAX_FOLLOW_KEYS) {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  const byKey = new Map();
  for (const part of raw.split(',')) {
    const label = part.trim().slice(0, 40);
    const key = normaliseFollowKey(label);
    if (!key || byKey.has(key)) continue;
    byKey.set(key, { key, label });
    if (byKey.size >= maxKeys) break;
  }
  return [...byKey.values()];
}

/**
 * Filter shop results for one follow key and split into new inserts vs existing updates.
 * New rows receive `first_seen_at: nowIso`; existing rows only update `last_seen_at`, `price`, `image_url`.
 */
export function chooseFindChanges({ followKey, candidates, existingUrls, nowIso }) {
  const normKey = normaliseFollowKey(followKey);
  if (!normKey) return { matchedCount: 0, toInsert: [], toUpdate: [] };

  const existing = new Set();
  for (const raw of existingUrls || []) {
    const cleaned = cleanHttpsUrl(raw);
    if (cleaned) existing.add(cleaned);
  }

  const seenInBatch = new Set();
  const toInsert = [];
  const toUpdate = [];
  let matchedCount = 0;

  for (const item of candidates || []) {
    if (!item || !item.name || !item.url || !item.retailer) continue;
    if (!matchesFollowKey(item.name, normKey)) continue;

    const url = cleanHttpsUrl(item.url);
    if (!url || seenInBatch.has(url)) continue;
    seenInBatch.add(url);

    const name = String(item.name).trim().slice(0, 200);
    const retailer = String(item.retailer).trim().slice(0, 40);
    if (!name || !retailer) continue;

    matchedCount += 1;
    const imageUrl = cleanHttpsUrl(item.image ?? item.image_url ?? null);
    const price = sanitisePrice(item.price);

    if (existing.has(url)) {
      toUpdate.push({
        follow_key: normKey,
        url,
        last_seen_at: nowIso,
        price,
        image_url: imageUrl
      });
    } else {
      toInsert.push({
        follow_key: normKey,
        retailer,
        url,
        name,
        image_url: imageUrl,
        price,
        first_seen_at: nowIso,
        last_seen_at: nowIso
      });
    }
  }

  return { matchedCount, toInsert, toUpdate };
}

/**
 * Plan which recent finds to auto-add for users who turned on auto_add.
 * - Only finds first seen within `windowDays` (default 3)
 * - Never for demo accounts
 * - Skips URLs already tracked by the user (cleaned URL comparison)
 * - Caps at `maxPerUserKey` (default 5) per user per key per run
 */
export function planAutoAdds({
  prefs,
  finds,
  trackedUrlsByUser,
  demoUserIds,
  nowMs = Date.now(),
  maxPerUserKey = MAX_AUTO_ADD_PER_USER_KEY,
  windowDays = AUTO_ADD_WINDOW_DAYS
}) {
  const demoSet = demoUserIds instanceof Set ? demoUserIds : new Set(demoUserIds || []);
  const cutoffMs = nowMs - windowDays * 86_400_000;

  const recentByKey = new Map();
  for (const find of finds || []) {
    if (!find || !find.follow_key || !find.url || !find.name || !find.retailer) continue;
    const firstSeenMs = Date.parse(find.first_seen_at);
    if (Number.isNaN(firstSeenMs) || firstSeenMs < cutoffMs) continue;
    const cleaned = cleanHttpsUrl(find.url);
    if (!cleaned) continue;
    const list = recentByKey.get(find.follow_key) || [];
    list.push({ ...find, url: cleaned, _firstSeenMs: firstSeenMs });
    recentByKey.set(find.follow_key, list);
  }

  for (const list of recentByKey.values()) {
    list.sort((a, b) => b._firstSeenMs - a._firstSeenMs);
  }

  const userTracked = new Map();
  const getTrackedSet = (userId) => {
    if (userTracked.has(userId)) return userTracked.get(userId);
    const rawList =
      trackedUrlsByUser instanceof Map
        ? trackedUrlsByUser.get(userId) || []
        : trackedUrlsByUser?.[userId] || [];
    const set = new Set();
    for (const raw of rawList) {
      const cleaned = cleanHttpUrl(raw);
      if (cleaned) set.add(cleaned);
    }
    userTracked.set(userId, set);
    return set;
  };

  const planned = [];
  const seenUserKey = new Set();

  for (const pref of prefs || []) {
    if (!pref || pref.state !== 'follow' || pref.auto_add !== true) continue;
    const userId = pref.user_id;
    const followKey = normaliseFollowKey(pref.brand_key);
    if (!userId || !followKey || demoSet.has(userId)) continue;

    const pairKey = `${userId}:${followKey}`;
    if (seenUserKey.has(pairKey)) continue;
    seenUserKey.add(pairKey);

    const candidates = recentByKey.get(followKey) || [];
    if (candidates.length === 0) continue;

    const trackedSet = getTrackedSet(userId);
    let addedForKey = 0;

    for (const candidate of candidates) {
      if (addedForKey >= maxPerUserKey) break;
      if (trackedSet.has(candidate.url)) continue;

      trackedSet.add(candidate.url);
      addedForKey += 1;
      planned.push({
        userId,
        followKey,
        find: {
          follow_key: candidate.follow_key,
          retailer: candidate.retailer,
          url: candidate.url,
          name: candidate.name,
          image_url: cleanHttpsUrl(candidate.image_url ?? null),
          price: sanitisePrice(candidate.price),
          first_seen_at: candidate.first_seen_at
        }
      });
    }
  }

  return planned;
}
