import { distanceKm, type LatLon } from '@/lib/eat/geo';

export type FuelTypeId = 1 | 2 | 4 | 6;

export type FuelTypeOption = {
  id: FuelTypeId;
  label: string;
  short: string;
};

/** Official WA FuelWatch product codes for Perth drivers. */
export const FUEL_TYPES: readonly FuelTypeOption[] = [
  { id: 1, label: 'ULP 91', short: 'ULP' },
  { id: 2, label: 'PULP 95', short: '95' },
  { id: 6, label: '98 RON', short: '98' },
  { id: 4, label: 'Diesel', short: 'Diesel' }
] as const;

export const DEFAULT_FUEL_TYPE: FuelTypeId = 1;
export const FUELWATCH_RSS_BASE = 'https://www.fuelwatch.wa.gov.au/fuelwatch/fuelWatchRSS';
export const FUEL_RETENTION_DAYS = 14;
export const DEFAULT_RADIUS_KM = 10;
export const DEFAULT_STATION_LIMIT = 5;
export const VERDICT_SWING_CPL = 5;
export const DEFAULT_TANK_LITRES = 50;

const VALID_FUEL_TYPES = new Set<number>(FUEL_TYPES.map((item) => item.id));

// Covers Greater Perth Metro (Two Rocks to Mandurah/Baldivis, coast to Perth Hills).
const PERTH_BOUNDS = {
  minLat: -32.65,
  maxLat: -31.35,
  minLon: 115.45,
  maxLon: 116.45
};

export type FuelPriceRow = {
  day: string;
  fuel_type: FuelTypeId;
  station_key: string;
  brand: string;
  trading_name: string;
  address: string;
  suburb: string;
  lat: number;
  lon: number;
  price_cpl: number;
  fetched_at?: string;
};

export type RankedStation = FuelPriceRow & {
  km: number;
};

export type FuelVerdictKind = 'fill_today' | 'wait' | 'either' | 'today_only' | 'empty';

export type FuelVerdict = {
  kind: FuelVerdictKind;
  headline: string;
  deltaLabel: string;
  todayBestCpl: number | null;
  tomorrowBestCpl: number | null;
  deltaCpl: number | null;
  tankDeltaAud: number | null;
};

export type FuelEvaluation = {
  verdict: FuelVerdict;
  todayStations: RankedStation[];
  tomorrowStations: RankedStation[];
  todayRadiusKm: number;
  tomorrowRadiusKm: number;
  updatedAt: string | null;
};

export type FuelRefreshStateRow = {
  last_attempt_at: string | null;
  last_ok_at: string | null;
  last_morning_day: string | null;
  last_tomorrow_day: string | null;
  etags: Record<string, { etag?: string; last_modified?: string }> | null;
};

export function isFuelType(value: unknown): value is FuelTypeId {
  return typeof value === 'number' && Number.isInteger(value) && VALID_FUEL_TYPES.has(value);
}

export function fuelTypeLabel(id: FuelTypeId): string {
  return FUEL_TYPES.find((item) => item.id === id)?.label ?? 'ULP 91';
}

export function fuelWatchRssUrl(fuelType: FuelTypeId, day: 'today' | 'tomorrow'): string {
  return `${FUELWATCH_RSS_BASE}?Product=${fuelType}&Day=${day}`;
}

const perthPartsFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Australia/Perth',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23'
});

/** Current calendar date and 24-hour clock in Australia/Perth (AWST, UTC+8). */
export function perthNowParts(nowMs = Date.now()): { day: string; hour: number; minute: number } {
  const parts = perthPartsFormatter.formatToParts(new Date(nowMs));
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '00';
  return {
    day: `${get('year')}-${get('month')}-${get('day')}`,
    hour: Number(get('hour')),
    minute: Number(get('minute'))
  };
}

/** Add whole calendar days to a YYYY-MM-DD date string. */
export function addIsoDays(isoDay: string, deltaDays: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDay);
  if (!match) return isoDay;
  const dt = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + deltaDays));
  return dt.toISOString().slice(0, 10);
}

/** WA FuelWatch publishes tomorrow's locked prices daily after 2:30 PM AWST. */
export function isTomorrowWindowOpen(nowMs = Date.now()): boolean {
  const { hour, minute } = perthNowParts(nowMs);
  return hour > 14 || (hour === 14 && minute >= 30);
}

/**
 * Decide which FuelWatch slots are due: at most once in the morning (today's
 * locked prices after 6:05 AM AWST) and once in the afternoon (tomorrow's
 * prices after 2:35 PM AWST), with a 20-minute cooldown between attempts.
 */
export function shouldSyncFuelSlots(
  state: Pick<FuelRefreshStateRow, 'last_attempt_at' | 'last_morning_day' | 'last_tomorrow_day'> | null,
  nowMs = Date.now()
): { todayDay: string; tomorrowDay: string; fetchToday: boolean; fetchTomorrow: boolean } {
  const { day: todayDay, hour, minute } = perthNowParts(nowMs);
  const tomorrowDay = addIsoDays(todayDay, 1);

  if (state?.last_attempt_at) {
    const attemptMs = Date.parse(state.last_attempt_at);
    if (!Number.isNaN(attemptMs) && nowMs - attemptMs < 20 * 60_000) {
      return { todayDay, tomorrowDay, fetchToday: false, fetchTomorrow: false };
    }
  }

  const pastMorningLock = hour > 6 || (hour === 6 && minute >= 5);
  const pastAfternoonPublish = hour > 14 || (hour === 14 && minute >= 35);

  const needToday = state?.last_morning_day !== todayDay && (pastMorningLock || !state?.last_morning_day);
  const needTomorrow = pastAfternoonPublish && state?.last_tomorrow_day !== tomorrowDay;

  return {
    todayDay,
    tomorrowDay,
    fetchToday: needToday,
    fetchTomorrow: needTomorrow
  };
}

function decodeXmlText(raw: string): string {
  const stripped = raw.replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/, '$1');
  return stripped
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&amp;/g, '&')
    .trim();
}

function readTag(block: string, tag: string): string {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i');
  const match = re.exec(block);
  return match ? decodeXmlText(match[1]) : '';
}

function normaliseFuelDate(raw: string, fallbackDay: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  return fallbackDay;
}

function slugPart(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function makeStationKey(tradingName: string, suburb: string, address: string): string {
  const raw = [slugPart(tradingName), slugPart(suburb), slugPart(address)].filter(Boolean).join('|');
  return raw.slice(0, 160);
}

export function isInPerthMetro(lat: number, lon: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= PERTH_BOUNDS.minLat &&
    lat <= PERTH_BOUNDS.maxLat &&
    lon >= PERTH_BOUNDS.minLon &&
    lon <= PERTH_BOUNDS.maxLon
  );
}

/** Parse official WA FuelWatch RSS XML into Perth metro station rows. */
export function parseFuelWatchRss(xml: string, fuelType: FuelTypeId, fallbackDay: string): FuelPriceRow[] {
  const byKey = new Map<string, FuelPriceRow>();
  const itemRe = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;

  while ((match = itemRe.exec(xml)) !== null) {
    const block = match[1];
    const priceRaw = Number.parseFloat(readTag(block, 'price'));
    if (!Number.isFinite(priceRaw) || priceRaw <= 0 || priceRaw >= 1000) continue;

    const lat = Number.parseFloat(readTag(block, 'latitude'));
    const lon = Number.parseFloat(readTag(block, 'longitude'));
    if (!isInPerthMetro(lat, lon)) continue;

    const tradingName = readTag(block, 'trading-name').slice(0, 160);
    const brand = (readTag(block, 'brand') || tradingName.split(/\s+/)[0] || 'Independent').slice(0, 80);
    const address = readTag(block, 'address').slice(0, 240);
    const suburb = (readTag(block, 'location') || readTag(block, 'suburb')).slice(0, 80);
    if (!tradingName || !address || !suburb) continue;

    const stationKey = makeStationKey(tradingName, suburb, address);
    if (!stationKey) continue;

    const priceCpl = Math.round(priceRaw * 10) / 10;
    const day = normaliseFuelDate(readTag(block, 'date'), fallbackDay);

    const existing = byKey.get(stationKey);
    if (!existing || priceCpl < existing.price_cpl) {
      byKey.set(stationKey, {
        day,
        fuel_type: fuelType,
        station_key: stationKey,
        brand,
        trading_name: tradingName,
        address,
        suburb,
        lat,
        lon,
        price_cpl: priceCpl
      });
    }
  }

  return [...byKey.values()];
}

function pickNearestCheap(
  rows: FuelPriceRow[],
  center: LatLon,
  radiusKm: number,
  limit: number
): { stations: RankedStation[]; usedRadiusKm: number } {
  if (rows.length === 0) return { stations: [], usedRadiusKm: radiusKm };

  const annotated: RankedStation[] = rows.map((row) => ({
    ...row,
    km: distanceKm(center, { lat: row.lat, lon: row.lon })
  }));

  const radii = [radiusKm, Math.max(radiusKm * 2, 20), Infinity];
  let pool: RankedStation[] = [];
  let usedRadiusKm = radiusKm;

  for (const r of radii) {
    const inside = r === Infinity ? annotated : annotated.filter((station) => station.km <= r);
    pool = inside;
    usedRadiusKm = r;
    if (inside.length >= limit) break;
  }

  pool.sort((a, b) => a.price_cpl - b.price_cpl || a.km - b.km || a.trading_name.localeCompare(b.trading_name));
  return {
    stations: pool.slice(0, limit),
    usedRadiusKm: Number.isFinite(usedRadiusKm) ? usedRadiusKm : Math.ceil(Math.max(...pool.map((s) => s.km), radiusKm))
  };
}

export function formatCpl(priceCpl: number): string {
  return `${priceCpl.toFixed(1)}¢`;
}

export function formatWholeCpl(priceCpl: number): string {
  return `${Math.round(priceCpl)}¢`;
}

export function formatTankDelta(deltaCpl: number, litres = DEFAULT_TANK_LITRES): string {
  const exact = (Math.abs(deltaCpl) * litres) / 100;
  if (exact < 1) return `under $1 on ${litres} L`;
  return `~$${Math.round(exact)} on ${litres} L`;
}

export function brandMark(brand: string): string {
  const cleaned = brand.replace(/[^A-Za-z0-9 ]+/g, ' ').trim();
  if (!cleaned) return 'FW';
  const words = cleaned.split(/\s+/);
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return words
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
}

/**
 * Pure verdict and 5-nearest-cheap station selector for a suburb / point and fuel type.
 */
export function evaluateFuelView({
  rows,
  fuelType,
  center,
  todayDay,
  tomorrowDay,
  radiusKm = DEFAULT_RADIUS_KM,
  limit = DEFAULT_STATION_LIMIT,
  nowMs = Date.now()
}: {
  rows: FuelPriceRow[];
  fuelType: FuelTypeId;
  center: LatLon;
  todayDay: string;
  tomorrowDay: string;
  radiusKm?: number;
  limit?: number;
  nowMs?: number;
}): FuelEvaluation {
  const forFuel = rows.filter((row) => row.fuel_type === fuelType);
  const todayRows = forFuel.filter((row) => row.day === todayDay);
  const tomorrowRows = forFuel.filter((row) => row.day === tomorrowDay);

  const todayPick = pickNearestCheap(todayRows, center, radiusKm, limit);
  const tomorrowPick = pickNearestCheap(tomorrowRows, center, radiusKm, limit);

  const todayBestCpl = todayPick.stations[0]?.price_cpl ?? null;
  const tomorrowBestCpl = tomorrowPick.stations[0]?.price_cpl ?? null;

  let updatedAt: string | null = null;
  for (const row of forFuel) {
    if (row.fetched_at && (!updatedAt || row.fetched_at > updatedAt)) {
      updatedAt = row.fetched_at;
    }
  }

  let verdict: FuelVerdict;
  if (todayBestCpl !== null && tomorrowBestCpl !== null) {
    const deltaCpl = Math.round((tomorrowBestCpl - todayBestCpl) * 10) / 10;
    const roundedAbs = Math.round(Math.abs(deltaCpl));
    const tankDeltaAud = Math.round((Math.abs(deltaCpl) * DEFAULT_TANK_LITRES) / 100);

    if (deltaCpl >= VERDICT_SWING_CPL) {
      verdict = {
        kind: 'fill_today',
        headline: 'Fill up today',
        deltaLabel: `+${roundedAbs}¢/L tomorrow`,
        todayBestCpl,
        tomorrowBestCpl,
        deltaCpl,
        tankDeltaAud
      };
    } else if (deltaCpl <= -VERDICT_SWING_CPL) {
      verdict = {
        kind: 'wait',
        headline: 'Wait until tomorrow',
        deltaLabel: `−${roundedAbs}¢/L tomorrow`,
        todayBestCpl,
        tomorrowBestCpl,
        deltaCpl,
        tankDeltaAud
      };
    } else {
      verdict = {
        kind: 'either',
        headline: 'Similar today and tomorrow',
        deltaLabel:
          roundedAbs === 0
            ? 'Same price tomorrow'
            : `${deltaCpl > 0 ? '+' : '−'}${roundedAbs}¢/L tomorrow`,
        todayBestCpl,
        tomorrowBestCpl,
        deltaCpl,
        tankDeltaAud
      };
    }
  } else if (todayBestCpl !== null) {
    verdict = {
      kind: 'today_only',
      headline: "Today's nearby fuel",
      deltaLabel: isTomorrowWindowOpen(nowMs)
        ? "Tomorrow's prices updating soon"
        : "Tomorrow's prices publish after 2:30 PM",
      todayBestCpl,
      tomorrowBestCpl: null,
      deltaCpl: null,
      tankDeltaAud: null
    };
  } else {
    verdict = {
      kind: 'empty',
      headline: 'No Perth fuel prices yet',
      deltaLabel: 'Refreshes each morning and after 2:30 PM AWST',
      todayBestCpl: null,
      tomorrowBestCpl: null,
      deltaCpl: null,
      tankDeltaAud: null
    };
  }

  return {
    verdict,
    todayStations: todayPick.stations,
    tomorrowStations: tomorrowPick.stations,
    todayRadiusKm: todayPick.usedRadiusKm,
    tomorrowRadiusKm: tomorrowPick.usedRadiusKm,
    updatedAt
  };
}
