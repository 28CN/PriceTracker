import { createHash, randomBytes } from 'node:crypto';

export const EXTENSION_TOKEN_PREFIX = 'ptx_';
export const MAX_ACTIVE_EXTENSION_TOKENS = 10;

const EXTENSION_TOKEN_PATTERN = /^ptx_[A-Za-z0-9_-]{43}$/;
const LAST_USED_THROTTLE_MS = 60 * 60 * 1000;
const MAX_LABEL_LENGTH = 60;

/** Mint a 32-byte random base64url extension token prefixed with `ptx_`. */
export function newExtensionToken(): string {
  return `${EXTENSION_TOKEN_PREFIX}${randomBytes(32).toString('base64url')}`;
}

/** SHA-256 hex digest stored in `extension_tokens.token_hash`. */
export function hashExtensionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** True when a string matches the `ptx_<43 base64url chars>` shape. */
export function isExtensionTokenShape(token: string): boolean {
  return EXTENSION_TOKEN_PATTERN.test(token);
}

/** Extract a valid `ptx_...` bearer token from an Authorization header, or null. */
export function parseBearerToken(authHeader: string | null | undefined): string | null {
  if (!authHeader) return null;
  const match = /^\s*Bearer\s+(\S+)\s*$/i.exec(authHeader);
  if (!match) return null;
  const token = match[1];
  return isExtensionTokenShape(token) ? token : null;
}

/** True when a token row is neither revoked nor expired at `nowMs`. */
export function isExtensionTokenActive(
  row: { revoked_at?: string | null; expires_at?: string | null },
  nowMs = Date.now()
): boolean {
  if (row.revoked_at) return false;
  if (!row.expires_at) return false;
  const expiresMs = Date.parse(row.expires_at);
  return Number.isFinite(expiresMs) && expiresMs > nowMs;
}

/** Update `last_used_at` only when missing or older than one hour. */
export function shouldTouchLastUsed(
  lastUsedAt: string | null | undefined,
  nowMs = Date.now()
): boolean {
  if (!lastUsedAt) return true;
  const usedMs = Date.parse(lastUsedAt);
  if (!Number.isFinite(usedMs)) return true;
  return nowMs - usedMs > LAST_USED_THROTTLE_MS;
}

/** Normalise an optional client label for an extension token (default 'extension', max 60 chars). */
export function sanitizeTokenLabel(raw: unknown): string {
  if (typeof raw !== 'string') return 'extension';
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_LABEL_LENGTH);
  return cleaned || 'extension';
}

/** Return the oldest token IDs that should be revoked before inserting a new one. */
export function tokenIdsToEvict(
  activeTokensOldestFirst: readonly { id: string }[],
  maxActive = MAX_ACTIVE_EXTENSION_TOKENS
): string[] {
  const keepCount = Math.max(0, maxActive - 1);
  if (activeTokensOldestFirst.length <= keepCount) return [];
  const evictCount = activeTokensOldestFirst.length - keepCount;
  return activeTokensOldestFirst.slice(0, evictCount).map((row) => row.id);
}
