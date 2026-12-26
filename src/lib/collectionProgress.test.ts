import { describe, expect, it } from 'vitest';

import { resolveCaseGroup } from './caseWave';
import {
  summariseCollectionProgress,
  type CollectionProgressRow
} from './collectionProgress';

const NOW_MS = Date.parse('2026-12-26T07:00:00.000Z');

function row(partial: Partial<CollectionProgressRow> & Pick<CollectionProgressRow, 'productId' | 'productName' | 'status'>): CollectionProgressRow {
  return {
    quantity: 1,
    brand: 'Hot Wheels',
    caseGroup: null,
    freshPrice: null,
    belowGoal: false,
    updatedAt: '2026-12-24T05:00:00.000Z',
    ...partial
  };
}

describe('summariseCollectionProgress', () => {
  it('returns null when no items are marked', () => {
    expect(summariseCollectionProgress([], NOW_MS)).toBeNull();
  });

  it('computes honest distinct found vs missing counts even when owned quantity > 1', () => {
    const summary = summariseCollectionProgress(
      [
        row({
          productId: 'p-1',
          productName: 'Hot Wheels 2026 Case A Lincoln',
          status: 'owned',
          quantity: 3,
          caseGroup: resolveCaseGroup('Hot Wheels 2026 Case A Lincoln', null),
          updatedAt: '2026-12-25T02:00:00.000Z'
        }),
        row({
          productId: 'p-2',
          productName: 'Hot Wheels 2026 Case A Porsche',
          status: 'wanted',
          caseGroup: resolveCaseGroup('Hot Wheels 2026 Case A Porsche', null),
          freshPrice: 2.5,
          belowGoal: true,
          updatedAt: '2026-12-10T02:00:00.000Z'
        }),
        row({
          productId: 'p-3',
          productName: 'Hot Wheels 2026 Case A Ferrari',
          status: 'wanted',
          caseGroup: resolveCaseGroup('Hot Wheels 2026 Case A Ferrari', null),
          freshPrice: 3.0,
          belowGoal: false,
          updatedAt: '2026-12-22T02:00:00.000Z'
        })
      ],
      NOW_MS
    );

    expect(summary).not.toBeNull();
    expect(summary?.foundCount).toBe(1);
    expect(summary?.missingCount).toBe(2);
    expect(summary?.totalCount).toBe(3);
    expect(summary?.pctFound).toBe(33);
    expect(summary?.ownedCarsTotal).toBe(3);
    expect(summary?.missingBelowGoalCount).toBe(1);
    expect(summary?.firstBelowGoalProductId).toBe('p-2');
    expect(summary?.missingCost).toBe(5.5);
    expect(summary?.pricedMissingCount).toBe(2);
    expect(summary?.updatedThisWeekCount).toBe(2);
    expect(summary?.latestUpdatedAt).toBe('2026-12-25T02:00:00.000Z');
    expect(summary?.headline).toBe('1 of 3 found');
    expect(summary?.showBreakdown).toBe(true);
    expect(summary?.groups).toHaveLength(1);
    expect(summary?.groups[0]).toMatchObject({
      brand: 'Hot Wheels',
      caseLabel: '2026 Case A',
      label: 'Hot Wheels · 2026 Case A',
      foundCount: 1,
      missingCount: 2,
      totalCount: 3,
      pctFound: 33,
      complete: false,
      missingBelowGoalCount: 1,
      missingCost: 5.5,
      pricedMissingCount: 2
    });
  });

  it('orders in-progress sets closest to completion first, then missing-only, then complete', () => {
    const caseA = resolveCaseGroup('Hot Wheels 2026 Case A', null);
    const caseB = resolveCaseGroup('Hot Wheels 2026 Case B', null);
    const caseC = resolveCaseGroup('Hot Wheels 2026 Case C', null);

    const summary = summariseCollectionProgress(
      [
        // Complete set: 2/2 found
        row({ productId: 'c1', productName: 'HW C1', status: 'owned', caseGroup: caseC }),
        row({ productId: 'c2', productName: 'HW C2', status: 'owned', caseGroup: caseC }),
        // In progress (67%): 2/3 found
        row({ productId: 'a1', productName: 'HW A1', status: 'owned', caseGroup: caseA }),
        row({ productId: 'a2', productName: 'HW A2', status: 'owned', caseGroup: caseA }),
        row({ productId: 'a3', productName: 'HW A3', status: 'wanted', caseGroup: caseA, freshPrice: 2 }),
        // In progress (50%): 1/2 found
        row({ productId: 'b1', productName: 'HW B1', status: 'owned', caseGroup: caseB }),
        row({ productId: 'b2', productName: 'HW B2', status: 'wanted', caseGroup: caseB, freshPrice: 3 }),
        // Missing-only brand (no cases)
        row({
          productId: 'm1',
          productName: 'Matchbox Moving Parts',
          status: 'wanted',
          brand: 'Matchbox',
          freshPrice: 4,
          belowGoal: true
        })
      ],
      NOW_MS
    );

    expect(summary?.groups.map((g) => g.label)).toEqual([
      'Hot Wheels · 2026 Case A',
      'Hot Wheels · 2026 Case B',
      'Matchbox',
      'Hot Wheels · 2026 Case C'
    ]);
    expect(summary?.groups[3].complete).toBe(true);
    expect(summary?.groups[2].caseLabel).toBeNull();
  });

  it('handles all-found and all-missing states cleanly and suppresses redundant single flat brand breakdown', () => {
    const allFound = summariseCollectionProgress(
      [
        row({ productId: 'o1', productName: 'Hot Wheels Basic 1', status: 'owned', updatedAt: null }),
        row({ productId: 'o2', productName: 'Hot Wheels Basic 2', status: 'owned', updatedAt: '' })
      ],
      NOW_MS
    );
    expect(allFound?.headline).toBe('All 2 marked items found');
    expect(allFound?.pctFound).toBe(100);
    expect(allFound?.showBreakdown).toBe(false);
    expect(allFound?.updatedThisWeekCount).toBe(0);
    expect(allFound?.latestUpdatedAt).toBeNull();

    const allMissing = summariseCollectionProgress(
      [
        row({ productId: 'w1', productName: 'Matchbox Basic', status: 'wanted', brand: 'Matchbox' })
      ],
      NOW_MS
    );
    expect(allMissing?.headline).toBe('1 item still missing');
    expect(allMissing?.pctFound).toBe(0);
    expect(allMissing?.showBreakdown).toBe(false);
  });

  it('picks the cheapest below-goal wanted item deterministically', () => {
    const summary = summariseCollectionProgress(
      [
        row({
          productId: 'p-expensive',
          productName: 'Alpha Car',
          status: 'wanted',
          freshPrice: 9,
          belowGoal: true
        }),
        row({
          productId: 'p-cheap',
          productName: 'Zeta Car',
          status: 'wanted',
          freshPrice: 2,
          belowGoal: true
        })
      ],
      NOW_MS
    );
    expect(summary?.firstBelowGoalProductId).toBe('p-cheap');
    expect(summary?.missingBelowGoalCount).toBe(2);
  });
});
