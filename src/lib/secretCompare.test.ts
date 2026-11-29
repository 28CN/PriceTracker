import { describe, expect, test } from 'vitest';

import { secretsMatch } from './secretCompare';

describe('secretsMatch', () => {
  test('returns true for matching secrets', () => {
    expect(secretsMatch('super-secret-value', 'super-secret-value')).toBe(true);
  });

  test('returns false for mismatched secrets of the same length', () => {
    expect(secretsMatch('super-secret-valuX', 'super-secret-value')).toBe(false);
  });

  test('returns false for different lengths without throwing', () => {
    expect(secretsMatch('short', 'much-longer-secret')).toBe(false);
    expect(secretsMatch('much-longer-secret', 'short')).toBe(false);
  });

  test('handles multibyte UTF-8 input safely', () => {
    expect(secretsMatch('秘密🔑', '秘密🔑')).toBe(true);
    expect(secretsMatch('秘密🔑', 'ab12')).toBe(false);
  });

  test('returns false when expected or supplied is missing or empty', () => {
    expect(secretsMatch('secret', undefined)).toBe(false);
    expect(secretsMatch('secret', '')).toBe(false);
    expect(secretsMatch('', '')).toBe(false);
    expect(secretsMatch(null, 'secret')).toBe(false);
    expect(secretsMatch(undefined, 'secret')).toBe(false);
  });
});
