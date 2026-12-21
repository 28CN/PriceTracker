import { CATEGORY_LAYOUT_KEY, parseCategoryLayout, type CategoryLayout } from './categoryLayout';
import {
  DEFAULT_EXPERIMENTAL_FEATURES,
  EXPERIMENTAL_PREFERENCE_KEY,
  parseExperimentalPreferences,
  type ExperimentalFeatures
} from './experimental';
import { CURRENCY_PREFERENCE_KEY, parseCurrencyPreference, type DisplayCurrency } from './fx';
import { requestCache } from './reactCache';
import { createServerSupabaseClient } from './supabase/server';
import { parseThemePreference, THEME_PREFERENCE_KEY } from './themePreference';
import type { ThemeId } from './theme';

export type LayoutPreferences = {
  theme: ThemeId | null;
  currency: DisplayCurrency | null;
  categoryLayout: CategoryLayout | null;
  experimental: ExperimentalFeatures;
};

const EMPTY_PREFERENCES: LayoutPreferences = {
  theme: null,
  currency: null,
  categoryLayout: null,
  experimental: { ...DEFAULT_EXPERIMENTAL_FEATURES }
};

const LAYOUT_PREFERENCE_KEYS = [
  THEME_PREFERENCE_KEY,
  CURRENCY_PREFERENCE_KEY,
  CATEGORY_LAYOUT_KEY,
  EXPERIMENTAL_PREFERENCE_KEY
] as const;

type PreferenceRow = {
  key?: unknown;
  value?: unknown;
};

export function parseLayoutPreferences(rows: readonly PreferenceRow[] | null | undefined): LayoutPreferences {
  if (!rows || rows.length === 0) {
    return {
      ...EMPTY_PREFERENCES,
      experimental: { ...DEFAULT_EXPERIMENTAL_FEATURES }
    };
  }
  let theme: ThemeId | null = null;
  let currency: DisplayCurrency | null = null;
  let categoryLayout: CategoryLayout | null = null;
  let experimental: ExperimentalFeatures = { ...DEFAULT_EXPERIMENTAL_FEATURES };

  for (const row of rows) {
    if (row.key === THEME_PREFERENCE_KEY) {
      theme = parseThemePreference(row.value);
    } else if (row.key === CURRENCY_PREFERENCE_KEY) {
      currency = parseCurrencyPreference(row.value);
    } else if (row.key === CATEGORY_LAYOUT_KEY) {
      categoryLayout = parseCategoryLayout(row.value);
    } else if (row.key === EXPERIMENTAL_PREFERENCE_KEY) {
      experimental = parseExperimentalPreferences(row.value);
    }
  }

  return { theme, currency, categoryLayout, experimental };
}

/**
 * Fetch theme, currency and category layout in a single user_preferences query,
 * deduplicated per Server Component request so RootLayout and HomePage share it.
 */
export const fetchLayoutPreferences = requestCache(
  async (userId: string): Promise<LayoutPreferences> => {
    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase
      .from('user_preferences')
      .select('key, value')
      .eq('user_id', userId)
      .in('key', [...LAYOUT_PREFERENCE_KEYS]);

    if (error) {
      console.error('[layoutPreferences] could not read user preferences:', error.message);
      return EMPTY_PREFERENCES;
    }

    return parseLayoutPreferences(data as PreferenceRow[] | null);
  }
);
