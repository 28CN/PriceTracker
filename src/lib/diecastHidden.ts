export const DIECAST_HIDDEN_PREFERENCE_KEY = 'diecast_hidden';
export const MAX_DIECAST_HIDDEN_IDS = 200;

const VALID_ID_RE = /^[a-z0-9-]+$/i;

function normalizeIdList(rawList: unknown[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const entry of rawList) {
    if (typeof entry !== 'string') continue;
    const trimmed = entry.trim();
    if (!trimmed || trimmed.length > 120 || !VALID_ID_RE.test(trimmed)) continue;
    if (seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
    if (result.length >= MAX_DIECAST_HIDDEN_IDS) break;
  }
  return result;
}

/** Parses saved user_preferences JSON for hidden Hot Singles IDs. */
export function parseDiecastHidden(value: unknown): string[] {
  if (Array.isArray(value)) {
    return normalizeIdList(value);
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const candidate = (value as { hiddenIds?: unknown }).hiddenIds;
    if (Array.isArray(candidate)) {
      return normalizeIdList(candidate);
    }
  }
  return [];
}

/** Strictly validates PUT request body `{ hiddenIds: string[] }`. */
export function parseDiecastHiddenBody(body: unknown): string[] | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const candidate = (body as { hiddenIds?: unknown }).hiddenIds;
  if (!Array.isArray(candidate)) return null;
  return normalizeIdList(candidate);
}

/** Pure helper to hide or restore an item ID without mutating the input array. */
export function toggleDiecastHiddenId(
  current: readonly string[],
  itemId: string,
  hide: boolean
): string[] {
  const trimmed = itemId.trim();
  if (!trimmed || !VALID_ID_RE.test(trimmed)) return [...current];
  if (hide) {
    if (current.includes(trimmed)) return [...current];
    return [...current, trimmed].slice(-MAX_DIECAST_HIDDEN_IDS);
  }
  return current.filter((id) => id !== trimmed);
}
