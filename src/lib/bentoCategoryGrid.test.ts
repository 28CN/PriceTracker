import { describe, expect, it } from 'vitest';

import {
  computeBentoCategoryLayouts,
  packBentoCategoryRows
} from './bentoCategoryGrid';

describe('packBentoCategoryRows (4-column wide desktop)', () => {
  it('returns empty array for empty input', () => {
    expect(packBentoCategoryRows([], 4)).toEqual([]);
  });

  it('expands a lone 3-item category to fill all 12 tracks with 3 card columns', () => {
    expect(packBentoCategoryRows([3], 4)).toEqual([
      { span: 12, cardCols: 3 }
    ]);
  });

  it('packs Household (3) + Pantry (1) onto one full row and keeps Electronics (1) compact', () => {
    expect(packBentoCategoryRows([3, 1, 1], 4)).toEqual([
      { span: 9, cardCols: 3 },
      { span: 3, cardCols: 1 },
      { span: 3, cardCols: 1 }
    ]);
  });

  it('packs four 1-item categories across one full row', () => {
    expect(packBentoCategoryRows([1, 1, 1, 1], 4)).toEqual([
      { span: 3, cardCols: 1 },
      { span: 3, cardCols: 1 },
      { span: 3, cardCols: 1 },
      { span: 3, cardCols: 1 }
    ]);
  });

  it('packs two 2-item categories side by side into a full row', () => {
    expect(packBentoCategoryRows([2, 2], 4)).toEqual([
      { span: 6, cardCols: 2 },
      { span: 6, cardCols: 2 }
    ]);
  });

  it('expands a 3-card mixed row [2, 1] to fill all 12 tracks (8 + 4)', () => {
    expect(packBentoCategoryRows([2, 1], 4)).toEqual([
      { span: 8, cardCols: 2 },
      { span: 4, cardCols: 1 }
    ]);
  });

  it('expands three 1-item categories [1, 1, 1] to fill all 12 tracks (4 + 4 + 4)', () => {
    expect(packBentoCategoryRows([1, 1, 1], 4)).toEqual([
      { span: 4, cardCols: 1 },
      { span: 4, cardCols: 1 },
      { span: 4, cardCols: 1 }
    ]);
  });

  it('keeps 4+ item categories full width and packs following small categories together', () => {
    expect(packBentoCategoryRows([6, 1, 2, 1], 4)).toEqual([
      { span: 12, cardCols: 4 },
      { span: 3, cardCols: 1 },
      { span: 6, cardCols: 2 },
      { span: 3, cardCols: 1 }
    ]);
  });

  it('preserves user order when 3 is followed by 2 instead of reordering', () => {
    expect(packBentoCategoryRows([3, 2, 1], 4)).toEqual([
      { span: 12, cardCols: 3 },
      { span: 8, cardCols: 2 },
      { span: 4, cardCols: 1 }
    ]);
  });

  it('keeps 1-card and 2-card partial rows proportional instead of stretching across 12 tracks', () => {
    expect(packBentoCategoryRows([1], 4)).toEqual([{ span: 3, cardCols: 1 }]);
    expect(packBentoCategoryRows([2], 4)).toEqual([{ span: 6, cardCols: 2 }]);
    expect(packBentoCategoryRows([1, 1], 4)).toEqual([
      { span: 3, cardCols: 1 },
      { span: 3, cardCols: 1 }
    ]);
  });

  it('clamps zero or non-finite counts safely to 1', () => {
    expect(packBentoCategoryRows([0, Number.NaN], 4)).toEqual([
      { span: 3, cardCols: 1 },
      { span: 3, cardCols: 1 }
    ]);
  });
});

describe('packBentoCategoryRows (3-column medium desktop)', () => {
  it('packs [3, 1, 1] with 3-item full width and two 1-item categories side by side', () => {
    expect(packBentoCategoryRows([3, 1, 1], 3)).toEqual([
      { span: 12, cardCols: 3 },
      { span: 4, cardCols: 1 },
      { span: 4, cardCols: 1 }
    ]);
  });

  it('packs [2, 1] onto one full 12-track row', () => {
    expect(packBentoCategoryRows([2, 1], 3)).toEqual([
      { span: 8, cardCols: 2 },
      { span: 4, cardCols: 1 }
    ]);
  });
});

describe('computeBentoCategoryLayouts', () => {
  it('marks 1-item categories as compactHead and returns both md and lg layouts', () => {
    expect(computeBentoCategoryLayouts([3, 1, 2])).toEqual([
      {
        md: { span: 12, cardCols: 3 },
        lg: { span: 9, cardCols: 3 },
        compactHead: false
      },
      {
        md: { span: 4, cardCols: 1 },
        lg: { span: 3, cardCols: 1 },
        compactHead: true
      },
      {
        md: { span: 8, cardCols: 2 },
        lg: { span: 6, cardCols: 2 },
        compactHead: false
      }
    ]);
  });
});
