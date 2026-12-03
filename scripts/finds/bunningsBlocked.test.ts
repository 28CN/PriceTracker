import { describe, expect, it } from 'vitest';

import { isBlockedStatusError } from '../catalogue/build.mjs';

describe('isBlockedStatusError', () => {
  it('returns true for HTTP 403, 429, and 503 Error messages', () => {
    expect(isBlockedStatusError(new Error('HTTP 403 for https://x'))).toBe(true);
    expect(isBlockedStatusError(new Error('HTTP 429 for https://www.bunnings.com.au/search/products?q=drill'))).toBe(
      true
    );
    expect(isBlockedStatusError(new Error('HTTP 503 for https://www.bunnings.com.au/search/products?q=drill'))).toBe(
      true
    );
  });

  it('returns false for other HTTP statuses and other Error messages', () => {
    expect(isBlockedStatusError(new Error('HTTP 500 for https://x'))).toBe(false);
    expect(isBlockedStatusError(new Error('HTTP 500'))).toBe(false);
    expect(isBlockedStatusError(new Error('HTTP 404 for https://x'))).toBe(false);
    expect(isBlockedStatusError(new Error('fetch failed'))).toBe(false);
  });

  it('returns false for non-Error values', () => {
    expect(isBlockedStatusError('HTTP 403 for https://x')).toBe(false);
    expect(isBlockedStatusError(null)).toBe(false);
    expect(isBlockedStatusError(undefined)).toBe(false);
    expect(isBlockedStatusError(403)).toBe(false);
    expect(isBlockedStatusError({ message: 'HTTP 403 for https://x' })).toBe(false);
  });
});
