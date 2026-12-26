import { describe, expect, it } from 'vitest';

import {
  buildFuelCycleCue,
  summariseFuelHistory,
  weekdayShortForIsoDay,
  type FuelHistoryDay
} from '@/lib/fuelCycle';

function makeDay(day: string, medianCpl: number, fuelType: 1 | 2 | 4 | 6 = 1): FuelHistoryDay {
  return {
    day,
    fuelType,
    medianCpl,
    lowCpl: medianCpl - 2,
    stationCount: 12
  };
}

describe('summariseFuelHistory', () => {
  it('computes per-day median, low and station count per fuel type', () => {
    const summarised = summariseFuelHistory([
      { day: '2026-12-21', fuel_type: 1, price_cpl: 175.9 },
      { day: '2026-12-21', fuel_type: 1, price_cpl: 169.9 },
      { day: '2026-12-21', fuel_type: 1, price_cpl: 171.9 },
      { day: '2026-12-21', fuel_type: 4, price_cpl: 192.5 },
      { day: 'invalid', fuel_type: 1, price_cpl: 170 },
      { day: '2026-12-21', fuel_type: 1, price_cpl: -5 }
    ]);

    expect(summarised).toEqual([
      { day: '2026-12-21', fuelType: 1, medianCpl: 171.9, lowCpl: 169.9, stationCount: 3 },
      { day: '2026-12-21', fuelType: 4, medianCpl: 192.5, lowCpl: 192.5, stationCount: 1 }
    ]);
  });
});

describe('buildFuelCycleCue', () => {
  // 2026-12-21 = Mon, 22 = Tue, 23 = Wed, 24 = Thu, 25 = Fri, 26 = Sat, 27 = Sun, 28 = Mon
  const perthWeekCycle: FuelHistoryDay[] = [
    makeDay('2026-12-16', 213.9), // Wed peak
    makeDay('2026-12-17', 205.9), // Thu
    makeDay('2026-12-18', 197.9), // Fri
    makeDay('2026-12-19', 189.9), // Sat
    makeDay('2026-12-20', 181.9), // Sun
    makeDay('2026-12-21', 170.9), // Mon cheap
    makeDay('2026-12-22', 171.9), // Tue cheap
    makeDay('2026-12-23', 215.9), // Wed peak
    makeDay('2026-12-24', 206.9), // Thu
    makeDay('2026-12-25', 196.9), // Fri
    makeDay('2026-12-26', 188.9) // Sat
  ];

  it('returns null when fewer than 5 distinct days exist', () => {
    expect(
      buildFuelCycleCue({
        history: perthWeekCycle.slice(0, 4),
        fuelType: 1,
        todayDay: '2026-12-19'
      })
    ).toBeNull();
  });

  it('detects cheap phase near the 2-week low', () => {
    const cue = buildFuelCycleCue({
      history: perthWeekCycle,
      fuelType: 1,
      todayDay: '2026-12-21'
    });
    expect(cue).not.toBeNull();
    expect(cue?.phase).toBe('cheap');
    expect(cue?.headline).toBe('Near the 2-week low');
    expect(cue?.cheapestDaysLabel).toBe('Mon');
    expect(cue?.peakWeekday).toBe('Wed');
    expect(cue?.bars.at(-1)?.isToday).toBe(true);
  });

  it('detects high phase on peak days and suggests cheap days to return', () => {
    const cue = buildFuelCycleCue({
      history: perthWeekCycle,
      fuelType: 1,
      todayDay: '2026-12-23'
    });
    expect(cue).not.toBeNull();
    expect(cue?.phase).toBe('high');
    expect(cue?.cheapestDaysLabel).toBe('Mon–Tue');
    expect(cue?.revisitCue).toContain('Mon–Tue');
  });

  it('detects mid-cycle easing days cleanly', () => {
    const cue = buildFuelCycleCue({
      history: perthWeekCycle,
      fuelType: 1,
      todayDay: '2026-12-26'
    });
    expect(cue).not.toBeNull();
    expect(cue?.phase).toBe('easing');
    expect(cue?.cheapestDaysLabel).toBe('Mon–Tue');
    expect(cue?.peakWeekday).toBe('Wed');
    expect(cue?.bars).toHaveLength(11);
  });

  it('reports steady for flat fuel types like Diesel without inventing a weekly spike', () => {
    const dieselHistory: FuelHistoryDay[] = [
      makeDay('2026-12-20', 191.5, 4),
      makeDay('2026-12-21', 190.9, 4),
      makeDay('2026-12-22', 191.2, 4),
      makeDay('2026-12-23', 192.4, 4),
      makeDay('2026-12-24', 192.1, 4),
      makeDay('2026-12-25', 191.8, 4),
      makeDay('2026-12-26', 191.6, 4)
    ];

    const cue = buildFuelCycleCue({
      history: dieselHistory,
      fuelType: 4,
      todayDay: '2026-12-26'
    });
    expect(cue).not.toBeNull();
    expect(cue?.phase).toBe('steady');
    expect(cue?.headline).toBe('Steady over the last 2 weeks');
    expect(cue?.summary).toContain('no big weekly swing');
  });

  it('maps ISO calendar days to accurate short weekdays', () => {
    expect(weekdayShortForIsoDay('2026-12-21')).toBe('Mon');
    expect(weekdayShortForIsoDay('2026-12-23')).toBe('Wed');
    expect(weekdayShortForIsoDay('2026-12-26')).toBe('Sat');
  });
});
