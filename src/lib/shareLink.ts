import { createHash, randomBytes } from 'node:crypto';

const SHARE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const LAST_VIEWED_THROTTLE_MS = 60 * 60 * 1000;

export function newShareToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashShareToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function isShareTokenShape(token: string): boolean {
  return SHARE_TOKEN_PATTERN.test(token);
}

/** Update last_viewed_at only when missing or older than an hour. */
export function shouldTouchLastViewed(
  lastViewedAt: string | null | undefined,
  nowMs = Date.now()
): boolean {
  if (!lastViewedAt) return true;
  const viewedMs = Date.parse(lastViewedAt);
  if (!Number.isFinite(viewedMs)) return true;
  return nowMs - viewedMs > LAST_VIEWED_THROTTLE_MS;
}
