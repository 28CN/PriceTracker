import { describe, expect, it } from 'vitest';

import type { PricePoint } from './priceInsight';
import {
  judgeItem,
  pricePosition,
  saleCalendar,
  saleCycle,
  saleCycleEarly,
  watchSections,
  weekMove,
  type WatchInput,
  type WatchItem
} from './watch';

const NOW = new Date('2026-11-26T04:00:00Z');
const day = (offset: number) => new Date(NOW.getTime() + offset * 86_400_000).toISOString();

/** Twice-weekly checks over `days`, usual $10, half price for a week every `every` days. */
function cycled(days: number, every: number, saleStart = 3): PricePoint[] {
  const points: PricePoint[] = [];
  for (let d = -days; d <= 0; d += 3.5) {
    const sinceStart = (((Math.round(d) + days - saleStart) % every) + every) % every;
    points.push({ at: day(Math.round(d)), price: sinceStart < 7 ? 5 : 10 });
  }
  return points;
}

describe('saleCycle', () => {
  it('finds a steady half-price rhythm and the next date', () => {
    const cycle = saleCycle(cycled(170, 28), NOW);
    expect(cycle).not.toBeNull();
    expect(cycle!.everyDays).toBeGreaterThanOrEqual(26);
    expect(cycle!.everyDays).toBeLessThanOrEqual(30);
    expect(cycle!.depth).toBeCloseTo(0.5, 1);
    expect(cycle!.next >= NOW.toISOString().slice(0, 10)).toBe(true);
  });

  it('does not guess from a flat price or a single sale', () => {
    const flat = Array.from({ length: 40 }, (_, i) => ({ at: day(-i * 3), price: 10 }));
    expect(saleCycle(flat, NOW)).toBeNull();
    const once = flat.map((p, i) => (i === 5 ? { ...p, price: 5 } : p));
    expect(saleCycle(once, NOW)).toBeNull();
  });
});

describe('weekMove', () => {
  const points = [
    { at: day(-20), price: 10 },
    { at: day(-8), price: 10 },
    { at: day(-1), price: 8 }
  ];
  it('compares with about a week ago', () => {
    expect(weekMove(points, 8, NOW)).toEqual({ from: 10, to: 8, change: -2, pct: -0.2 });
  });
  it('ignores tiny moves and missing history', () => {
    expect(weekMove(points, 10.02, NOW)).toBeNull();
    expect(weekMove([{ at: day(-2), price: 10 }], 8, NOW)).toBeNull();
    expect(weekMove([{ at: day(-40), price: 10 }], 8, NOW)).toBeNull();
    expect(weekMove(points, null, NOW)).toBeNull();
  });
});

describe('watchSections', () => {
  const base: WatchInput = {
    id: 'a',
    name: 'Tea',
    shop: 'Coles',
    url: null,
    price: 10,
    points: Array.from({ length: 30 }, (_, i) => ({ at: day(-60 + i * 2), price: 10 })),
    allTimeLow: { price: 8, at: day(-50) },
    backInStock: null
  };

  it('puts a real sale under Buy now and an upcoming sale under Wait', () => {
    const sale = judgeItem(
      { ...base, id: 'sale', price: 6, points: [...base.points, { at: day(0), price: 6 }] },
      NOW
    );
    const waiting = judgeItem({ ...base, id: 'wait', points: cycled(170, 28) }, NOW);
    const sections = watchSections([sale, { ...waiting, cycle: { everyDays: 28, next: day(5).slice(0, 10), depth: 0.5, sales: 6 } }], NOW);
    expect(sections.buyNow.map((item) => item.id)).toContain('sale');
    expect(sections.wait.map((item) => item.id)).toEqual(['wait']);
  });

  it('lists back in stock and weekly moves', () => {
    const back = judgeItem({ ...base, id: 'back', backInStock: { shop: 'Coles', at: day(-1) } }, NOW);
    const down = judgeItem(
      { ...base, id: 'down', price: 9, points: [...base.points, { at: day(0), price: 9 }] },
      NOW
    );
    const sections = watchSections([back, down], NOW);
    expect(sections.backInStock.map((item) => item.id)).toEqual(['back']);
    expect(sections.down.map((item) => item.id)).toEqual(['down']);
    expect(sections.up).toEqual([]);
    expect(sections.smallerPack).toEqual([]);
  });

  it('lists smaller pack items newest first', () => {
    const older = judgeItem(
      {
        ...base,
        id: 'older',
        smallerPack: { shop: 'Coles', was: '200 g', now: '180 g', since: day(-30) }
      },
      NOW
    );
    const newer = judgeItem(
      {
        ...base,
        id: 'newer',
        smallerPack: { shop: 'Woolworths', was: '1.25 L', now: '1 L', since: day(-5) }
      },
      NOW
    );
    const sections = watchSections([older, newer], NOW);
    expect(sections.smallerPack.map((item) => item.id)).toEqual(['newer', 'older']);
  });
});

describe('pricePosition', () => {
  // 10 distinct days within the last 90 days: 2 low ($5), 3 mid ($8), 5 high ($10).
  const spread: PricePoint[] = [
    { at: day(-50), price: 5 },
    { at: day(-45), price: 5 },
    { at: day(-40), price: 8 },
    { at: day(-35), price: 8 },
    { at: day(-30), price: 8 },
    { at: day(-25), price: 10 },
    { at: day(-20), price: 10 },
    { at: day(-15), price: 10 },
    { at: day(-10), price: 10 },
    { at: day(-5), price: 10 }
  ];

  it('classifies low, middle and high prices with cheaperThanPct', () => {
    expect(pricePosition(spread, 5, NOW)).toEqual({ level: 'low', days: 10, cheaperThanPct: 80 });
    expect(pricePosition(spread, 9, NOW)).toEqual({ level: 'middle', days: 10, cheaperThanPct: 50 });
    expect(pricePosition(spread, 10, NOW)).toEqual({ level: 'high', days: 10, cheaperThanPct: 0 });
  });

  it('applies the half-cent tolerance when comparing prices', () => {
    // 5.004 is within 0.005 of 5.00 so $5 days are not strictly cheaper.
    expect(pricePosition(spread, 5.004, NOW)).toEqual({ level: 'low', days: 10, cheaperThanPct: 80 });
    // 9.996 is within 0.005 of 10.00 so $10 days are not strictly dearer.
    expect(pricePosition(spread, 9.996, NOW)).toEqual({ level: 'high', days: 10, cheaperThanPct: 0 });
  });

  it('returns null for null current or fewer than 8 distinct days', () => {
    expect(pricePosition(spread, null, NOW)).toBeNull();
    const sevenDays = spread.slice(0, 7);
    expect(pricePosition(sevenDays, 8, NOW)).toBeNull();
    // Duplicate checks on the same day do not inflate the distinct day count.
    const dupDays = [...sevenDays, { at: day(-50), price: 5 }, { at: day(-45), price: 5 }];
    expect(pricePosition(dupDays, 8, NOW)).toBeNull();
  });

  it('ignores points older than 90 days and includes day -90', () => {
    const olderPoints = Array.from({ length: 10 }, (_, i) => ({ at: day(-120 + i), price: 2 }));
    const recentSeven = Array.from({ length: 7 }, (_, i) => ({ at: day(-20 + i * 2), price: 10 }));
    expect(pricePosition([...olderPoints, ...recentSeven], 10, NOW)).toBeNull();

    // Adding a point at exactly 90 days ago reaches 8 distinct days; older $2 points stay ignored.
    const withDay90 = [...olderPoints, { at: day(-90), price: 12 }, ...recentSeven];
    expect(pricePosition(withDay90, 10, NOW)).toEqual({ level: 'low', days: 8, cheaperThanPct: 13 });
  });

  it('attaches position in judgeItem', () => {
    const item = judgeItem(
      {
        id: 'pos',
        name: 'Coffee',
        shop: 'Coles',
        url: null,
        price: 5,
        points: spread,
        allTimeLow: { price: 5, at: day(-50) },
        backInStock: null
      },
      NOW
    );
    expect(item.position).toEqual({ level: 'low', days: 10, cheaperThanPct: 80 });
  });
});

describe('saleCalendar', () => {
  // NOW is Thu 2026-11-26 (UTC Monday of this week is 2026-11-23).
  function makeItem(id: string, name: string, next: string | null, extra: Partial<WatchItem> = {}): WatchItem {
    const base = judgeItem(
      {
        id,
        name,
        shop: 'Woolworths',
        url: null,
        price: 10,
        points: [],
        allTimeLow: null,
        backInStock: null
      },
      NOW
    );
    return {
      ...base,
      cycle: next ? { everyDays: 28, next, depth: 0.5, sales: 4 } : null,
      earlyCycle: null,
      ...extra
    };
  }

  it('groups upcoming sales by UTC week and sorts weeks and entries by date', () => {
    const items = [
      makeItem('later', 'Biscuits', '2026-12-10'), // Week of 7 Dec
      makeItem('next-late', 'Pasta', '2026-12-05'), // Next week (Sat)
      makeItem('this-sun', 'Coffee', '2026-11-29'), // This week (Sun)
      makeItem('next-mon', 'Tea', '2026-11-30'), // Next week (Mon)
      makeItem('this-today', 'Cereal', '2026-11-26'), // This week (Thu, today)
      makeItem('on-sale', 'Chips', '2026-12-08', { verdict: 'real_discount' }) // Still included
    ];

    const weeks = saleCalendar(items, NOW);
    expect(weeks.map((w) => ({ start: w.start, label: w.label }))).toEqual([
      { start: '2026-11-23', label: 'This week' },
      { start: '2026-11-30', label: 'Next week' },
      { start: '2026-12-07', label: 'Week of 7 Dec' }
    ]);
    expect(weeks[0].entries.map((e) => e.id)).toEqual(['this-today', 'this-sun']);
    expect(weeks[1].entries.map((e) => e.id)).toEqual(['next-mon', 'next-late']);
    expect(weeks[2].entries.map((e) => e.id)).toEqual(['on-sale', 'later']);
  });

  it('respects horizonDays and ignores past dates or missing cycles', () => {
    const items = [
      makeItem('none', 'Milk', null),
      makeItem('past', 'Bread', '2026-11-25'),
      makeItem('edge-in', 'Soap', '2027-01-21'), // +56 days
      makeItem('edge-out', 'Juice', '2027-01-22') // +57 days
    ];

    const weeks = saleCalendar(items, NOW, 56);
    expect(weeks).toHaveLength(1);
    expect(weeks[0].start).toBe('2027-01-18');
    expect(weeks[0].label).toBe('Week of 18 Jan');
    expect(weeks[0].entries.map((e) => e.id)).toEqual(['edge-in']);
  });

  it('returns an empty list when no items have upcoming cycles in the horizon', () => {
    expect(saleCalendar([], NOW)).toEqual([]);
    expect(saleCalendar([makeItem('none', 'Milk', null), makeItem('far', 'Soap', '2027-03-01')], NOW)).toEqual([]);
  });

  it('puts early guesses in the calendar flagged as maybe', () => {
    const early = makeItem('e', 'Tea', null, {
      earlyCycle: { everyDays: 28, next: '2026-12-02', depth: 0.5, sales: 2, early: true }
    });
    const weeks = saleCalendar([early, makeItem('s', 'Pasta', '2026-12-03')], NOW);
    const entries = weeks.flatMap((week) => week.entries);
    expect(entries.find((entry) => entry.id === 'e')?.early).toBe(true);
    expect(entries.find((entry) => entry.id === 's')?.early).toBe(false);
  });
});

describe('saleCycleEarly', () => {
  it('guesses from two sales one gap apart', () => {
    const points = cycled(45, 28);
    expect(saleCycle(points, NOW)).toBeNull();
    const guess = saleCycleEarly(points, NOW);
    expect(guess).not.toBeNull();
    expect(guess!.early).toBe(true);
    expect(guess!.sales).toBe(2);
    expect(guess!.everyDays).toBeGreaterThanOrEqual(26);
    expect(guess!.next >= NOW.toISOString().slice(0, 10)).toBe(true);
  });

  it('stays quiet for one sale or a flat price', () => {
    expect(saleCycleEarly(cycled(20, 28), NOW)).toBeNull();
    const flat = Array.from({ length: 40 }, (_, i) => ({ at: day(-i * 3), price: 10 }));
    expect(saleCycleEarly(flat, NOW)).toBeNull();
  });

  it('defers to the steady rhythm when there is one', () => {
    expect(saleCycleEarly(cycled(170, 28), NOW)).toBeNull();
  });
});

describe('judgeItem woolworthsHalfPrice', () => {
  it('attaches a Woolworths half-price prediction only for Woolworths items', () => {
    const points = cycled(112, 28);
    const woolworths = judgeItem(
      {
        id: 'ww',
        name: 'Tim Tam',
        shop: 'Woolworths',
        url: 'https://www.woolworths.com.au/shop/productdetails/36066',
        price: 10,
        points,
        allTimeLow: { price: 5, at: day(-28) },
        backInStock: null
      },
      NOW
    );
    const coles = judgeItem(
      {
        id: 'coles',
        name: 'Tim Tam',
        shop: 'Coles',
        url: 'https://www.coles.com.au/product/36066',
        price: 10,
        points,
        allTimeLow: { price: 5, at: day(-28) },
        backInStock: null
      },
      NOW
    );

    expect(woolworths.woolworthsHalfPrice).not.toBeNull();
    expect(woolworths.woolworthsHalfPrice!.cycleWeeks).toBe(4);
    expect(coles.woolworthsHalfPrice).toBeNull();
  });
});
