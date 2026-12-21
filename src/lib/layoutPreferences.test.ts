import { describe, expect, it } from 'vitest';

import { DEFAULT_EXPERIMENTAL_FEATURES } from './experimental';
import { parseLayoutPreferences } from './layoutPreferences';

describe('parseLayoutPreferences', () => {
  it('returns null defaults for empty or missing rows', () => {
    expect(parseLayoutPreferences(null)).toEqual({
      theme: null,
      currency: null,
      categoryLayout: null,
      experimental: DEFAULT_EXPERIMENTAL_FEATURES
    });
    expect(parseLayoutPreferences([])).toEqual({
      theme: null,
      currency: null,
      categoryLayout: null,
      experimental: DEFAULT_EXPERIMENTAL_FEATURES
    });
  });

  it('parses theme, currency, category layout and experimental flags from a single multi-key query result', () => {
    const parsed = parseLayoutPreferences([
      { key: 'theme', value: 'paper' },
      { key: 'currency', value: { currency: 'RMB' } },
      {
        key: 'category_layout',
        value: { pinned: ['Pantry', 123], otherOrder: ['Toys'] }
      },
      { key: 'experimental', value: { diecastBoard: true, collection: true } },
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
      }
    });
  });

  it('ignores invalid theme, currency or experimental values safely', () => {
    const parsed = parseLayoutPreferences([
      { key: 'theme', value: 'not-a-theme' },
      { key: 'currency', value: 'USD' },
      { key: 'category_layout', value: null },
      { key: 'experimental', value: { diecastBoard: 'nope', atAShop: 1 } }
    ]);

    expect(parsed).toEqual({
      theme: null,
      currency: null,
      categoryLayout: null,
      experimental: DEFAULT_EXPERIMENTAL_FEATURES
    });
  });
});
