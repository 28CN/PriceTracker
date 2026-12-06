import type { SupabaseClient } from '@supabase/supabase-js';

import { DEFAULT_FUEL_TYPE, isFuelType, type FuelTypeId } from './fuel';

export const FUEL_PREFERENCE_KEY = 'fuel';
export const FUEL_STORAGE_KEY = 'pt_fuel_pref_v1';

export type FuelPreference = {
  suburb: string | null;
  fuelType: FuelTypeId;
};

export const DEFAULT_FUEL_PREFERENCE: FuelPreference = {
  suburb: null,
  fuelType: DEFAULT_FUEL_TYPE
};

const MAX_SUBURB_LENGTH = 80;

export function cleanSuburbName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.replace(/\s+/g, ' ').trim();
  if (!trimmed || trimmed.length > MAX_SUBURB_LENGTH) return null;
  // Suburb names in WA are letters, spaces, hyphens, apostrophes.
  if (!/^[A-Za-z0-9\s'’.-]+$/.test(trimmed)) return null;
  return trimmed;
}

/**
 * Parse a fuel preference stored in user_preferences.value (jsonb).
 * Returns null when the payload is not a valid preference object.
 */
export function parseFuelPreference(value: unknown): FuelPreference | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const rawFuelType = record.fuelType;
  const fuelType = rawFuelType === undefined ? DEFAULT_FUEL_TYPE : rawFuelType;
  if (!isFuelType(fuelType)) return null;

  const rawSuburb = record.suburb;
  if (rawSuburb === null || rawSuburb === undefined || rawSuburb === '') {
    return { suburb: null, fuelType };
  }
  const suburb = cleanSuburbName(rawSuburb);
  if (!suburb) return null;
  return { suburb, fuelType };
}

/** Read a signed-in user's saved Perth suburb & fuel type from user_preferences. */
export async function fetchFuelPreference(
  supabase: Pick<SupabaseClient, 'from'>,
  userId: string
): Promise<FuelPreference> {
  const { data, error } = await supabase
    .from('user_preferences')
    .select('value')
    .eq('user_id', userId)
    .eq('key', FUEL_PREFERENCE_KEY)
    .maybeSingle();

  if (error) {
    console.error('[fuelPreference] could not read user preferences:', error.message);
    return DEFAULT_FUEL_PREFERENCE;
  }
  return parseFuelPreference(data?.value) ?? DEFAULT_FUEL_PREFERENCE;
}
