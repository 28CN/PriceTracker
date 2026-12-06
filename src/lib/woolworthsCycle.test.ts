import { describe, expect, it } from 'vitest';

import type { PricePoint } from './priceInsight';
import {
  formatWoolworthsCycleHint,
  isWoolworthsLink,
  predictWoolworthsHalfPrice
} from './woolworthsCycle';

const DAY_MS = 86_400_000;
const WOOLWORTHS_URL = 'https://www.woolworths.com.au/shop/productdetails/36066/tim-tam';

/**
 * Build a weekly-sampled Woolworths history anchored to Wednesday promo weeks
 * in Australia/Sydney. `baseWed` is a Wednesday YYYY-MM-DD; `saleWeeks` lists
 * promo week offsets (0, 4, 8, ...) that drop to `salePrice` (default $5).
 */
function buildWeeklySeries(options: {
  baseWed: string;
  totalWeeks: number;
  saleWeeks: readonly number[];
  usualPrice?: number;
  salePrice?: number;
  extraPriceByWeek?: ReadonlyMap<number, number>;
}): PricePoint[] {
  const {
    baseWed,
    totalWeeks,
    saleWeeks,
    usualPrice = 10,
    salePrice = 5,
    extraPriceByWeek
  } = options;
  const saleSet = new Set(saleWeeks);
  const [y, m, d] = baseWed.split('-').map(Number);
  const baseUtcMs = Date.UTC(y, m - 1, d, 2, 0, 0); // ~12:00/13:00 Sydney on Wednesday
  const points: PricePoint[] = [];

  for (let week = 0; week < totalWeeks; week += 1) {
    const price = extraPriceByWeek?.get(week) ?? (saleSet.has(week) ? salePrice : usualPrice);
    // Two checks per promo week (Thu and Mon) matching the app's Mon/Thu crawl rhythm.
    points.push({
      at: new Date(baseUtcMs + (week * 7 + 1) * DAY_MS).toISOString(),
      price
    });
    points.push({
      at: new Date(baseUtcMs + (week * 7 + 5) * DAY_MS).toISOString(),
      price
    });
  }

  return points;
}

describe('isWoolworthsLink', () => {
  it('accepts Woolworths URLs and labels and rejects other shops', () => {
    expect(isWoolworthsLink('Woolworths', WOOLWORTHS_URL)).toBe(true);
    expect(isWoolworthsLink(null, WOOLWORTHS_URL)).toBe(true);
    expect(isWoolworthsLink('Woolworths', null)).toBe(true);
    expect(isWoolworthsLink('woolworths', '')).toBe(true);

    expect(isWoolworthsLink('Coles', 'https://www.coles.com.au/product/123')).toBe(false);
    expect(isWoolworthsLink('Coles', null)).toBe(false);
    expect(isWoolworthsLink('Kmart', null)).toBe(false);
    expect(isWoolworthsLink(null, null)).toBe(false);
    // Authoritative non-Woolworths URL overrides a misleading shop name.
    expect(isWoolworthsLink('Woolworths', 'https://www.coles.com.au/product/123')).toBe(false);
    expect(isWoolworthsLink('Woolworths', 'https://example.com/item')).toBe(false);
  });
});

describe('predictWoolworthsHalfPrice', () => {
  it('detects a clear 4-week half-price rhythm and suggests the next likely window', () => {
    // Base Wed: 2026-09-02. Half-price weeks: 0 (2 Sep), 4 (30 Sep), 8 (28 Oct).
    // Next expected half-price week: week 12 (Wed 25 Nov - Tue 1 Dec).
    const points = buildWeeklySeries({
      baseWed: '2026-09-02',
      totalWeeks: 11,
      saleWeeks: [0, 4, 8]
    });
    const now = new Date('2026-11-16T02:00:00Z'); // Mon 16 Nov (9 days before Wed 25 Nov)

    const result = predictWoolworthsHalfPrice(
      { shop: 'Woolworths', url: WOOLWORTHS_URL, points },
      now
    );

    expect(result).not.toBeNull();
    expect(result!.cycleWeeks).toBe(4);
    expect(result!.gapRangeWeeks).toEqual({ min: 4, max: 4 });
    expect(result!.eventsCount).toBe(3);
    expect(result!.typicalDiscount).toBe(0.5);
    expect(result!.nextWindowStart).toBe('2026-11-25');
    expect(result!.nextWindowEnd).toBe('2026-12-01');
    expect(result!.status).toBe('upcoming');
  });

  it('marks the cycle due shortly before and during the expected promo week', () => {
    const points = buildWeeklySeries({
      baseWed: '2026-09-02',
      totalWeeks: 12,
      saleWeeks: [0, 4, 8]
    });
    // Mon 23 Nov is 2 days before Wed 25 Nov.
    const beforeWed = predictWoolworthsHalfPrice(
      { shop: 'Woolworths', url: WOOLWORTHS_URL, points },
      new Date('2026-11-23T02:00:00Z')
    );
    expect(beforeWed?.status).toBe('due');
    expect(beforeWed?.nextWindowStart).toBe('2026-11-25');

    // Fri 27 Nov is inside Wed 25 Nov - Tue 1 Dec.
    const duringWeek = predictWoolworthsHalfPrice(
      { shop: 'Woolworths', url: WOOLWORTHS_URL, points },
      new Date('2026-11-27T02:00:00Z')
    );
    expect(duringWeek?.status).toBe('due');
    expect(duringWeek?.nextWindowStart).toBe('2026-11-25');
  });

  it('marks on_now when the current promo week is already half price and advances next window', () => {
    const points = buildWeeklySeries({
      baseWed: '2026-09-02',
      totalWeeks: 13,
      saleWeeks: [0, 4, 8, 12]
    });
    // Thu 26 Nov is inside week 12 (Wed 25 Nov - Tue 1 Dec), which is half price.
    const result = predictWoolworthsHalfPrice(
      { shop: 'Woolworths', url: WOOLWORTHS_URL, points },
      new Date('2026-11-26T04:00:00Z')
    );

    expect(result).not.toBeNull();
    expect(result!.status).toBe('on_now');
    expect(result!.eventsCount).toBe(4);
    expect(result!.nextWindowStart).toBe('2026-12-23');
    expect(result!.nextWindowEnd).toBe('2026-12-29');
  });

  it('supports clear 3-week and 5-week cycles, near-50% prices, and intermediate minor sales', () => {
    // 3-week cycle with near-half-price ($2.35 on $4.50 = 47.8% off) and a minor 25% sale in week 4.
    const threeWeek = buildWeeklySeries({
      baseWed: '2026-08-19',
      totalWeeks: 10,
      saleWeeks: [2, 5, 8],
      usualPrice: 4.5,
      salePrice: 2.35,
      extraPriceByWeek: new Map([[4, 3.35]])
    });
    const res3 = predictWoolworthsHalfPrice(
      { shop: 'Woolworths', url: WOOLWORTHS_URL, points: threeWeek },
      new Date('2026-10-28T02:00:00Z')
    );
    expect(res3?.cycleWeeks).toBe(3);
    expect(res3?.nextWindowStart).toBe('2026-11-04');

    // 5-week cycle.
    const fiveWeek = buildWeeklySeries({
      baseWed: '2026-08-05',
      totalWeeks: 13,
      saleWeeks: [0, 5, 10]
    });
    const res5 = predictWoolworthsHalfPrice(
      { shop: 'Woolworths', url: WOOLWORTHS_URL, points: fiveWeek },
      new Date('2026-11-02T02:00:00Z')
    );
    expect(res5?.cycleWeeks).toBe(5);
    expect(res5?.nextWindowStart).toBe('2026-11-18');
  });

  it('tracks half-price events across a permanent usual-price rise', () => {
    const points = buildWeeklySeries({
      baseWed: '2026-09-02',
      totalWeeks: 11,
      saleWeeks: [0, 4, 8],
      usualPrice: 10,
      salePrice: 5,
      extraPriceByWeek: new Map([
        [5, 12],
        [6, 12],
        [7, 12],
        [8, 6],
        [9, 12],
        [10, 12]
      ])
    });
    const result = predictWoolworthsHalfPrice(
      { shop: 'Woolworths', url: WOOLWORTHS_URL, points },
      new Date('2026-11-16T02:00:00Z')
    );
    expect(result).not.toBeNull();
    expect(result!.cycleWeeks).toBe(4);
    expect(result!.eventsCount).toBe(3);
    expect(result!.events[2].usualPrice).toBe(12);
    expect(result!.events[2].price).toBe(6);
  });

  it('returns null for non-Woolworths shops even with a perfect 4-week half-price rhythm', () => {
    const points = buildWeeklySeries({
      baseWed: '2026-09-02',
      totalWeeks: 11,
      saleWeeks: [0, 4, 8]
    });
    const now = new Date('2026-11-16T02:00:00Z');

    expect(
      predictWoolworthsHalfPrice({ shop: 'Coles', url: 'https://www.coles.com.au/p/1', points }, now)
    ).toBeNull();
    expect(
      predictWoolworthsHalfPrice({ shop: 'Kmart', url: 'https://www.kmart.com.au/p/1', points }, now)
    ).toBeNull();
    expect(predictWoolworthsHalfPrice({ shop: null, url: null, points }, now)).toBeNull();
  });

  it('returns null when specials are not actually half price', () => {
    const now = new Date('2026-11-16T02:00:00Z');

    // 40% off ($6 on $10) every 4 weeks -> not half price.
    const fortyOff = buildWeeklySeries({
      baseWed: '2026-09-02',
      totalWeeks: 11,
      saleWeeks: [0, 4, 8],
      usualPrice: 10,
      salePrice: 6
    });
    expect(
      predictWoolworthsHalfPrice({ shop: 'Woolworths', url: WOOLWORTHS_URL, points: fortyOff }, now)
    ).toBeNull();

    // 30% off ($7 on $10) every 4 weeks -> not half price.
    const thirtyOff = buildWeeklySeries({
      baseWed: '2026-09-02',
      totalWeeks: 11,
      saleWeeks: [0, 4, 8],
      usualPrice: 10,
      salePrice: 7
    });
    expect(
      predictWoolworthsHalfPrice({ shop: 'Woolworths', url: WOOLWORTHS_URL, points: thirtyOff }, now)
    ).toBeNull();

    // Only 2 half-price events plus a 30% off event -> fewer than 3 half-price events.
    const mixed = buildWeeklySeries({
      baseWed: '2026-09-02',
      totalWeeks: 11,
      saleWeeks: [0, 8],
      usualPrice: 10,
      salePrice: 5,
      extraPriceByWeek: new Map([[4, 7]])
    });
    expect(
      predictWoolworthsHalfPrice({ shop: 'Woolworths', url: WOOLWORTHS_URL, points: mixed }, now)
    ).toBeNull();

    // Extreme 80% clearance ($2 on $10) -> outside half-price band.
    const clearance = buildWeeklySeries({
      baseWed: '2026-09-02',
      totalWeeks: 11,
      saleWeeks: [0, 4, 8],
      usualPrice: 10,
      salePrice: 2
    });
    expect(
      predictWoolworthsHalfPrice({ shop: 'Woolworths', url: WOOLWORTHS_URL, points: clearance }, now)
    ).toBeNull();
  });

  it('returns null for fewer than 3 events or irregular / out-of-range gaps', () => {
    const now = new Date('2026-11-16T02:00:00Z');

    // Only 2 half-price events.
    const onlyTwo = buildWeeklySeries({
      baseWed: '2026-09-30',
      totalWeeks: 7,
      saleWeeks: [0, 4]
    });
    expect(
      predictWoolworthsHalfPrice({ shop: 'Woolworths', url: WOOLWORTHS_URL, points: onlyTwo }, now)
    ).toBeNull();

    // Two consecutive half-price weeks (0, 1) plus week 5 = only 2 distinct events, not 3.
    const consecutiveTwoWeek = buildWeeklySeries({
      baseWed: '2026-09-30',
      totalWeeks: 7,
      saleWeeks: [0, 1, 5]
    });
    expect(
      predictWoolworthsHalfPrice(
        { shop: 'Woolworths', url: WOOLWORTHS_URL, points: consecutiveTwoWeek },
        now
      )
    ).toBeNull();

    // Irregular gaps: 3 weeks then 5 weeks (spread of 2 with no repeated cadence).
    const spreadTwo = buildWeeklySeries({
      baseWed: '2026-09-02',
      totalWeeks: 11,
      saleWeeks: [0, 3, 8]
    });
    expect(
      predictWoolworthsHalfPrice({ shop: 'Woolworths', url: WOOLWORTHS_URL, points: spreadTwo }, now)
    ).toBeNull();

    // Irregular gaps: 4 weeks then 8 weeks.
    const hugeGap = buildWeeklySeries({
      baseWed: '2026-08-05',
      totalWeeks: 15,
      saleWeeks: [0, 4, 12]
    });
    expect(
      predictWoolworthsHalfPrice({ shop: 'Woolworths', url: WOOLWORTHS_URL, points: hugeGap }, now)
    ).toBeNull();

    // Irregular gaps: 3, 4, 5 (all different, spread 2).
    const allDifferent = buildWeeklySeries({
      baseWed: '2026-08-05',
      totalWeeks: 15,
      saleWeeks: [0, 3, 7, 12]
    });
    expect(
      predictWoolworthsHalfPrice({ shop: 'Woolworths', url: WOOLWORTHS_URL, points: allDifferent }, now)
    ).toBeNull();

    // Out-of-range 2-week cycle.
    const tooFrequent = buildWeeklySeries({
      baseWed: '2026-09-30',
      totalWeeks: 7,
      saleWeeks: [0, 2, 4]
    });
    expect(
      predictWoolworthsHalfPrice({ shop: 'Woolworths', url: WOOLWORTHS_URL, points: tooFrequent }, now)
    ).toBeNull();

    // Out-of-range 6-week cycle.
    const tooSlow = buildWeeklySeries({
      baseWed: '2026-07-15',
      totalWeeks: 17,
      saleWeeks: [0, 6, 12]
    });
    expect(
      predictWoolworthsHalfPrice({ shop: 'Woolworths', url: WOOLWORTHS_URL, points: tooSlow }, now)
    ).toBeNull();
  });

  it('returns null for a stale series and never invents dates past a missed window', () => {
    // 1. Stale observations: last check was > 14 days ago even though the next window is upcoming.
    const staleObs = buildWeeklySeries({
      baseWed: '2026-09-02',
      totalWeeks: 9, // last check is Mon 2 Nov (week 8)
      saleWeeks: [0, 4, 8]
    });
    expect(
      predictWoolworthsHalfPrice(
        { shop: 'Woolworths', url: WOOLWORTHS_URL, points: staleObs },
        new Date('2026-11-20T02:00:00Z') // 18 days after last check
      )
    ).toBeNull();

    // 2. Fresh observations continuing past a missed predicted window (Wed 25 Nov - Tue 1 Dec passed with $10).
    const missedWindow = buildWeeklySeries({
      baseWed: '2026-09-02',
      totalWeeks: 14, // checks up to early Dec at $10
      saleWeeks: [0, 4, 8]
    });
    expect(
      predictWoolworthsHalfPrice(
        { shop: 'Woolworths', url: WOOLWORTHS_URL, points: missedWindow },
        new Date('2026-12-03T02:00:00Z') // Thu 3 Dec, after Tue 1 Dec ended without half price
      )
    ).toBeNull();
  });

  it('resolves ties deterministically (adjacent gap ties, duplicate timestamps, and usual-price ties)', () => {
    // Adjacent gap tie: [3, 4] -> conservatively resolves to 4 weeks.
    const tie34 = buildWeeklySeries({
      baseWed: '2026-09-09',
      totalWeeks: 10,
      saleWeeks: [0, 3, 7]
    });
    const res34 = predictWoolworthsHalfPrice(
      { shop: 'Woolworths', url: WOOLWORTHS_URL, points: tie34 },
      new Date('2026-11-16T02:00:00Z')
    );
    expect(res34).not.toBeNull();
    expect(res34!.cycleWeeks).toBe(4);
    expect(res34!.gapRangeWeeks).toEqual({ min: 3, max: 4 });
    expect(res34!.nextWindowStart).toBe('2026-11-25');

    // Adjacent gap tie: [4, 5] -> conservatively resolves to 5 weeks.
    const tie45 = buildWeeklySeries({
      baseWed: '2026-08-26',
      totalWeeks: 12,
      saleWeeks: [0, 4, 9]
    });
    const res45 = predictWoolworthsHalfPrice(
      { shop: 'Woolworths', url: WOOLWORTHS_URL, points: tie45 },
      new Date('2026-11-16T02:00:00Z')
    );
    expect(res45).not.toBeNull();
    expect(res45!.cycleWeeks).toBe(5);
    expect(res45!.gapRangeWeeks).toEqual({ min: 4, max: 5 });
    expect(res45!.nextWindowStart).toBe('2026-12-02');

    // Multi-gap frequency tie: [3, 3, 4, 4] -> conservatively resolves to 4 weeks.
    const tie3344 = buildWeeklySeries({
      baseWed: '2026-07-29',
      totalWeeks: 16,
      saleWeeks: [0, 3, 6, 10, 14]
    });
    const res3344 = predictWoolworthsHalfPrice(
      { shop: 'Woolworths', url: WOOLWORTHS_URL, points: tie3344 },
      new Date('2026-11-16T02:00:00Z')
    );
    expect(res3344).not.toBeNull();
    expect(res3344!.cycleWeeks).toBe(4);
    expect(res3344!.gapRangeWeeks).toEqual({ min: 3, max: 4 });

    // Duplicate same-timestamp / same-week observations do not double-count events.
    const dupPoints: PricePoint[] = [
      ...buildWeeklySeries({
        baseWed: '2026-09-02',
        totalWeeks: 11,
        saleWeeks: [0, 4, 8]
      }),
      { at: '2026-09-03T02:00:00.000Z', price: 10 },
      { at: '2026-09-03T02:00:00.000Z', price: 5 },
      { at: '2026-10-29T02:00:00.000Z', price: 5 }
    ];
    const resDup = predictWoolworthsHalfPrice(
      { shop: 'Woolworths', url: WOOLWORTHS_URL, points: dupPoints },
      new Date('2026-11-16T02:00:00Z')
    );
    expect(resDup?.eventsCount).toBe(3);
    expect(resDup?.cycleWeeks).toBe(4);
  });
});

describe('formatWoolworthsCycleHint', () => {
  it('formats plain-language chip labels and InfoTip explanations for each status', () => {
    const base = {
      cycleWeeks: 4,
      gapRangeWeeks: { min: 4, max: 4 },
      eventsCount: 4,
      events: [],
      typicalDiscount: 0.5,
      nextWindowStart: '2026-12-09',
      nextWindowEnd: '2026-12-15'
    };

    expect(formatWoolworthsCycleHint({ ...base, status: 'due' })).toEqual({
      label: 'Half price due',
      tipLabel: 'About Woolworths half-price cycle',
      tipText: 'Usually half price every 4 weeks at Woolworths (seen 4 times). Next likely week: 9–15 Dec.'
    });

    expect(formatWoolworthsCycleHint({ ...base, status: 'upcoming' })).toEqual({
      label: 'Half price often around 9 Dec',
      tipLabel: 'About Woolworths half-price cycle',
      tipText: 'Usually half price every 4 weeks at Woolworths (seen 4 times). Next likely week: 9–15 Dec.'
    });

    expect(
      formatWoolworthsCycleHint({
        ...base,
        gapRangeWeeks: { min: 3, max: 4 },
        nextWindowStart: '2026-12-30',
        nextWindowEnd: '2027-01-05',
        status: 'on_now'
      })
    ).toEqual({
      label: 'Half price often around 30 Dec',
      tipLabel: 'About Woolworths half-price cycle',
      tipText:
        'Half price this week at Woolworths. Usually repeats every 3–4 weeks (seen 4 times); next likely week: 30 Dec–5 Jan.'
    });
  });
});
