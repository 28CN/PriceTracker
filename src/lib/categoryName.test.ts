import { describe, expect, it } from 'vitest';

import {
  CATEGORY_NAME_MAX_LENGTH,
  filterActiveCategories,
  filterCategoryVisibilityList,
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

describe('filterActiveCategories', () => {
  const categories = [
    { id: 'c1', name: 'Toys', isPublic: true },
    { id: 'c2', name: 'Empty', isPublic: true },
    { id: 'c3', name: 'Pantry', isPublic: false }
  ];

  it('keeps only categories referenced by at least one active product and preserves order', () => {
    expect(
      filterActiveCategories(categories, [
        { categoryId: 'c3' },
        { categoryId: 'c1' },
        { categoryId: null },
        { categoryId: 'c1' }
      ])
    ).toEqual([
      { id: 'c1', name: 'Toys', isPublic: true },
      { id: 'c3', name: 'Pantry', isPublic: false }
    ]);
  });

  it('returns an empty list when no product has a category', () => {
    expect(filterActiveCategories(categories, [])).toEqual([]);
    expect(filterActiveCategories(categories, [{ categoryId: null }])).toEqual([]);
  });
});

describe('filterCategoryVisibilityList', () => {
  const categories = [
    { id: 'c1', name: 'Active public', isPublic: true },
    { id: 'c2', name: 'Active hidden', isPublic: false },
    { id: 'c3', name: 'Empty public', isPublic: true },
    { id: 'c4', name: 'Empty hidden', isPublic: false },
    { id: 'c5', name: 'Archived only public', isPublic: true }
  ];

  it('keeps active public, active hidden, and empty hidden categories; hides empty/archived-only public ones', () => {
    // Active products already exclude archived products, so c5 has no entry here.
    expect(
      filterCategoryVisibilityList(categories, [
        { categoryId: 'c1' },
        { categoryId: 'c2' },
        { categoryId: null }
      ])
    ).toEqual([
      { id: 'c1', name: 'Active public', isPublic: true },
      { id: 'c2', name: 'Active hidden', isPublic: false },
      { id: 'c4', name: 'Empty hidden', isPublic: false }
    ]);
  });

  it('keeps only hidden categories when there are no active products', () => {
    expect(filterCategoryVisibilityList(categories, [])).toEqual([
      { id: 'c2', name: 'Active hidden', isPublic: false },
      { id: 'c4', name: 'Empty hidden', isPublic: false }
    ]);
  });

  it('returns an empty list for empty category input', () => {
    expect(filterCategoryVisibilityList([], [])).toEqual([]);
    expect(filterCategoryVisibilityList([], [{ categoryId: 'c1' }])).toEqual([]);
  });
});
