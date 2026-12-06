import { describe, expect, it } from 'vitest';

import {
  addIsoDays,
  brandMark,
  evaluateFuelView,
  formatCpl,
  formatTankDelta,
  fuelWatchRssUrl,
  isFuelType,
  isInPerthMetro,
  isTomorrowWindowOpen,
  parseFuelWatchRss,
  perthNowParts,
  shouldSyncFuelSlots,
  type FuelPriceRow
} from './fuel';

const SAMPLE_RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>FuelWatch Prices</title>
    <item>
      <title>169.9: Vibe Como</title>
      <price>169.9</price>
      <brand>Vibe</brand>
      <date>2026-12-07</date>
      <trading-name>Vibe Como &amp; South</trading-name>
      <location>Como</location>
      <address>247 Canning Hwy</address>
      <latitude>-31.9945</latitude>
      <longitude>115.8627</longitude>
    </item>
    <item>
      <title>175.5: Ampol Perth</title>
      <price>175.5</price>
      <brand>Ampol</brand>
      <date>07/12/2026</date>
      <trading-name><![CDATA[Ampol Foodary Perth]]></trading-name>
      <location>Perth</location>
      <address>100 Adelaide Tce</address>
      <latitude>-31.9585</latitude>
      <longitude>115.8700</longitude>
    </item>
    <item>
      <title>189.9: Regional Kalgoorlie</title>
      <price>189.9</price>
      <brand>BP</brand>
      <date>2026-12-07</date>
      <trading-name>BP Kalgoorlie</trading-name>
      <location>Kalgoorlie</location>
      <address>1 Hannan St</address>
      <latitude>-30.7490</latitude>
      <longitude>121.4660</longitude>
    </item>
    <item>
      <title>Bad price row</title>
      <price>0</price>
      <brand>Shell</brand>
      <date>2026-12-07</date>
      <trading-name>Shell Bad</trading-name>
      <location>Como</location>
      <address>1 Test St</address>
      <latitude>-31.99</latitude>
      <longitude>115.86</longitude>
    </item>
  </channel>
</rss>`;

function makeRow(overrides: Partial<FuelPriceRow> & { station_key: string; price_cpl: number }): FuelPriceRow {
  return {
    day: '2026-12-07',
    fuel_type: 1,
    brand: 'Ampol',
    trading_name: 'Ampol Test',
    address: '1 Canning Hwy',
    suburb: 'Como',
    lat: -31.9945,
    lon: 115.8627,
    fetched_at: '2026-12-07T06:40:00.000Z',
    ...overrides
  };
}

describe('fuel helpers', () => {
  it('validates official WA FuelWatch product codes and builds RSS URLs', () => {
    expect(isFuelType(1)).toBe(true);
    expect(isFuelType(2)).toBe(true);
    expect(isFuelType(4)).toBe(true);
    expect(isFuelType(6)).toBe(true);
    expect(isFuelType(99)).toBe(false);
    expect(isFuelType('1')).toBe(false);
    expect(fuelWatchRssUrl(6, 'tomorrow')).toBe(
      'https://www.fuelwatch.wa.gov.au/fuelwatch/fuelWatchRSS?Product=6&Day=tomorrow'
    );
  });

  it('computes Perth AWST date/time and tomorrow publish window accurately', () => {
    // 2026-12-07T06:29:00Z = 14:29 AWST (before 2:30 PM)
    const before = Date.parse('2026-12-07T06:29:00Z');
    expect(perthNowParts(before)).toEqual({ day: '2026-12-07', hour: 14, minute: 29 });
    expect(isTomorrowWindowOpen(before)).toBe(false);

    // 2026-12-07T06:30:00Z = 14:30 AWST
    const after = Date.parse('2026-12-07T06:30:00Z');
    expect(isTomorrowWindowOpen(after)).toBe(true);
    expect(addIsoDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addIsoDays('2026-12-07', -14)).toBe('2026-11-23');
  });

  it('schedules at most 2x/day (morning today + post-2:35 PM tomorrow) with 20-min cooldown', () => {
    // 07:00 AWST (23:00 UTC previous day)
    const morning = Date.parse('2026-12-06T23:00:00Z');
    expect(
      shouldSyncFuelSlots({ last_attempt_at: null, last_morning_day: null, last_tomorrow_day: null }, morning)
    ).toEqual({
      todayDay: '2026-12-07',
      tomorrowDay: '2026-12-08',
      fetchToday: true,
      fetchTomorrow: false
    });

    // Already fetched morning today, before 14:35 AWST
    const midday = Date.parse('2026-12-07T04:00:00Z'); // 12:00 AWST
    expect(
      shouldSyncFuelSlots(
        { last_attempt_at: '2026-12-06T23:00:00Z', last_morning_day: '2026-12-07', last_tomorrow_day: '2026-12-07' },
        midday
      )
    ).toEqual({
      todayDay: '2026-12-07',
      tomorrowDay: '2026-12-08',
      fetchToday: false,
      fetchTomorrow: false
    });

    // 14:40 AWST (06:40 UTC): tomorrow due
    const afternoon = Date.parse('2026-12-07T06:40:00Z');
    expect(
      shouldSyncFuelSlots(
        { last_attempt_at: '2026-12-06T23:00:00Z', last_morning_day: '2026-12-07', last_tomorrow_day: '2026-12-07' },
        afternoon
      )
    ).toEqual({
      todayDay: '2026-12-07',
      tomorrowDay: '2026-12-08',
      fetchToday: false,
      fetchTomorrow: true
    });

    // Inside 20-minute cooldown
    expect(
      shouldSyncFuelSlots(
        { last_attempt_at: '2026-12-07T06:30:00Z', last_morning_day: '2026-12-07', last_tomorrow_day: '2026-12-07' },
        afternoon
      )
    ).toEqual({
      todayDay: '2026-12-07',
      tomorrowDay: '2026-12-08',
      fetchToday: false,
      fetchTomorrow: false
    });
  });

  it('parses FuelWatch RSS XML, decodes entities/CDATA, normalises dates, and filters to Perth metro', () => {
    const rows = parseFuelWatchRss(SAMPLE_RSS, 1, '2026-12-07');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      day: '2026-12-07',
      fuel_type: 1,
      brand: 'Vibe',
      trading_name: 'Vibe Como & South',
      suburb: 'Como',
      price_cpl: 169.9
    });
    expect(rows[1]).toMatchObject({
      day: '2026-12-07',
      trading_name: 'Ampol Foodary Perth',
      suburb: 'Perth',
      price_cpl: 175.5
    });
    expect(isInPerthMetro(-31.95, 115.86)).toBe(true);
    expect(isInPerthMetro(-30.74, 121.46)).toBe(false);
  });

  it('gives Fill up today verdict when tomorrow jumps by >= 5c/L', () => {
    const rows: FuelPriceRow[] = [
      makeRow({ station_key: 'a', trading_name: 'Vibe Como', price_cpl: 169.9, day: '2026-12-07' }),
      makeRow({ station_key: 'b', trading_name: 'BP Como', price_cpl: 173.5, day: '2026-12-07' }),
      makeRow({ station_key: 'a', trading_name: 'Vibe Como', price_cpl: 207.9, day: '2026-12-08' }),
      makeRow({ station_key: 'b', trading_name: 'BP Como', price_cpl: 211.9, day: '2026-12-08' })
    ];

    const result = evaluateFuelView({
      rows,
      fuelType: 1,
      center: { lat: -31.9945, lon: 115.8627 },
      todayDay: '2026-12-07',
      tomorrowDay: '2026-12-08'
    });

    expect(result.verdict.kind).toBe('fill_today');
    expect(result.verdict.headline).toBe('Fill up today');
    expect(result.verdict.deltaLabel).toBe('+38¢/L tomorrow');
    expect(result.verdict.tankDeltaAud).toBe(19);
    expect(result.todayStations).toHaveLength(2);
    expect(result.todayStations[0].trading_name).toBe('Vibe Como');
  });

  it('gives Wait until tomorrow verdict when tomorrow drops by >= 5c/L', () => {
    const rows: FuelPriceRow[] = [
      makeRow({ station_key: 'a', price_cpl: 204.9, day: '2026-12-07' }),
      makeRow({ station_key: 'a', price_cpl: 175.9, day: '2026-12-08' })
    ];

    const result = evaluateFuelView({
      rows,
      fuelType: 1,
      center: { lat: -31.9945, lon: 115.8627 },
      todayDay: '2026-12-07',
      tomorrowDay: '2026-12-08'
    });

    expect(result.verdict.kind).toBe('wait');
    expect(result.verdict.headline).toBe('Wait until tomorrow');
    expect(result.verdict.deltaLabel).toBe('−29¢/L tomorrow');
    expect(result.verdict.tankDeltaAud).toBe(15);
  });

  it('handles small swings, today-only before 2:30 PM, and empty state', () => {
    const similar = evaluateFuelView({
      rows: [
        makeRow({ station_key: 'a', price_cpl: 179.9, day: '2026-12-07' }),
        makeRow({ station_key: 'a', price_cpl: 181.9, day: '2026-12-08' })
      ],
      fuelType: 1,
      center: { lat: -31.9945, lon: 115.8627 },
      todayDay: '2026-12-07',
      tomorrowDay: '2026-12-08'
    });
    expect(similar.verdict.kind).toBe('either');

    const morningOnly = evaluateFuelView({
      rows: [makeRow({ station_key: 'a', price_cpl: 179.9, day: '2026-12-07' })],
      fuelType: 1,
      center: { lat: -31.9945, lon: 115.8627 },
      todayDay: '2026-12-07',
      tomorrowDay: '2026-12-08',
      nowMs: Date.parse('2026-12-07T02:00:00Z') // 10:00 AWST
    });
    expect(morningOnly.verdict.kind).toBe('today_only');
    expect(morningOnly.verdict.deltaLabel).toContain('2:30 PM');

    const empty = evaluateFuelView({
      rows: [],
      fuelType: 1,
      center: { lat: -31.9945, lon: 115.8627 },
      todayDay: '2026-12-07',
      tomorrowDay: '2026-12-08'
    });
    expect(empty.verdict.kind).toBe('empty');
  });

  it('formats cents per litre, tank savings, and brand marks', () => {
    expect(formatCpl(171.9)).toBe('171.9¢');
    expect(formatTankDelta(38)).toBe('~$19 on 50 L');
    expect(formatTankDelta(1)).toBe('under $1 on 50 L');
    expect(brandMark('Ampol')).toBe('AMP');
    expect(brandMark('7-Eleven')).toBe('7E');
    expect(brandMark('Coles Express')).toBe('CE');
  });
});
