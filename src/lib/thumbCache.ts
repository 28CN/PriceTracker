// Small in-memory cache of processed thumbnails, per function instance.
// /api/thumb used to download the shop image and re-run sharp on every
// request, even for the same picture. The browser cache is per browser, so
// test runs and fresh browsers paid for the same resize again and again.
// Keyed by the stored image URL (it carries the ?v= version), so a changed
// picture is a new key. Only the image bytes are kept, never who asked: the
// route still checks that the caller may see the product before it looks here.

type Entry = { body: Buffer; expires: number };

const MAX_ENTRIES = 200;
const MAX_BYTES = 24 * 1024 * 1024;
export const THUMB_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

const entries = new Map<string, Entry>();
let bytes = 0;

function drop(key: string) {
  const entry = entries.get(key);
  if (!entry) return;
  bytes -= entry.body.length;
  entries.delete(key);
}

export function getCachedThumb(key: string, now = Date.now()): Buffer | null {
  const entry = entries.get(key);
  if (!entry) return null;
  if (entry.expires <= now) {
    drop(key);
    return null;
  }
  // Refresh recency (Map keeps insertion order).
  entries.delete(key);
  entries.set(key, entry);
  return entry.body;
}

export function setCachedThumb(key: string, body: Buffer, now = Date.now()) {
  if (body.length > MAX_BYTES) return;
  drop(key);
  entries.set(key, { body, expires: now + THUMB_CACHE_TTL_MS });
  bytes += body.length;
  while (entries.size > MAX_ENTRIES || bytes > MAX_BYTES) {
    const oldest = entries.keys().next().value;
    if (oldest === undefined) break;
    drop(oldest);
  }
}

export function clearThumbCache() {
  entries.clear();
  bytes = 0;
}
