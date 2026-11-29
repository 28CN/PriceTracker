import { describe, expect, test } from 'vitest';

import {
  hashShareToken,
  isShareTokenShape,
  newShareToken,
  shouldTouchLastViewed
} from './shareLink';

describe('shareLink', () => {
  test('newShareToken generates a 43-character base64url token', () => {
    const first = newShareToken();
    const second = newShareToken();

    expect(first).toHaveLength(43);
    expect(isShareTokenShape(first)).toBe(true);
    expect(isShareTokenShape(second)).toBe(true);
    expect(first).not.toBe(second);
  });

  test('hashShareToken returns a deterministic 64-char lowercase sha256 hex digest', () => {
    const token = 'a'.repeat(43);
    const hash = hashShareToken(token);

    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hashShareToken(token)).toBe(hash);
    // SHA-256 of "abc" is a standard known vector.
    expect(hashShareToken('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    );
  });

  test('isShareTokenShape validates length and base64url alphabet', () => {
    expect(isShareTokenShape('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklm01-_')).toBe(true);
    expect(isShareTokenShape('')).toBe(false);
    expect(isShareTokenShape('a'.repeat(42))).toBe(false);
    expect(isShareTokenShape('a'.repeat(44))).toBe(false);
    expect(isShareTokenShape(`${'a'.repeat(42)}=`)).toBe(false);
    expect(isShareTokenShape(`${'a'.repeat(42)}+`)).toBe(false);
    expect(isShareTokenShape(`${'a'.repeat(42)}/`)).toBe(false);
    expect(isShareTokenShape(`${'a'.repeat(42)} `)).toBe(false);
  });

  test('shouldTouchLastViewed returns true when missing or older than 1 hour', () => {
    const now = Date.parse('2026-11-29T10:00:00.000Z');
    expect(shouldTouchLastViewed(null, now)).toBe(true);
    expect(shouldTouchLastViewed(undefined, now)).toBe(true);
    expect(shouldTouchLastViewed('not-a-date', now)).toBe(true);
    expect(shouldTouchLastViewed('2026-11-29T09:30:00.000Z', now)).toBe(false);
    expect(shouldTouchLastViewed('2026-11-29T09:00:00.000Z', now)).toBe(false);
    expect(shouldTouchLastViewed('2026-11-29T08:59:59.000Z', now)).toBe(true);
  });
});
