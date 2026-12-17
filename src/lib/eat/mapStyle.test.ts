import { afterEach, describe, expect, it, vi } from 'vitest';

import { MAP_STYLE_URL, optimizeMapStyle } from './mapStyle';

describe('optimizeMapStyle', () => {
  it('strips ne2_shaded, removes fill-extrusion layers, and inlines planet TileJSON while keeping other sources', () => {
    const style = {
      version: 8,
      sources: {
        ne2_shaded: { type: 'raster', url: 'https://tiles.openfreemap.org/ne2_shaded.json' },
        openmaptiles: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
        custom_pts: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } }
      },
      layers: [
        { id: 'background', type: 'background' },
        { id: 'natural_earth', type: 'raster', source: 'ne2_shaded' },
        { id: 'landuse', type: 'fill', source: 'openmaptiles' },
        { id: 'building-3d', type: 'fill-extrusion', source: 'openmaptiles' }
      ]
    };

    const planet = {
      tiles: ['https://tiles.openfreemap.org/planet/20261205_001/{z}/{x}/{y}.pbf'],
      minzoom: 0,
      maxzoom: 14
    };

    const optimized = optimizeMapStyle(style, planet);
    const sources = optimized.sources as unknown as Record<string, Record<string, unknown>>;

    expect(sources.ne2_shaded).toBeUndefined();
    expect(sources.custom_pts).toEqual({
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] }
    });
    expect(sources.openmaptiles).toMatchObject({
      type: 'vector',
      tiles: planet.tiles,
      minzoom: 0,
      maxzoom: 14
    });
    expect(sources.openmaptiles.url).toBeUndefined();
    expect(optimized.layers.map((l) => l.id)).toEqual(['background', 'landuse']);
  });
});

describe('loadOptimizedStyle', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('inlines fetched style and planet TileJSON on success', async () => {
    vi.resetModules();
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith('/planet')) {
        return new Response(
          JSON.stringify({
            tiles: ['https://tiles.openfreemap.org/planet/{z}/{x}/{y}.pbf'],
            minzoom: 0,
            maxzoom: 14
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          version: 8,
          sources: { openmaptiles: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } },
          layers: [{ id: 'bg', type: 'background' }]
        }),
        { status: 200 }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const { loadOptimizedStyle } = await import('./mapStyle');
    const result = await loadOptimizedStyle('light');
    expect(typeof result).toBe('object');
    if (typeof result === 'object') {
      const omt = result.sources.openmaptiles as unknown as Record<string, unknown>;
      expect(omt.tiles).toEqual(['https://tiles.openfreemap.org/planet/{z}/{x}/{y}.pbf']);
      expect(omt.url).toBeUndefined();
    }
  });

  it('falls back to MAP_STYLE_URL[mode] when fetch rejects or returns non-OK', async () => {
    vi.resetModules();
    vi.stubGlobal('fetch', vi.fn(async () => new Response('down', { status: 503 })));
    const mod1 = await import('./mapStyle');
    await expect(mod1.loadOptimizedStyle('light')).resolves.toBe(MAP_STYLE_URL.light);

    vi.resetModules();
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new Error('offline');
    }));
    const mod2 = await import('./mapStyle');
    await expect(mod2.loadOptimizedStyle('dark')).resolves.toBe(MAP_STYLE_URL.dark);
  });
});
