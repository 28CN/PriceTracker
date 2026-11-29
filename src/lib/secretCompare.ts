import { createHash, timingSafeEqual } from 'node:crypto';

/** Constant-time secret check using fixed-length SHA-256 digests. */
export function secretsMatch(
  supplied: string | null | undefined,
  expected: string | undefined
): boolean {
  if (!expected || typeof supplied !== 'string') return false;
  const suppliedDigest = createHash('sha256').update(supplied).digest();
  const expectedDigest = createHash('sha256').update(expected).digest();
  return timingSafeEqual(suppliedDigest, expectedDigest);
}
