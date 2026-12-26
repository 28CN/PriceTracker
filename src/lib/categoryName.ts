import { clampText } from './validate';

export const CATEGORY_NAME_MAX_LENGTH = 60;
export const UNCATEGORISED_LABEL = 'Uncategorised';

export type CategoryNameValidation =
  | { ok: true; name: string }
  | { ok: false; error: string };

/**
 * Validates and trims a category name.
 * Rejects empty/whitespace-only names and names exceeding 60 characters.
 */
export function validateCategoryName(raw: unknown): CategoryNameValidation {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Category name is required.' };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: 'Category name is required.' };
  }
  const clamped = clampText(trimmed, CATEGORY_NAME_MAX_LENGTH);
  if (!clamped) {
    return {
      ok: false,
      error: `Category name must be ${CATEGORY_NAME_MAX_LENGTH} characters or less.`
    };
  }
  return { ok: true, name: clamped };
}

/**
 * Case-insensitive duplicate check for a user's category names.
 */
export function hasDuplicateCategoryName(
  candidateName: string,
  existing: readonly { id: string; name: string }[],
  excludeId?: string | null
): boolean {
  const key = candidateName.trim().toLowerCase();
  if (!key) return false;
  return existing.some(
    (cat) => cat.id !== excludeId && cat.name.trim().toLowerCase() === key
  );
}

/**
 * Keep only categories that have at least one active (non-archived) product.
 */
export function filterActiveCategories<T extends { id: string }>(
  categories: readonly T[],
  products: readonly { categoryId?: string | null }[]
): T[] {
  const activeIds = new Set<string>();
  for (const product of products) {
    if (product.categoryId) {
      activeIds.add(product.categoryId);
    }
  }
  if (activeIds.size === 0) return [];
  return categories.filter((category) => activeIds.has(category.id));
}

/**
 * Keep categories that have at least one active (non-archived) product,
 * or that the user has hidden from their public list (`isPublic === false`).
 */
export function filterCategoryVisibilityList<T extends { id: string; isPublic: boolean }>(
  categories: readonly T[],
  activeProducts: readonly { categoryId?: string | null }[]
): T[] {
  const activeIds = new Set<string>();
  for (const product of activeProducts) {
    if (product.categoryId) {
      activeIds.add(product.categoryId);
    }
  }
  return categories.filter(
    (category) => category.isPublic === false || activeIds.has(category.id)
  );
}
