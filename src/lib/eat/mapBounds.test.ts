import { describe, expect, it } from 'vitest';

import { PERTH_CBD } from './geo';
import { WA_MAX_BOUNDS, computeSmartBounds } from './mapBounds';

describe('WA_MAX_BOUNDS', () => {
  it('covers Perth CBD and WA metro/regional extents', () => {
    const [[minLon, minLat], [maxLon, maxLat]] = WA_MAX_BOUNDS;
    expect(PERTH_CBD.lon).toBeGreaterThan(minLon);
    expect(PERTH_CBD.lon).toBeLessThan(maxLon);
    expect(PERTH_CBD.lat).toBeGreaterThan(minLat);
    expect(PERTH_CBD.lat).toBeLessThan(maxLat);
  });
});

describe('computeSmartBounds', () => {
  it('returns null when there are no points', () => {
    expect(computeSmartBounds([], PERTH_CBD)).toBeNull();
    expect(computeSmartBounds([], null)).toBeNull();
  });

  it('focuses on >=3 nearby points within 10km and ignores a 40km outlier', () => {
    const here = { lat: -31.9522, lon: 115.8614 };
    const bounds = computeSmartBounds(
      [
        { lat: -31.95, lon: 115.86 }, // ~0.3km
        { lat: -31.94, lon: 115.87 }, // ~1.6km
        { lat: -31.96, lon: 115.84 }, // ~2.2km
        { lat: -32.32, lon: 115.75 } // Rockingham ~42km outlier
      ],
      here
    );
    expect(bounds).not.toBeNull();
    if (!bounds) return;
    const [[, minLat], [, maxLat]] = bounds;
    expect(minLat).toBeGreaterThan(-32.0);
    expect(maxLat).toBeLessThan(-31.93);
  });

  it('falls back to the closest 8 points when fewer than 3 are within 10km', () => {
    const here = { lat: -31.9522, lon: 115.8614 };
    const points = Array.from({ length: 12 }, (_, idx) => ({
      lat: -32.05 - idx * 0.03,
      lon: 115.86
    }));
    const bounds = computeSmartBounds(points, here);
    expect(bounds).not.toBeNull();
    if (!bounds) return;
    const [[, minLat]] = bounds;
    // Closest 8 points end at index 7 (-32.26), ignoring index 11 (-32.38).
    expect(minLat).toBeCloseTo(-32.26, 4);
  });

  it('pads coincident points to a minimum span of 0.01 degrees', () => {
    const point = { lat: -31.9522, lon: 115.8614 };
    const bounds = computeSmartBounds([point, point], point);
    expect(bounds).not.toBeNull();
    if (!bounds) return;
    const [[minLon, minLat], [maxLon, maxLat]] = bounds;
    expect(maxLon - minLon).toBeCloseTo(0.01, 5);
    expect(maxLat - minLat).toBeCloseTo(0.01, 5);
  });
});
