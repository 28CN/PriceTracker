import { describe, expect, it } from 'vitest';

import {
  DEFAULT_EXPERIMENTAL_FEATURES,
  mergeExperimentalFeatures,
  parseExperimentalPatch,
  parseExperimentalPreferences
} from './experimental';

describe('experimental preferences', () => {
  it('defaults all flags to false for empty or invalid values', () => {
    expect(parseExperimentalPreferences(null)).toEqual(DEFAULT_EXPERIMENTAL_FEATURES);
    expect(parseExperimentalPreferences(undefined)).toEqual({ diecastBoard: false });
    expect(parseExperimentalPreferences('true')).toEqual({ diecastBoard: false });
    expect(parseExperimentalPreferences([])).toEqual({ diecastBoard: false });
    expect(parseExperimentalPreferences({ diecastBoard: 'yes' })).toEqual({ diecastBoard: false });
  });

  it('parses valid experimental feature flags and ignores unknown keys', () => {
    expect(parseExperimentalPreferences({ diecastBoard: true, extra: 123 })).toEqual({
      diecastBoard: true
    });
    expect(parseExperimentalPreferences({ diecastBoard: false })).toEqual({
      diecastBoard: false
    });
  });

  it('validates PUT patch payloads strictly', () => {
    expect(parseExperimentalPatch({ diecastBoard: true })).toEqual({ diecastBoard: true });
    expect(parseExperimentalPatch({ diecastBoard: false })).toEqual({ diecastBoard: false });
    expect(parseExperimentalPatch({})).toBeNull();
    expect(parseExperimentalPatch(null)).toBeNull();
    expect(parseExperimentalPatch([])).toBeNull();
    expect(parseExperimentalPatch({ diecastBoard: 'true' })).toBeNull();
    expect(parseExperimentalPatch({ otherFlag: true })).toBeNull();
  });

  it('merges partial patches onto existing state', () => {
    expect(mergeExperimentalFeatures({ diecastBoard: false }, { diecastBoard: true })).toEqual({
      diecastBoard: true
    });
    expect(mergeExperimentalFeatures({ diecastBoard: true }, {})).toEqual({
      diecastBoard: true
    });
  });
});
