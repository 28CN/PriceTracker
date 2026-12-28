import { describe, expect, it } from 'vitest';

import { DEFAULT_EXPERIMENTAL_FEATURES } from './experimental';
import { DEFAULT_FUEL_PREFERENCE } from './fuelPreference';
import { parseLayoutPreferences } from './layoutPreferences';

describe('parseLayoutPreferences', () => {
  it('returns defaults for empty or missing rows', () => {
    const expected = {
      theme: null,
      currency: null,
      categoryLayout: null,
      experimental: DEFAULT_EXPERIMENTAL_FEATURES,
      diecastHidden: [],
      savedComparisons: [],
      fuel: DEFAULT_FUEL_PREFERENCE
    };
    expect(parseLayoutPreferences(null)).toEqual(expected);
    expect(parseLayoutPreferences([])).toEqual(expected);
  });

  it('parses all layout and feature flags from a single multi-key query result', () => {
    const parsed = parseLayoutPreferences([
      { key: 'theme', value: 'paper' },
      { key: 'currency', value: { currency: 'RMB' } },
      {
        key: 'category_layout',
        value: { pinned: ['Pantry', 123], otherOrder: ['Toys'] }
      },
      { key: 'experimental', value: { diecastBoard: true, collection: true } },
      { key: 'diecast_hidden', value: ['hw-2026-civic', 'hw-2026-civic', 'bad id!'] },
      {
        key: 'saved_comparisons',
        value: [
          {
            id: 'cmp-1',
            name: 'Coffee',
            compareBy: 'unit',
            productIds: ['p1', 'p2'],
            updatedAt: '2026-12-27T00:00:00.000Z'
          }
        ]
      },
      { key: 'fuel', value: { suburb: 'Subiaco', fuelType: 2 } },
      { key: 'unrelated_key', value: 'ignored' }
    ]);

    expect(parsed).toEqual({
      theme: 'paper',
      currency: 'RMB',
      categoryLayout: { pinned: ['Pantry'], otherOrder: ['Toys'] },
      experimental: {
        ...DEFAULT_EXPERIMENTAL_FEATURES,
        diecastBoard: true,
        collection: true
      },
      diecastHidden: ['hw-2026-civic'],
      savedComparisons: [
        {
          id: 'cmp-1',
          name: 'Coffee',
          compareBy: 'unit',
          productIds: ['p1', 'p2'],
          updatedAt: '2026-12-27T00:00:00.000Z'
        }
      ],
      fuel: { suburb: 'Subiaco', fuelType: 2 }
    });
  });

  it('ignores invalid preference values safely', () => {
    const parsed = parseLayoutPreferences([
      { key: 'theme', value: 'not-a-theme' },
      { key: 'currency', value: 'USD' },
      { key: 'category_layout', value: null },
      { key: 'experimental', value: { diecastBoard: 'nope', atAShop: 1 } },
      { key: 'diecast_hidden', value: 'not-an-array' },
      { key: 'saved_comparisons', value: [{ id: '', name: 'bad' }] },
      { key: 'fuel', value: { suburb: 'Bad<script>', fuelType: 999 } }
    ]);

    expect(parsed).toEqual({
      theme: null,
      currency: null,
      categoryLayout: null,
      experimental: DEFAULT_EXPERIMENTAL_FEATURES,
      diecastHidden: [],
      savedComparisons: [],
      fuel: DEFAULT_FUEL_PREFERENCE
    });
  });
});
