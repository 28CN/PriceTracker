import { describe, expect, it } from 'vitest';

import {
  MAX_DIECAST_HIDDEN_IDS,
  parseDiecastHidden,
  parseDiecastHiddenBody,
  toggleDiecastHiddenId
} from './diecastHidden';

describe('diecastHidden', () => {
  it('parses valid saved object and array values and removes duplicates/invalid entries', () => {
    expect(
      parseDiecastHidden({
        hiddenIds: ['hw-2027-b-civic-ek9', ' hw-2027-b-civic-ek9 ', 'bad id!', '', 42, 'mbx-2026-pg-holden-vf']
      })
    ).toEqual(['hw-2027-b-civic-ek9', 'mbx-2026-pg-holden-vf']);

    expect(parseDiecastHidden(['hw-2027-a-ferrari-308'])).toEqual(['hw-2027-a-ferrari-308']);
    expect(parseDiecastHidden(null)).toEqual([]);
    expect(parseDiecastHidden({ other: [] })).toEqual([]);
  });

  it('caps parsed lists at MAX_DIECAST_HIDDEN_IDS', () => {
    const many = Array.from({ length: MAX_DIECAST_HIDDEN_IDS + 20 }, (_, i) => `item-${i}`);
    expect(parseDiecastHidden({ hiddenIds: many })).toHaveLength(MAX_DIECAST_HIDDEN_IDS);
  });

  it('validates PUT request bodies strictly', () => {
    expect(parseDiecastHiddenBody({ hiddenIds: ['hw-2027-b-civic-ek9'] })).toEqual([
      'hw-2027-b-civic-ek9'
    ]);
    expect(parseDiecastHiddenBody({ hiddenIds: [] })).toEqual([]);
    expect(parseDiecastHiddenBody({ hiddenIds: 'hw-2027-b-civic-ek9' })).toBeNull();
    expect(parseDiecastHiddenBody(['hw-2027-b-civic-ek9'])).toBeNull();
    expect(parseDiecastHiddenBody(null)).toBeNull();
  });

  it('adds and removes IDs without mutating the source array', () => {
    const initial = ['hw-2027-b-civic-ek9'];
    const added = toggleDiecastHiddenId(initial, 'mbx-2026-pg-holden-vf', true);
    expect(added).toEqual(['hw-2027-b-civic-ek9', 'mbx-2026-pg-holden-vf']);
    expect(initial).toEqual(['hw-2027-b-civic-ek9']);

    // Adding an already-hidden ID is idempotent.
    expect(toggleDiecastHiddenId(added, 'hw-2027-b-civic-ek9', true)).toEqual(added);

    // Restoring removes it cleanly.
    expect(toggleDiecastHiddenId(added, 'hw-2027-b-civic-ek9', false)).toEqual([
      'mbx-2026-pg-holden-vf'
    ]);
  });
});
