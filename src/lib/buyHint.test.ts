import { describe, expect, it } from 'vitest';

import { buyHint } from './buyHint';
import type { PriceInsight } from './priceInsight';
import type { PricePosition, SaleCycle } from './watch';

const NOW = new Date('2026-12-06T04:00:00Z');

function insight(extra: Partial<PriceInsight> = {}): PriceInsight {
  return {
    verdict: 'no_discount',
    reasons: [],
    currentPrice: 10,
    allTimeLow: { at: '2026-10-01T00:00:00Z', price: 6 },
    isAllTimeLow: false,
    usualPrice: 10,
    discountVsUsual: 0,
    median30d: 10,
    median90d: 10,
    discountVsMedian90d: 0,
    sampleCount: 30,
    lastDrop: null,
    raise: null,
    ...extra
  };
}

const cycle = (next: string): SaleCycle => ({ everyDays: 28, next, depth: 0.5, sales: 4 });
const position = (level: PricePosition['level']): PricePosition => ({ level, days: 30, cheaperThanPct: 50 });
const base = { historyDays: 30, cycle: null, position: null, now: NOW };

describe('buyHint', () => {
  it('stays quiet without a price or enough history', () => {
    expect(buyHint({ ...base, insight: insight({ currentPrice: null }) })).toBeNull();
    expect(buyHint({ ...base, historyDays: 3, insight: insight({ verdict: 'insufficient_data' }) })).toBeNull();
  });

  it('says wait when the drop followed a raise', () => {
    expect(buyHint({ ...base, insight: insight({ verdict: 'fake_discount' }) })?.kind).toBe('wait');
  });

  it('says buy on a real sale and quotes the saving', () => {
    const hint = buyHint({ ...base, insight: insight({ verdict: 'real_discount', discountVsUsual: 0.25 }) });
    expect(hint?.kind).toBe('buy');
    expect(hint?.text).toContain('25%');
  });

  it('says buy at the all-time low', () => {
    expect(buyHint({ ...base, insight: insight({ isAllTimeLow: true }) })?.kind).toBe('buy');
  });

  it('says wait when a sale is due soon', () => {
    const hint = buyHint({ ...base, insight: insight(), cycle: cycle('2026-12-15') });
    expect(hint?.kind).toBe('wait');
    expect(hint?.text).toContain('15 Dec');
  });

  it('does not wait for a sale that is far off', () => {
    expect(buyHint({ ...base, insight: insight(), cycle: cycle('2027-01-20') })?.kind).toBe('fair');
  });

  it('does not wait when the price is already near the lowest', () => {
    const hint = buyHint({
      ...base,
      insight: insight({ currentPrice: 6.1, allTimeLow: { at: '2026-10-01T00:00:00Z', price: 6 } }),
      cycle: cycle('2026-12-15')
    });
    expect(hint?.kind).not.toBe('wait');
  });

  it('uses the 90-day position when there is no sale news', () => {
    expect(buyHint({ ...base, insight: insight(), position: position('low') })?.kind).toBe('buy');
    expect(buyHint({ ...base, insight: insight(), position: position('high') })?.kind).toBe('wait');
    expect(buyHint({ ...base, insight: insight(), position: position('middle') })?.kind).toBe('fair');
  });
});
