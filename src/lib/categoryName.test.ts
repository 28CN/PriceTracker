import { describe, expect, it } from 'vitest';

import {
  CATEGORY_NAME_MAX_LENGTH,
  hasDuplicateCategoryName,
  validateCategoryName
} from './categoryName';

describe('validateCategoryName', () => {
  it('trims valid names', () => {
    expect(validateCategoryName('  Hot Wheels  ')).toEqual({ ok: true, name: 'Hot Wheels' });
  });

  it('rejects empty, whitespace-only, and non-string values', () => {
    expect(validateCategoryName('')).toEqual({ ok: false, error: 'Category name is required.' });
    expect(validateCategoryName('   ')).toEqual({ ok: false, error: 'Category name is required.' });
    expect(validateCategoryName(null)).toEqual({ ok: false, error: 'Category name is required.' });
    expect(validateCategoryName(42)).toEqual({ ok: false, error: 'Category name is required.' });
  });

  it('enforces the 60-character limit', () => {
    const exact = 'a'.repeat(CATEGORY_NAME_MAX_LENGTH);
    expect(validateCategoryName(exact)).toEqual({ ok: true, name: exact });

    const tooLong = 'a'.repeat(CATEGORY_NAME_MAX_LENGTH + 1);
    expect(validateCategoryName(tooLong)).toEqual({
      ok: false,
      error: 'Category name must be 60 characters or less.'
    });
  });
});

describe('hasDuplicateCategoryName', () => {
  const categories = [
    { id: 'c1', name: 'Toys' },
    { id: 'c2', name: 'Pantry' }
  ];

  it('detects case-insensitive duplicates across other categories', () => {
    expect(hasDuplicateCategoryName('toys', categories, 'c2')).toBe(true);
    expect(hasDuplicateCategoryName('  PANTRY ', categories, 'c1')).toBe(true);
  });

  it('ignores the category being renamed itself', () => {
    expect(hasDuplicateCategoryName('TOYS', categories, 'c1')).toBe(false);
    expect(hasDuplicateCategoryName('Groceries', categories, 'c1')).toBe(false);
  });
});
