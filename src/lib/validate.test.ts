import { describe, expect, test } from 'vitest';

import { clampText, isUuid } from './validate';

describe('isUuid', () => {
  test('accepts valid UUIDs across versions and cases', () => {
    expect(isUuid('d3300000-0000-4000-8000-00000000de30')).toBe(true);
    expect(isUuid('6BA7B810-9DAD-11D1-80B4-00C04FD430C8')).toBe(true);
    expect(isUuid('018f0000-0000-7000-8000-000000000000')).toBe(true);
  });

  test('rejects invalid strings and non-strings', () => {
    expect(isUuid('')).toBe(false);
    expect(isUuid('not-a-uuid')).toBe(false);
    expect(isUuid('d3300000-0000-4000-8000-00000000de3g')).toBe(false);
    expect(isUuid('d3300000-0000-4000-8000-00000000de30 ')).toBe(false);
    expect(isUuid(null)).toBe(false);
    expect(isUuid(123)).toBe(false);
  });
});

describe('clampText', () => {
  test('returns trimmed text within limit', () => {
    expect(clampText('  Milk  ', 10)).toBe('Milk');
    expect(clampText('exact', 5)).toBe('exact');
  });

  test('returns null for non-strings, blank text or strings over max', () => {
    expect(clampText(null, 10)).toBeNull();
    expect(clampText(42, 10)).toBeNull();
    expect(clampText('   ', 10)).toBeNull();
    expect(clampText('too long', 5)).toBeNull();
  });
});
