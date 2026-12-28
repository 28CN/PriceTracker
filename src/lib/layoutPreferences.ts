import { CATEGORY_LAYOUT_KEY, parseCategoryLayout, type CategoryLayout } from './categoryLayout';
import { DIECAST_HIDDEN_PREFERENCE_KEY, parseDiecastHidden } from './diecastHidden';
import {
  DEFAULT_EXPERIMENTAL_FEATURES,
  EXPERIMENTAL_PREFERENCE_KEY,
  parseExperimentalPreferences,
  type ExperimentalFeatures
} from './experimental';
import {
  DEFAULT_FUEL_PREFERENCE,
  FUEL_PREFERENCE_KEY,
  parseFuelPreference,
  type FuelPreference
} from './fuelPreference';
import { CURRENCY_PREFERENCE_KEY, parseCurrencyPreference, type DisplayCurrency } from './fx';
import { requestCache } from './reactCache';
import {
  parseSavedComparisons,
  SAVED_COMPARISONS_PREFERENCE_KEY,
  type SavedComparison
} from './savedComparisons';
import { createServerSupabaseClient } from './supabase/server';
import { parseThemePreference, THEME_PREFERENCE_KEY } from './themePreference';
import type { ThemeId } from './theme';

export type LayoutPreferences = {
  theme: ThemeId | null;
  currency: DisplayCurrency | null;
  categoryLayout: CategoryLayout | null;
  experimental: ExperimentalFeatures;
  diecastHidden: string[];
  savedComparisons: SavedComparison[];
  fuel: FuelPreference;
};

function emptyPreferences(): LayoutPreferences {
  return {
    theme: null,
    currency: null,
    categoryLayout: null,
    experimental: { ...DEFAULT_EXPERIMENTAL_FEATURES },
    diecastHidden: [],
    savedComparisons: [],
    fuel: { ...DEFAULT_FUEL_PREFERENCE }
  };
}

const LAYOUT_PREFERENCE_KEYS = [
  THEME_PREFERENCE_KEY,
  CURRENCY_PREFERENCE_KEY,
  CATEGORY_LAYOUT_KEY,
  EXPERIMENTAL_PREFERENCE_KEY,
  DIECAST_HIDDEN_PREFERENCE_KEY,
  SAVED_COMPARISONS_PREFERENCE_KEY,
  FUEL_PREFERENCE_KEY
] as const;

type PreferenceRow = {
  key?: unknown;
  value?: unknown;
};

export function parseLayoutPreferences(rows: readonly PreferenceRow[] | null | undefined): LayoutPreferences {
  if (!rows || rows.length === 0) {
    return emptyPreferences();
  }
  const parsed = emptyPreferences();

  for (const row of rows) {
    if (row.key === THEME_PREFERENCE_KEY) {
      parsed.theme = parseThemePreference(row.value);
    } else if (row.key === CURRENCY_PREFERENCE_KEY) {
      parsed.currency = parseCurrencyPreference(row.value);
    } else if (row.key === CATEGORY_LAYOUT_KEY) {
      parsed.categoryLayout = parseCategoryLayout(row.value);
    } else if (row.key === EXPERIMENTAL_PREFERENCE_KEY) {
      parsed.experimental = parseExperimentalPreferences(row.value);
    } else if (row.key === DIECAST_HIDDEN_PREFERENCE_KEY) {
      parsed.diecastHidden = parseDiecastHidden(row.value);
    } else if (row.key === SAVED_COMPARISONS_PREFERENCE_KEY) {
      parsed.savedComparisons = parseSavedComparisons(row.value);
    } else if (row.key === FUEL_PREFERENCE_KEY) {
      parsed.fuel = parseFuelPreference(row.value) ?? { ...DEFAULT_FUEL_PREFERENCE };
    }
  }

  return parsed;
}

/**
 * Fetch theme, currency, category layout, experimental flags, diecast hidden IDs,
 * saved comparisons and fuel settings in a single user_preferences query,
 * deduplicated per Server Component request.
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
      return emptyPreferences();
    }

    return parseLayoutPreferences(data as PreferenceRow[] | null);
  }
);
