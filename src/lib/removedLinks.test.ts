import { describe, expect, it } from 'vitest';

import { filterOutRemoved, isRemoved } from '@/lib/removedLinks';

describe('removedLinks', () => {
  it('treats rows with removed_at as removed', () => {
    expect(isRemoved({ removed_at: '2026-12-14T00:00:00Z' })).toBe(true);
    expect(isRemoved({ removed_at: null })).toBe(false);
    expect(isRemoved({})).toBe(false);
  });

  it('hides removed links and keeps the rest in order', () => {
    const rows = [
      { id: 'a', removed_at: null },
      { id: 'b', removed_at: '2026-12-14T00:00:00Z' },
      { id: 'c' }
    ];
    expect(filterOutRemoved(rows).map((row) => row.id)).toEqual(['a', 'c']);
    expect(filterOutRemoved(null)).toEqual([]);
  });
});
