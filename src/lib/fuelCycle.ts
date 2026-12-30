// Pure Perth fuel cycle summary computed from existing rolling 14-day fuel_prices rows.
// No I/O, no invented numbers: returns null when fewer than MIN_CYCLE_DAYS are present.
import { addIsoDays, formatCpl, type FuelPriceRow, type FuelTypeId } from '@/lib/fuel';

export const MIN_CYCLE_DAYS = 5;
export const CYCLE_WINDOW_DAYS = 14;
export const STEADY_SPREAD_CPL = 8;
export const CHEAP_TOLERANCE_CPL = 4;

/** Compact central-Perth bounding box (~10 km around CBD) for lightweight 14-day cycle stats. */
export const PERTH_CYCLE_SAMPLE_BOX = {
  minLat: -31.99,
  maxLat: -31.9,
  minLon: 115.82,
  maxLon: 115.92
} as const;

export type RawFuelHistorySample = {
  day: string;
  fuel_type: FuelTypeId;
  price_cpl: number;
};

export type FuelHistoryDay = {
  day: string;
  fuelType: FuelTypeId;
  medianCpl: number;
  lowCpl: number;
  stationCount: number;
};

export type FuelDailySummaryRow = {
  day: string;
  fuel_type: FuelTypeId;
  low_cpl: number;
  median_cpl: number;
  high_cpl: number;
  low_station_key: string | null;
  low_station_name: string | null;
  low_suburb: string | null;
  station_count: number;
  updated_at: string;
};

export type FuelCyclePhase = 'cheap' | 'easing' | 'high' | 'steady';

export type FuelCycleBar = {
  day: string;
  weekday: string;
  medianCpl: number;
  heightPct: number;
  isToday: boolean;
  isLow: boolean;
  isHigh: boolean;
};

export type FuelCycleCue = {
  phase: FuelCyclePhase;
  headline: string;
  summary: string;
  revisitCue: string;
  dayCount: number;
  lowCpl: number;
  highCpl: number;
  spreadCpl: number;
  cheapestDaysLabel: string;
  peakWeekday: string;
  bars: FuelCycleBar[];
};

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function medianOf(sorted: readonly number[]): number {
  const len = sorted.length;
  if (len === 0) return 0;
  const mid = Math.floor(len / 2);
  if (len % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

/** UTC weekday index (0 = Sun .. 6 = Sat) for a YYYY-MM-DD calendar date. */
export function weekdayIndexForIsoDay(isoDay: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDay);
  if (!match) return 0;
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))).getUTCDay();
}

export function weekdayShortForIsoDay(isoDay: string): string {
  return WEEKDAYS[weekdayIndexForIsoDay(isoDay)] ?? 'Mon';
}

/**
 * Aggregate raw (day, fuel_type, price_cpl) rows on the server into compact
 * per-day summaries (at most 56 entries across 14 days x 4 fuel types).
 */
export function summariseFuelHistory(rows: readonly RawFuelHistorySample[]): FuelHistoryDay[] {
  const buckets = new Map<string, { day: string; fuelType: FuelTypeId; prices: number[] }>();

  for (const row of rows) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(row.day)) continue;
    if (!Number.isFinite(row.price_cpl) || row.price_cpl <= 0 || row.price_cpl >= 1000) continue;
    const key = `${row.fuel_type}:${row.day}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { day: row.day, fuelType: row.fuel_type, prices: [] };
      buckets.set(key, bucket);
    }
    bucket.prices.push(row.price_cpl);
  }

  const result: FuelHistoryDay[] = [];
  for (const bucket of buckets.values()) {
    bucket.prices.sort((a, b) => a - b);
    result.push({
      day: bucket.day,
      fuelType: bucket.fuelType,
      medianCpl: round1(medianOf(bucket.prices)),
      lowCpl: round1(bucket.prices[0]),
      stationCount: bucket.prices.length
    });
  }

  result.sort((a, b) => a.fuelType - b.fuelType || a.day.localeCompare(b.day));
  return result;
}

/**
 * Aggregate parsed FuelWatch station rows into one compact row per (day, fuel_type)
 * for long-term storage in public.fuel_daily_summary (4 rows/day, ~1,460 rows/year).
 */
export function buildFuelDailySummaries(
  rows: readonly Pick<FuelPriceRow, 'day' | 'fuel_type' | 'station_key' | 'trading_name' | 'suburb' | 'price_cpl'>[],
  updatedAt: string
): FuelDailySummaryRow[] {
  type Bucket = {
    day: string;
    fuelType: FuelTypeId;
    entries: Array<{ price: number; stationKey: string; tradingName: string; suburb: string }>;
  };

  const buckets = new Map<string, Bucket>();

  for (const row of rows) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(row.day)) continue;
    if (!Number.isFinite(row.price_cpl) || row.price_cpl <= 0 || row.price_cpl >= 1000) continue;
    const key = `${row.fuel_type}:${row.day}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { day: row.day, fuelType: row.fuel_type, entries: [] };
      buckets.set(key, bucket);
    }
    bucket.entries.push({
      price: row.price_cpl,
      stationKey: row.station_key,
      tradingName: row.trading_name,
      suburb: row.suburb
    });
  }

  const summaries: FuelDailySummaryRow[] = [];
  for (const bucket of buckets.values()) {
    bucket.entries.sort((a, b) => a.price - b.price || a.stationKey.localeCompare(b.stationKey));
    const prices = bucket.entries.map((entry) => entry.price);
    const lowest = bucket.entries[0];
    const highest = bucket.entries[bucket.entries.length - 1];
    summaries.push({
      day: bucket.day,
      fuel_type: bucket.fuelType,
      low_cpl: round1(lowest.price),
      median_cpl: round1(medianOf(prices)),
      high_cpl: round1(highest.price),
      low_station_key: lowest.stationKey.slice(0, 160) || null,
      low_station_name: lowest.tradingName.slice(0, 160) || null,
      low_suburb: lowest.suburb.slice(0, 80) || null,
      station_count: bucket.entries.length,
      updated_at: updatedAt
    });
  }

  summaries.sort((a, b) => a.day.localeCompare(b.day) || a.fuel_type - b.fuel_type);
  return summaries;
}

function formatCheapestWeekdays(days: readonly FuelHistoryDay[]): {
  cheapestDaysLabel: string;
  peakWeekday: string;
} {
  const byWeekday = new Map<number, number[]>();
  for (const d of days) {
    const wd = weekdayIndexForIsoDay(d.day);
    const list = byWeekday.get(wd);
    if (list) list.push(d.medianCpl);
    else byWeekday.set(wd, [d.medianCpl]);
  }

  const averages = [...byWeekday.entries()].map(([wd, values]) => ({
    wd,
    avg: values.reduce((sum, v) => sum + v, 0) / values.length
  }));

  averages.sort((a, b) => a.avg - b.avg || a.wd - b.wd);
  const lowest = averages[0];
  const highest = averages[averages.length - 1];

  // Include a second weekday when it sits within 3c/L of the cheapest day (common Mon-Tue trough).
  const close = averages
    .filter((entry) => entry.avg - lowest.avg <= 3)
    .slice(0, 2);

  let cheapestDaysLabel: string = WEEKDAYS[lowest.wd];
  if (close.length === 2) {
    const [first, second] = close;
    const isConsecutive = (first.wd + 1) % 7 === second.wd;
    const isReverseConsecutive = (second.wd + 1) % 7 === first.wd;
    if (isConsecutive) {
      cheapestDaysLabel = `${WEEKDAYS[first.wd]}–${WEEKDAYS[second.wd]}`;
    } else if (isReverseConsecutive) {
      cheapestDaysLabel = `${WEEKDAYS[second.wd]}–${WEEKDAYS[first.wd]}`;
    } else {
      cheapestDaysLabel = `${WEEKDAYS[first.wd]} & ${WEEKDAYS[second.wd]}`;
    }
  }

  return {
    cheapestDaysLabel,
    peakWeekday: WEEKDAYS[highest.wd]
  };
}

/**
 * Derive a quiet weekly cheap-day revisit cue for Perth fuel from the last
 * 14 days of FuelWatch data. Returns null when there are fewer than 5 days.
 */
export function buildFuelCycleCue({
  history,
  fuelType,
  todayDay,
  todayBestCpl
}: {
  history: readonly FuelHistoryDay[];
  fuelType: FuelTypeId;
  todayDay: string;
  todayBestCpl?: number | null;
}): FuelCycleCue | null {
  const earliestDay = addIsoDays(todayDay, -(CYCLE_WINDOW_DAYS - 1));
  const series = history
    .filter((entry) => entry.fuelType === fuelType && entry.day >= earliestDay && entry.day <= todayDay)
    .sort((a, b) => a.day.localeCompare(b.day));

  if (series.length < MIN_CYCLE_DAYS) return null;

  let lowEntry = series[0];
  let highEntry = series[0];
  for (const entry of series) {
    if (entry.medianCpl < lowEntry.medianCpl) lowEntry = entry;
    if (entry.medianCpl > highEntry.medianCpl) highEntry = entry;
  }

  const spreadCpl = round1(highEntry.medianCpl - lowEntry.medianCpl);
  const { cheapestDaysLabel, peakWeekday } = formatCheapestWeekdays(series);

  const todayEntry = series.find((entry) => entry.day === todayDay) ?? null;
  const referenceTodayCpl = todayEntry?.medianCpl ?? todayBestCpl ?? null;
  const aboveLowCpl =
    referenceTodayCpl !== null ? round1(referenceTodayCpl - lowEntry.medianCpl) : null;

  let phase: FuelCyclePhase;
  let headline: string;
  let summary: string;
  let revisitCue: string;

  if (spreadCpl < STEADY_SPREAD_CPL) {
    phase = 'steady';
    headline = 'Steady over the last 2 weeks';
    summary = `${formatCpl(lowEntry.medianCpl)}–${formatCpl(highEntry.medianCpl)}/L metro median · no big weekly swing`;
    revisitCue = 'Check after 2:30 PM any day for tomorrow’s locked prices.';
  } else if (aboveLowCpl !== null && aboveLowCpl <= CHEAP_TOLERANCE_CPL) {
    phase = 'cheap';
    headline = 'Near the 2-week low';
    summary = `Cheapest lately on ${cheapestDaysLabel} (around ${formatCpl(lowEntry.medianCpl)}/L) · recent peak ${peakWeekday} (+${Math.round(spreadCpl)}¢/L)`;
    revisitCue = 'Good day to fill up before the weekly jump.';
  } else if (aboveLowCpl !== null && aboveLowCpl >= spreadCpl * 0.65) {
    phase = 'high';
    headline = "High part of Perth's cycle";
    summary = `About +${Math.round(aboveLowCpl)}¢/L above recent ${cheapestDaysLabel} lows (${formatCpl(lowEntry.medianCpl)}/L)`;
    revisitCue = `Check back ${cheapestDaysLabel} (or after 2:30 PM daily) as prices ease.`;
  } else {
    phase = 'easing';
    headline = 'Mid-cycle · easing down';
    summary = `Cheapest lately on ${cheapestDaysLabel} (around ${formatCpl(lowEntry.medianCpl)}/L) · recent peak ${peakWeekday}`;
    revisitCue = `Check back ${cheapestDaysLabel} or after 2:30 PM for tomorrow’s drop.`;
  }

  const bars: FuelCycleBar[] = series.map((entry) => {
    const ratio =
      spreadCpl < 0.1
        ? 0.5
        : (entry.medianCpl - lowEntry.medianCpl) / spreadCpl;
    return {
      day: entry.day,
      weekday: weekdayShortForIsoDay(entry.day),
      medianCpl: entry.medianCpl,
      heightPct: Math.round(22 + ratio * 78),
      isToday: entry.day === todayDay,
      isLow: entry.medianCpl <= lowEntry.medianCpl + 0.5,
      isHigh: spreadCpl >= STEADY_SPREAD_CPL && entry.medianCpl >= highEntry.medianCpl - 0.5
    };
  });

  return {
    phase,
    headline,
    summary,
    revisitCue,
    dayCount: series.length,
    lowCpl: lowEntry.medianCpl,
    highCpl: highEntry.medianCpl,
    spreadCpl,
    cheapestDaysLabel,
    peakWeekday,
    bars
  };
}
