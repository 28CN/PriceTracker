import { describe, expect, it } from 'vitest';

import {
  DEFAULT_FUEL_PREFERENCE,
  FUEL_PREFERENCE_KEY,
  cleanSuburbName,
  fetchFuelPreference,
  parseFuelPreference
} from './fuelPreference';

describe('fuelPreference', () => {
  it('parses valid fuel preferences and rejects invalid payloads', () => {
    expect(parseFuelPreference({ suburb: 'Como', fuelType: 6 })).toEqual({ suburb: 'Como', fuelType: 6 });
    expect(parseFuelPreference({ suburb: null, fuelType: 1 })).toEqual({ suburb: null, fuelType: 1 });
    expect(parseFuelPreference({ suburb: '', fuelType: 4 })).toEqual({ suburb: null, fuelType: 4 });
    expect(parseFuelPreference({ suburb: 'St James', fuelType: 2 })).toEqual({ suburb: 'St James', fuelType: 2 });
    expect(parseFuelPreference({ suburb: 'Como', fuelType: 99 })).toBeNull();
    expect(parseFuelPreference({ suburb: '<script>', fuelType: 1 })).toBeNull();
    expect(parseFuelPreference('Como')).toBeNull();
    expect(parseFuelPreference(null)).toBeNull();
  });

  it('cleans suburb names safely', () => {
    expect(cleanSuburbName('  South   Perth  ')).toBe('South Perth');
    expect(cleanSuburbName("O'Connor")).toBe("O'Connor");
    expect(cleanSuburbName('   ')).toBeNull();
    expect(cleanSuburbName('A'.repeat(81))).toBeNull();
  });

  it('reads fuel preference from user_preferences and falls back to default', async () => {
    const queries: Array<[string, unknown]> = [];
    const fakeSupabase = {
      from: () => ({
        select: () => {
          const chain = {
            eq(col: string, val: unknown) {
              queries.push([col, val]);
              return chain;
            },
            maybeSingle: async () => ({ data: { value: { suburb: 'Subiaco', fuelType: 6 } }, error: null })
          };
          return chain;
        }
      })
    };

    const pref = await fetchFuelPreference(fakeSupabase as never, 'user-1');
    expect(pref).toEqual({ suburb: 'Subiaco', fuelType: 6 });
    expect(queries).toEqual([
      ['user_id', 'user-1'],
      ['key', FUEL_PREFERENCE_KEY]
    ]);

    const emptySupabase = {
      from: () => ({
        select: () => {
          const chain = {
            eq: () => chain,
            maybeSingle: async () => ({ data: null, error: null })
          };
          return chain;
        }
      })
    };
    expect(await fetchFuelPreference(emptySupabase as never, 'user-2')).toEqual(DEFAULT_FUEL_PREFERENCE);
  });
});
