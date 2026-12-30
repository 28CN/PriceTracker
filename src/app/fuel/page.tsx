import { readFile } from 'node:fs/promises';
import path from 'node:path';

import type { Metadata } from 'next';
import { after } from 'next/server';

import FuelBoard from '@/components/FuelBoard';
import InfoTip from '@/components/InfoTip';
import { getViewer } from '@/lib/auth';
import { updatedAgoLabel } from '@/lib/deals';
import type { StoresFile } from '@/lib/eat/geo';
import {
  FUEL_RETENTION_DAYS,
  addIsoDays,
  isFuelType,
  perthNowParts,
  type FuelPriceRow
} from '@/lib/fuel';
import {
  summariseFuelHistory,
  type FuelHistoryDay,
  type RawFuelHistorySample
} from '@/lib/fuelCycle';
import { DEFAULT_FUEL_PREFERENCE, fetchFuelPreference } from '@/lib/fuelPreference';
import {
  fetchFuelDailySummaries,
  fetchFuelHistoryRows,
  fetchFuelPriceRows,
  type RawDailySummaryRow,
  type RawFuelRow,
  type RawHistoryRow
} from '@/lib/fuelQueries';
import { syncFuelPricesIfDue } from '@/lib/fuelSync';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

export const metadata: Metadata = {
  title: 'Perth Fuel · PriceTracker',
  description: 'Fill up today or wait? Official WA FuelWatch locked prices for Perth.'
};

let cachedSuburbs: [string, number, number][] | null = null;

async function loadPerthSuburbs(): Promise<[string, number, number][]> {
  if (cachedSuburbs) return cachedSuburbs;
  try {
    const filePath = path.join(process.cwd(), 'public', 'eat', 'stores-perth.json');
    const raw = await readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoresFile>;
    cachedSuburbs = Array.isArray(parsed.suburbs) ? parsed.suburbs : [];
    return cachedSuburbs;
  } catch {
    return [];
  }
}

export default async function FuelPage() {
  const now = Date.now();
  const { day: todayDay } = perthNowParts(now);
  const tomorrowDay = addIsoDays(todayDay, 1);
  const historyStartDay = addIsoDays(todayDay, -(FUEL_RETENTION_DAYS - 1));

  const [viewer, supabase, suburbs] = await Promise.all([
    getViewer(),
    createServerSupabaseClient(),
    loadPerthSuburbs()
  ]);

  const [pricesResult, summaryResult, preference] = await Promise.all([
    fetchFuelPriceRows(supabase, [todayDay, tomorrowDay]),
    fetchFuelDailySummaries(supabase, historyStartDay, todayDay),
    viewer ? fetchFuelPreference(supabase, viewer.id) : Promise.resolve(DEFAULT_FUEL_PREFERENCE)
  ]);

  const loadFailed = Boolean(pricesResult.error);
  if (pricesResult.error) {
    console.warn('[fuel] load failed:', pricesResult.error.message);
  }

  const rows: FuelPriceRow[] = ((pricesResult.data ?? []) as RawFuelRow[])
    .filter((row) => isFuelType(row.fuel_type))
    .map((row) => ({
      day: row.day,
      fuel_type: row.fuel_type as FuelPriceRow['fuel_type'],
      station_key: row.station_key,
      brand: row.brand,
      trading_name: row.trading_name,
      address: row.address,
      suburb: row.suburb,
      lat: Number(row.lat),
      lon: Number(row.lon),
      price_cpl: Number(row.price_cpl),
      fetched_at: row.fetched_at
    }));

  let history: FuelHistoryDay[] = [];
  if (!summaryResult.error && summaryResult.data.length > 0) {
    history = (summaryResult.data as RawDailySummaryRow[])
      .filter((row) => isFuelType(row.fuel_type))
      .map((row) => ({
        day: row.day,
        fuelType: row.fuel_type as FuelPriceRow['fuel_type'],
        medianCpl: Number(row.median_cpl),
        lowCpl: Number(row.low_cpl),
        stationCount: Number(row.station_count)
      }));
  } else {
    // Fallback to rolling 14-day fuel_prices before the summary table is migrated or populated.
    const historyResult = await fetchFuelHistoryRows(supabase, historyStartDay, todayDay);
    const historySamples: RawFuelHistorySample[] = historyResult.error
      ? []
      : ((historyResult.data ?? []) as RawHistoryRow[])
          .filter((row) => isFuelType(row.fuel_type))
          .map((row) => ({
            day: row.day,
            fuel_type: row.fuel_type as FuelPriceRow['fuel_type'],
            price_cpl: Number(row.price_cpl)
          }));
    history = summariseFuelHistory(historySamples);
  }

  const hasToday = rows.some((row) => row.day === todayDay);
  const hasTomorrow = rows.some((row) => row.day === tomorrowDay);
  if (!loadFailed && (!hasToday || !hasTomorrow)) {
    after(() => syncFuelPricesIfDue());
  }

  const latestFetched = rows.reduce<string | null>(
    (latest, row) => (row.fetched_at && (!latest || row.fetched_at > latest) ? row.fetched_at : latest),
    null
  );

  const updated = latestFetched
    ? {
        label: updatedAgoLabel(latestFetched, now),
        exact: new Date(latestFetched).toLocaleString('en-AU', {
          timeZone: 'Australia/Perth',
          dateStyle: 'medium',
          timeStyle: 'short'
        })
      }
    : null;

  return (
    <main className="watch-page fuel-page">
      <header className="watch-head">
        <h1 className="watch-title">
          Perth fuel
          <InfoTip label="About Perth fuel">
            Official WA FuelWatch prices lock at 6 AM each day. Tomorrow&apos;s prices come out after 2:30 PM Perth
            time, so you can see whether to fill up today or wait.
          </InfoTip>
        </h1>
      </header>

      <FuelBoard
        rows={rows}
        history={history}
        suburbs={suburbs}
        todayDay={todayDay}
        tomorrowDay={tomorrowDay}
        updated={updated}
        loadFailed={loadFailed}
        initialPreference={preference}
        canSavePrefs={Boolean(viewer && !viewer.isDemo)}
        isDemo={Boolean(viewer?.isDemo)}
      />
    </main>
  );
}
