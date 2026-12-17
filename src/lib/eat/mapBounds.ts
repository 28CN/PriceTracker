import { distanceKm, type LatLon } from './geo';

export type BoundPoint = {
  lat: number;
  lon: number;
  km?: number;
};

/** Southwest & northeast bounds covering Western Australia with room to pan. */
export const WA_MAX_BOUNDS: [[number, number], [number, number]] = [
  [111.5, -36.0],
  [130.0, -13.0]
];

const NEARBY_KM = 10;
const MIN_NEARBY_POINTS = 3;
const FALLBACK_CLOSEST = 8;
const METRO_CAP = 12;
const MIN_SPAN_DEG = 0.01;

/**
 * Compute [[minLon, minLat], [maxLon, maxLat]] focused on nearby points when a
 * location is active so distant outliers do not shrink the local map.
 */
export function computeSmartBounds(
  points: readonly BoundPoint[],
  here: LatLon | null
): [[number, number], [number, number]] | null {
  if (points.length === 0) return null;

  let chosen: LatLon[];

  if (here) {
    const withDist = points.map((p) => ({
      lat: p.lat,
      lon: p.lon,
      km: p.km ?? distanceKm(here, p)
    }));
    const nearby = withDist.filter((p) => p.km <= NEARBY_KM);
    if (nearby.length >= MIN_NEARBY_POINTS) {
      chosen = [here, ...nearby];
    } else {
      withDist.sort((a, b) => a.km - b.km);
      chosen = [here, ...withDist.slice(0, FALLBACK_CLOSEST)];
    }
  } else {
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLon = Infinity;
    let maxLon = -Infinity;
    for (const p of points) {
      if (p.lat < minLat) minLat = p.lat;
      if (p.lat > maxLat) maxLat = p.lat;
      if (p.lon < minLon) minLon = p.lon;
      if (p.lon > maxLon) maxLon = p.lon;
    }
    const wide = maxLat - minLat > 0.35 || maxLon - minLon > 0.35;
    if (wide && points.some((p) => p.km !== undefined)) {
      chosen = [...points]
        .sort((a, b) => (a.km ?? Infinity) - (b.km ?? Infinity))
        .slice(0, METRO_CAP);
    } else {
      chosen = [...points];
    }
  }

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  for (const p of chosen) {
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
    if (p.lon < minLon) minLon = p.lon;
    if (p.lon > maxLon) maxLon = p.lon;
  }

  if (maxLon - minLon < MIN_SPAN_DEG) {
    const pad = (MIN_SPAN_DEG - (maxLon - minLon)) / 2;
    minLon -= pad;
    maxLon += pad;
  }
  if (maxLat - minLat < MIN_SPAN_DEG) {
    const pad = (MIN_SPAN_DEG - (maxLat - minLat)) / 2;
    minLat -= pad;
    maxLat += pad;
  }

  return [
    [minLon, minLat],
    [maxLon, maxLat]
  ];
}
