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
  addIsoDays,
  isFuelType,
  perthNowParts,
  type FuelPriceRow
} from '@/lib/fuel';
import { DEFAULT_FUEL_PREFERENCE, fetchFuelPreference } from '@/lib/fuelPreference';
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

type RawFuelRow = {
  day: string;
  fuel_type: number;
  station_key: string;
  brand: string;
  trading_name: string;
  address: string;
  suburb: string;
  lat: number;
  lon: number;
  price_cpl: number | string;
  fetched_at: string;
};

export default async function FuelPage() {
  const now = Date.now();
  const { day: todayDay } = perthNowParts(now);
  const tomorrowDay = addIsoDays(todayDay, 1);

  const [viewer, supabase, suburbs] = await Promise.all([
    getViewer(),
    createServerSupabaseClient(),
    loadPerthSuburbs()
  ]);

  const [pricesResult, preference] = await Promise.all([
    supabase
      .from('fuel_prices')
      .select('day, fuel_type, station_key, brand, trading_name, address, suburb, lat, lon, price_cpl, fetched_at')
      .in('day', [todayDay, tomorrowDay])
      .order('price_cpl', { ascending: true })
      .limit(4000),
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
