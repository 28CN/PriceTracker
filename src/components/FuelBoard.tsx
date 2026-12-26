'use client';

import {
  Clock,
  Fuel,
  Loader2,
  LocateFixed,
  Map as MapIcon,
  Navigation,
  TrendingDown,
  TrendingUp
} from 'lucide-react';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';

import type { EatMapPoint } from '@/components/EatMap';
import EatSuburbBox from '@/components/EatSuburbBox';
import FuelCycleNote from '@/components/FuelCycleNote';
import { PERTH_CBD, directionsUrl, formatKm, type LatLon } from '@/lib/eat/geo';
import { preconnectMapTiles, prefetchMapStyle } from '@/lib/eat/mapStyle';
import {
  FUEL_TYPES,
  brandMark,
  evaluateFuelView,
  formatCpl,
  formatTankDelta,
  formatWholeCpl,
  type FuelPriceRow,
  type FuelTypeId,
  type RankedStation
} from '@/lib/fuel';
import type { FuelHistoryDay } from '@/lib/fuelCycle';
import { FUEL_STORAGE_KEY, parseFuelPreference, type FuelPreference } from '@/lib/fuelPreference';
import PipArt from '@/components/PipArt';

const EatMap = dynamic(() => import('@/components/EatMap'), {
  ssr: false,
  loading: () => (
    <div className="eat-map-placeholder" aria-busy="true">
      Loading map…
    </div>
  )
});

type Place = {
  kind: 'gps' | 'suburb';
  label: string;
  lat: number;
  lon: number;
};

type GeoState = 'idle' | 'locating' | 'denied' | 'unavailable';
type DayTab = 'today' | 'tomorrow';

type FuelBoardProps = {
  rows: FuelPriceRow[];
  history?: FuelHistoryDay[];
  suburbs: [string, number, number][];
  todayDay: string;
  tomorrowDay: string;
  updated: { label: string; exact: string } | null;
  loadFailed: boolean;
  initialPreference: FuelPreference;
  canSavePrefs: boolean;
  isDemo: boolean;
};

function findSuburbCoords(
  suburbName: string | null,
  suburbIndex: Map<string, LatLon>,
  rows: FuelPriceRow[]
): Place {
  if (!suburbName || suburbName === PERTH_CBD.name) {
    return { kind: 'suburb', label: PERTH_CBD.name, lat: PERTH_CBD.lat, lon: PERTH_CBD.lon };
  }
  const lower = suburbName.toLowerCase();
  const hit = suburbIndex.get(lower);
  if (hit) {
    return { kind: 'suburb', label: suburbName, lat: hit.lat, lon: hit.lon };
  }
  const matching = rows.filter((row) => row.suburb.toLowerCase() === lower);
  if (matching.length > 0) {
    const lat = matching.reduce((sum, r) => sum + r.lat, 0) / matching.length;
    const lon = matching.reduce((sum, r) => sum + r.lon, 0) / matching.length;
    return { kind: 'suburb', label: suburbName, lat, lon };
  }
  return { kind: 'suburb', label: PERTH_CBD.name, lat: PERTH_CBD.lat, lon: PERTH_CBD.lon };
}

function StationRow({ station, rank }: { station: RankedStation; rank: number }) {
  return (
    <li className={`fuel-station glass-surface${rank === 0 ? ' is-best' : ''}`}>
      <div className="fuel-station-price" aria-label={`${formatCpl(station.price_cpl)} per litre`}>
        <strong>{formatCpl(station.price_cpl)}</strong>
        <span>/L</span>
      </div>

      <div className="fuel-station-body">
        <div className="fuel-station-head">
          <span className="fuel-station-name">{station.trading_name}</span>
          <span className="fuel-station-brand">{station.brand}</span>
        </div>
        <div className="fuel-station-meta">
          <span>
            {station.suburb} · {formatKm(station.km)}
          </span>
          <span className="fuel-station-addr">{station.address}</span>
        </div>
      </div>

      <a
        className="fuel-directions"
        href={directionsUrl(station)}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Directions to ${station.trading_name}, ${station.suburb}`}
      >
        <Navigation size={14} aria-hidden="true" />
        <span>Directions</span>
      </a>
    </li>
  );
}

export default function FuelBoard({
  rows,
  history = [],
  suburbs,
  todayDay,
  tomorrowDay,
  updated,
  loadFailed,
  initialPreference,
  canSavePrefs,
  isDemo
}: FuelBoardProps) {
  const suburbInputId = useId();
  const suburbInputRef = useRef<HTMLInputElement>(null);
  const mapSlotRef = useRef<HTMLDivElement>(null);
  const geoAttemptRef = useRef(0);
  const geoWatchdogRef = useRef<number | null>(null);

  const suburbIndex = useMemo(() => {
    const map = new Map<string, LatLon>();
    map.set(PERTH_CBD.name.toLowerCase(), { lat: PERTH_CBD.lat, lon: PERTH_CBD.lon });
    for (const [name, lat, lon] of suburbs) {
      map.set(name.toLowerCase(), { lat, lon });
    }
    return map;
  }, [suburbs]);

  const suburbNames = useMemo(() => {
    const set = new Set<string>(suburbs.map(([name]) => name));
    for (const row of rows) {
      if (row.suburb) set.add(row.suburb);
    }
    return [...set];
  }, [suburbs, rows]);

  const [fuelType, setFuelType] = useState<FuelTypeId>(initialPreference.fuelType);
  const [suburbValue, setSuburbValue] = useState<string>(initialPreference.suburb ?? '');
  const [place, setPlace] = useState<Place>(() =>
    findSuburbCoords(initialPreference.suburb, suburbIndex, rows)
  );
  const [dayTab, setDayTab] = useState<DayTab>('today');
  const [geoState, setGeoState] = useState<GeoState>('idle');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [isDesktop, setIsDesktop] = useState(false);
  const [mobileMapOpen, setMobileMapOpen] = useState(false);
  const [desktopMapInView, setDesktopMapInView] = useState(false);
  const [mapEverOpened, setMapEverOpened] = useState(false);

  const warmMap = useCallback(() => {
    preconnectMapTiles();
    const theme = document.documentElement.dataset.theme;
    const dark = theme === 'dark' || (theme !== 'light' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
    prefetchMapStyle(dark ? 'dark' : 'light');
    void import('@/components/EatMap');
  }, []);

  // Restore browser-saved preference for signed-out visitors only.
  useEffect(() => {
    preconnectMapTiles();
    if (canSavePrefs || isDemo) return;
    try {
      const raw = localStorage.getItem(FUEL_STORAGE_KEY);
      if (!raw) return;
      const parsed = parseFuelPreference(JSON.parse(raw));
      if (!parsed) return;
      setFuelType(parsed.fuelType);
      setSuburbValue(parsed.suburb ?? '');
      setPlace(findSuburbCoords(parsed.suburb, suburbIndex, rows));
    } catch {
      // Ignore storage errors.
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once on mount for signed-out fallback
  }, []);

  useEffect(() => {
    const media = window.matchMedia('(min-width: 960px)');
    const sync = () => setIsDesktop(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    if (!isDesktop || desktopMapInView) return;
    const node = mapSlotRef.current;
    if (!node) return;
    if (typeof IntersectionObserver === 'undefined') {
      setDesktopMapInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setDesktopMapInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: '80px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [isDesktop, desktopMapInView]);

  useEffect(() => {
    if (isDesktop ? desktopMapInView : mobileMapOpen) {
      setMapEverOpened(true);
      warmMap();
    }
  }, [isDesktop, desktopMapInView, mobileMapOpen, warmMap]);

  useEffect(() => {
    return () => {
      geoAttemptRef.current += 1;
      if (geoWatchdogRef.current !== null) {
        window.clearTimeout(geoWatchdogRef.current);
      }
    };
  }, []);

  const persistPreference = async (next: FuelPreference) => {
    if (!canSavePrefs) {
      if (!isDemo) {
        try {
          localStorage.setItem(FUEL_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // Ignore storage errors.
        }
      }
      return;
    }

    setSaveState('saving');
    try {
      const res = await fetch('/api/preferences/fuel', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next)
      });
      setSaveState(res.ok ? 'saved' : 'error');
    } catch {
      setSaveState('error');
    }
  };

  const handleSelectSuburb = (name: string) => {
    setGeoState('idle');
    setSuburbValue(name);
    const nextPlace = findSuburbCoords(name || null, suburbIndex, rows);
    setPlace(nextPlace);
    void persistPreference({ suburb: name || null, fuelType });
  };

  const handleSelectFuel = (nextFuel: FuelTypeId) => {
    setFuelType(nextFuel);
    void persistPreference({ suburb: suburbValue || null, fuelType: nextFuel });
  };

  const handleNearMe = () => {
    const supported =
      typeof navigator !== 'undefined' &&
      'geolocation' in navigator &&
      Boolean(navigator.geolocation) &&
      typeof window !== 'undefined' &&
      window.isSecureContext;

    if (!supported) {
      setGeoState('unavailable');
      suburbInputRef.current?.focus();
      return;
    }

    const attempt = geoAttemptRef.current + 1;
    geoAttemptRef.current = attempt;
    if (geoWatchdogRef.current !== null) window.clearTimeout(geoWatchdogRef.current);
    setGeoState('locating');

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (geoAttemptRef.current !== attempt) return;
        if (geoWatchdogRef.current !== null) window.clearTimeout(geoWatchdogRef.current);
        setGeoState('idle');
        setPlace({
          kind: 'gps',
          label: 'Near you',
          lat: pos.coords.latitude,
          lon: pos.coords.longitude
        });
      },
      (err) => {
        if (geoAttemptRef.current !== attempt) return;
        if (geoWatchdogRef.current !== null) window.clearTimeout(geoWatchdogRef.current);
        const isDenied = err.code === err.PERMISSION_DENIED || err.code === 1;
        setGeoState(isDenied ? 'denied' : 'unavailable');
        if (!isDenied) suburbInputRef.current?.focus();
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 }
    );

    geoWatchdogRef.current = window.setTimeout(() => {
      if (geoAttemptRef.current !== attempt) return;
      geoAttemptRef.current += 1;
      setGeoState('unavailable');
    }, 12_000);
  };

  const evaluation = useMemo(
    () =>
      evaluateFuelView({
        rows,
        fuelType,
        center: { lat: place.lat, lon: place.lon },
        todayDay,
        tomorrowDay
      }),
    [rows, fuelType, place.lat, place.lon, todayDay, tomorrowDay]
  );

  const hasTomorrow = evaluation.tomorrowStations.length > 0;
  const activeDay: DayTab = dayTab === 'tomorrow' && hasTomorrow ? 'tomorrow' : 'today';
  const activeStations = activeDay === 'tomorrow' ? evaluation.tomorrowStations : evaluation.todayStations;
  const activeRadiusKm = activeDay === 'tomorrow' ? evaluation.tomorrowRadiusKm : evaluation.todayRadiusKm;

  const mapPoints = useMemo<EatMapPoint[]>(
    () =>
      activeStations.map((station) => ({
        chain: station.station_key,
        mark: formatWholeCpl(station.price_cpl),
        name: `${formatCpl(station.price_cpl)} · ${station.trading_name}`,
        suburb: `${station.suburb} (${brandMark(station.brand)})`,
        lat: station.lat,
        lon: station.lon,
        km: station.km,
        deals: 0
      })),
    [activeStations]
  );

  const showMap = isDesktop ? desktopMapInView : mobileMapOpen;
  const { verdict } = evaluation;

  return (
    <div className="fuel-board">
      <section className="fuel-controls glass-surface" aria-label="Location and fuel type">
        <div className="fuel-loc-row">
          <button
            type="button"
            className="fuel-near-btn"
            onClick={handleNearMe}
            disabled={geoState === 'locating'}
          >
            {geoState === 'locating' ? (
              <Loader2 size={15} className="fuel-spin" aria-hidden="true" />
            ) : (
              <LocateFixed size={15} aria-hidden="true" />
            )}
            <span>{geoState === 'locating' ? 'Locating…' : 'Near me'}</span>
          </button>

          <div className="eat-suburb-wrap">
            <label htmlFor={suburbInputId} className="sr-only">
              Perth suburb
            </label>
            <EatSuburbBox
              ref={suburbInputRef}
              id={suburbInputId}
              value={suburbValue}
              suburbs={suburbNames}
              onSelect={handleSelectSuburb}
              onNeedStores={() => {}}
            />
          </div>

          <button
            type="button"
            className="fuel-map-toggle"
            aria-expanded={mobileMapOpen}
            onPointerEnter={warmMap}
            onTouchStart={warmMap}
            onClick={() => {
              warmMap();
              setMobileMapOpen((open) => !open);
            }}
          >
            <MapIcon size={15} aria-hidden="true" />
            <span>Map</span>
          </button>
        </div>

        <div className="fuel-type-row">
          <div className="fuel-type-pills" role="group" aria-label="Fuel type">
            {FUEL_TYPES.map((option) => (
              <button
                key={option.id}
                type="button"
                className={`fuel-type-pill${fuelType === option.id ? ' is-active' : ''}`}
                aria-pressed={fuelType === option.id}
                onClick={() => handleSelectFuel(option.id)}
              >
                {option.label}
              </button>
            ))}
          </div>

          <div className="fuel-status-row">
            <span className="fuel-place-chip">
              {place.label}
              {activeStations.length > 0 ? ` · within ${activeRadiusKm} km` : ''}
            </span>
            {saveState === 'saved' ? <span className="fuel-saved">Saved</span> : null}
            {saveState === 'error' ? <span className="fuel-save-err">Could not save</span> : null}
            {isDemo ? <span className="fuel-muted">Example view</span> : null}
            {geoState === 'denied' ? <span className="fuel-muted">Location off — pick a suburb</span> : null}
            {geoState === 'unavailable' ? <span className="fuel-muted">Location unavailable</span> : null}
          </div>
        </div>
      </section>

      {loadFailed ? (
        <div className="alert" role="alert">
          Could not load Perth fuel prices. Try again soon.
        </div>
      ) : null}

      <section
        className={`fuel-verdict glass-surface is-${verdict.kind}`}
        aria-label="Fill up verdict"
      >
        <div className="fuel-verdict-main">
          <div className="fuel-verdict-badge" aria-hidden="true">
            {verdict.kind === 'fill_today' ? (
              <TrendingUp size={20} />
            ) : verdict.kind === 'wait' ? (
              <TrendingDown size={20} />
            ) : verdict.kind === 'today_only' ? (
              <Clock size={20} />
            ) : (
              <Fuel size={20} />
            )}
          </div>

          <div className="fuel-verdict-copy">
            <h2 className="fuel-verdict-headline">{verdict.headline}</h2>
            <p className="fuel-verdict-delta">
              <span>{verdict.deltaLabel}</span>
              {verdict.deltaCpl !== null && Math.abs(verdict.deltaCpl) >= 5 ? (
                <span className="fuel-verdict-tank"> · {formatTankDelta(verdict.deltaCpl)}</span>
              ) : null}
            </p>
          </div>
        </div>

        <div className="fuel-verdict-stats">
          <div className="fuel-stat">
            <span className="fuel-stat-label">Best today</span>
            <strong className="fuel-stat-value">
              {verdict.todayBestCpl !== null ? formatCpl(verdict.todayBestCpl) : '—'}
            </strong>
          </div>
          <div className="fuel-stat">
            <span className="fuel-stat-label">Best tomorrow</span>
            <strong className="fuel-stat-value">
              {verdict.tomorrowBestCpl !== null ? formatCpl(verdict.tomorrowBestCpl) : 'After 2:30 PM'}
            </strong>
          </div>
        </div>
      </section>

      <FuelCycleNote
        history={history}
        fuelType={fuelType}
        todayDay={todayDay}
        todayBestCpl={verdict.todayBestCpl}
      />

      <div className="fuel-layout">
        <div className="fuel-main">
          <div className="fuel-list-bar">
            <div className="fuel-day-tabs" role="tablist" aria-label="Fuel price day">
              <button
                type="button"
                role="tab"
                className={`fuel-day-tab${activeDay === 'today' ? ' is-active' : ''}`}
                aria-selected={activeDay === 'today'}
                onClick={() => setDayTab('today')}
              >
                Today ({evaluation.todayStations.length})
              </button>
              <button
                type="button"
                role="tab"
                className={`fuel-day-tab${activeDay === 'tomorrow' ? ' is-active' : ''}`}
                aria-selected={activeDay === 'tomorrow'}
                disabled={!hasTomorrow}
                onClick={() => setDayTab('tomorrow')}
              >
                Tomorrow{hasTomorrow ? ` (${evaluation.tomorrowStations.length})` : ''}
              </button>
            </div>

            {updated ? (
              <time className="fuel-updated" dateTime={updated.exact} title={updated.exact}>
                Updated {updated.label}
              </time>
            ) : null}
          </div>

          {activeStations.length === 0 ? (
            <div className="fuel-empty glass-surface empty-with-art spot-fuel">
              <div className="empty-art-copy">
                <strong>No prices yet</strong>
                <span>FuelWatch prices update each morning and after 2:30 PM Perth time.</span>
              </div>
              <PipArt scene="pip-fuel-watch" height={172} className="pip-art-spot" />
            </div>
          ) : (
            <ol className="fuel-station-list" aria-label={`Cheapest nearby stations ${activeDay}`}>
              {activeStations.map((station, index) => (
                <StationRow key={`${station.day}:${station.station_key}`} station={station} rank={index} />
              ))}
            </ol>
          )}
        </div>

        <aside ref={mapSlotRef} className={`fuel-aside${mobileMapOpen ? ' is-open' : ''}`}>
          {mapEverOpened ? (
            <EatMap
              center={{ lat: place.lat, lon: place.lon }}
              here={{ lat: place.lat, lon: place.lon }}
              points={mapPoints}
              visible={showMap}
              ariaLabel="Nearby Perth fuel stations map"
            />
          ) : (
            <div className="eat-map-placeholder">Map</div>
          )}
        </aside>
      </div>
    </div>
  );
}
