import { describe, expect, it } from 'vitest';

import { isPublicSlugShape, validatePublicSlug } from './publicSlug';

describe('isPublicSlugShape', () => {
  it('accepts valid lowercase slugs with single hyphens', () => {
    expect(isPublicSlugShape('perth-bargains')).toBe(true);
    expect(isPublicSlugShape('sam123')).toBe(true);
  });

  it('rejects double hyphens, uppercase, and invalid lengths', () => {
    expect(isPublicSlugShape('a--b')).toBe(false);
    expect(isPublicSlugShape('PerthBargains')).toBe(false);
    expect(isPublicSlugShape('-abc')).toBe(false);
    expect(isPublicSlugShape('abc-')).toBe(false);
    expect(isPublicSlugShape('ab')).toBe(false);
  });
});

describe('validatePublicSlug', () => {
  it('rejects reserved route names and double hyphens', () => {
    expect(validatePublicSlug('eat')).not.toBeNull();
    expect(validatePublicSlug('fuel')).not.toBeNull();
    expect(validatePublicSlug('deals')).not.toBeNull();
    expect(validatePublicSlug('account')).not.toBeNull();
    expect(validatePublicSlug('my--list')).not.toBeNull();
  });

  it('accepts normal user-chosen watchlist slugs', () => {
    expect(validatePublicSlug('perth-bargains')).toBeNull();
    expect(validatePublicSlug('family-list-2026')).toBeNull();
  });
});
