import { describe, expect, it } from 'vitest';

import {
  EXTENSION_TOKEN_PREFIX,
  hashExtensionToken,
  isExtensionTokenActive,
  isExtensionTokenShape,
  newExtensionToken,
  parseBearerToken,
  sanitizeTokenLabel,
  shouldTouchLastUsed,
  tokenIdsToEvict
} from './extensionToken';

describe('extensionToken', () => {
  it('mints ptx_-prefixed 32-byte base64url tokens with 64-char sha256 hashes', () => {
    const first = newExtensionToken();
    const second = newExtensionToken();
    expect(first.startsWith(EXTENSION_TOKEN_PREFIX)).toBe(true);
    expect(first).toHaveLength(47);
    expect(isExtensionTokenShape(first)).toBe(true);
    expect(first).not.toBe(second);

    const digest = hashExtensionToken(first);
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(hashExtensionToken(first)).toBe(digest);
    expect(hashExtensionToken(second)).not.toBe(digest);
  });

  it('rejects malformed tokens and parses valid Bearer headers', () => {
    const token = newExtensionToken();
    expect(parseBearerToken(`Bearer ${token}`)).toBe(token);
    expect(parseBearerToken(`  bearer   ${token}  `)).toBe(token);
    expect(parseBearerToken(null)).toBeNull();
    expect(parseBearerToken('')).toBeNull();
    expect(parseBearerToken(`Basic ${token}`)).toBeNull();
    expect(parseBearerToken('Bearer short')).toBeNull();
    expect(parseBearerToken(`Bearer ${token.slice(4)}`)).toBeNull();
    expect(isExtensionTokenShape('ptx_not-valid')).toBe(false);
  });

  it('checks token active state against revoked_at and expires_at', () => {
    const now = Date.parse('2026-12-14T00:00:00Z');
    expect(
      isExtensionTokenActive({ revoked_at: null, expires_at: '2027-12-14T00:00:00Z' }, now)
    ).toBe(true);
    expect(
      isExtensionTokenActive(
        { revoked_at: '2026-12-13T00:00:00Z', expires_at: '2027-12-14T00:00:00Z' },
        now
      )
    ).toBe(false);
    expect(
      isExtensionTokenActive({ revoked_at: null, expires_at: '2026-12-13T23:59:59Z' }, now)
    ).toBe(false);
    expect(isExtensionTokenActive({ revoked_at: null, expires_at: 'bad-date' }, now)).toBe(false);
  });

  it('throttles last_used_at updates to at most once per hour', () => {
    const now = Date.parse('2026-12-14T12:00:00Z');
    expect(shouldTouchLastUsed(null, now)).toBe(true);
    expect(shouldTouchLastUsed(undefined, now)).toBe(true);
    expect(shouldTouchLastUsed('2026-12-14T11:30:00Z', now)).toBe(false);
    expect(shouldTouchLastUsed('2026-12-14T11:00:00Z', now)).toBe(false);
    expect(shouldTouchLastUsed('2026-12-14T10:59:59Z', now)).toBe(true);
  });

  it('sanitizes labels and evicts oldest tokens beyond the active cap', () => {
    expect(sanitizeTokenLabel(undefined)).toBe('extension');
    expect(sanitizeTokenLabel('   ')).toBe('extension');
    expect(sanitizeTokenLabel('Chrome\n\textension')).toBe('Chrome extension');
    expect(sanitizeTokenLabel('a'.repeat(80))).toHaveLength(60);

    const ten = Array.from({ length: 10 }, (_, i) => ({ id: `t${i + 1}` }));
    expect(tokenIdsToEvict(ten.slice(0, 9), 10)).toEqual([]);
    expect(tokenIdsToEvict(ten, 10)).toEqual(['t1']);
    expect(tokenIdsToEvict([...ten, { id: 't11' }], 10)).toEqual(['t1', 't2']);
  });
});
