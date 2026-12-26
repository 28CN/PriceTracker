import { describe, expect, it } from 'vitest';

import {
  DEFAULT_EXPERIMENTAL_FEATURES,
  EXPERIMENTAL_FEATURE_KEYS,
  EXPERIMENTAL_FEATURE_META,
  hasAnyExperimentalFeature,
  mergeExperimentalFeatures,
  parseExperimentalPatch,
  parseExperimentalPreferences
} from './experimental';

describe('experimental preferences', () => {
  it('defines metadata for every experimental feature key', () => {
    expect(EXPERIMENTAL_FEATURE_META.map((item) => item.key)).toEqual([
      ...EXPERIMENTAL_FEATURE_KEYS
    ]);
    expect(DEFAULT_EXPERIMENTAL_FEATURES).toEqual({
      diecastBoard: false,
      collection: false,
      atAShop: false,
      perthFuel: false,
      scanLookup: false,
      savedCompare: false,
      dealsWorthALook: false
    });
  });

  it('defaults all flags to false for empty or invalid values', () => {
    expect(parseExperimentalPreferences(null)).toEqual(DEFAULT_EXPERIMENTAL_FEATURES);
    expect(parseExperimentalPreferences(undefined)).toEqual(DEFAULT_EXPERIMENTAL_FEATURES);
    expect(parseExperimentalPreferences('true')).toEqual(DEFAULT_EXPERIMENTAL_FEATURES);
    expect(parseExperimentalPreferences([])).toEqual(DEFAULT_EXPERIMENTAL_FEATURES);
    expect(
      parseExperimentalPreferences({
        diecastBoard: 'yes',
        collection: 1,
        atAShop: null,
        perthFuel: {}
      })
    ).toEqual(DEFAULT_EXPERIMENTAL_FEATURES);
  });

  it('parses valid experimental feature flags and ignores unknown keys', () => {
    expect(
      parseExperimentalPreferences({
        diecastBoard: true,
        collection: false,
        atAShop: true,
        perthFuel: false,
        savedCompare: true,
        extra: 123
      })
    ).toEqual({
      diecastBoard: true,
      collection: false,
      atAShop: true,
      perthFuel: false,
      scanLookup: false,
      savedCompare: true,
      dealsWorthALook: false
    });
    expect(parseExperimentalPreferences({ collection: true })).toEqual({
      ...DEFAULT_EXPERIMENTAL_FEATURES,
      collection: true
    });
  });

  it('validates PUT patch payloads strictly', () => {
    expect(parseExperimentalPatch({ diecastBoard: true })).toEqual({ diecastBoard: true });
    expect(parseExperimentalPatch({ collection: true, perthFuel: false })).toEqual({
      collection: true,
      perthFuel: false
    });
    expect(parseExperimentalPatch({ atAShop: true })).toEqual({ atAShop: true });
    expect(parseExperimentalPatch({})).toBeNull();
    expect(parseExperimentalPatch(null)).toBeNull();
    expect(parseExperimentalPatch([])).toBeNull();
    expect(parseExperimentalPatch({ diecastBoard: 'true' })).toBeNull();
    expect(parseExperimentalPatch({ collection: true, atAShop: 'yes' })).toBeNull();
    expect(parseExperimentalPatch({ otherFlag: true })).toBeNull();
  });

  it('merges partial patches without clobbering sibling flags', () => {
    const start = {
      ...DEFAULT_EXPERIMENTAL_FEATURES,
      diecastBoard: true
    };
    expect(mergeExperimentalFeatures(start, { collection: true })).toEqual({
      diecastBoard: true,
      collection: true,
      atAShop: false,
      perthFuel: false,
      scanLookup: false,
      savedCompare: false,
      dealsWorthALook: false
    });
    expect(mergeExperimentalFeatures(start, {})).toEqual(start);
    expect(mergeExperimentalFeatures(start, { diecastBoard: false, perthFuel: true })).toEqual({
      diecastBoard: false,
      collection: false,
      atAShop: false,
      perthFuel: true,
      scanLookup: false,
      savedCompare: false,
      dealsWorthALook: false
    });
  });

  it('reports whether any experimental feature is enabled', () => {
    expect(hasAnyExperimentalFeature(DEFAULT_EXPERIMENTAL_FEATURES)).toBe(false);
    expect(
      hasAnyExperimentalFeature({
        ...DEFAULT_EXPERIMENTAL_FEATURES,
        atAShop: true
      })
    ).toBe(true);
  });
});
