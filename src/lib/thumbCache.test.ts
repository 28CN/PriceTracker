import { beforeEach, describe, expect, it } from 'vitest';

import { THUMB_CACHE_TTL_MS, clearThumbCache, getCachedThumb, setCachedThumb } from './thumbCache';

describe('thumbCache', () => {
  beforeEach(() => clearThumbCache());

  it('returns a stored thumbnail until it expires', () => {
    const body = Buffer.from('png');
    setCachedThumb('https://img.example/a.png', body, 1_000);
    expect(getCachedThumb('https://img.example/a.png', 2_000)).toBe(body);
    expect(getCachedThumb('https://img.example/a.png', 1_000 + THUMB_CACHE_TTL_MS)).toBeNull();
  });

  it('keeps different pictures apart', () => {
    setCachedThumb('https://img.example/a.png?v=1', Buffer.from('one'));
    expect(getCachedThumb('https://img.example/a.png?v=2')).toBeNull();
  });

  it('drops the oldest entries past the limit', () => {
    for (let i = 0; i < 205; i += 1) setCachedThumb(`k${i}`, Buffer.from('x'));
    expect(getCachedThumb('k0')).toBeNull();
    expect(getCachedThumb('k204')).not.toBeNull();
  });
});
