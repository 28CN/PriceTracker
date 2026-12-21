import type { StyleSpecification } from 'maplibre-gl';

export const OPENFREEMAP_ORIGIN = 'https://tiles.openfreemap.org';
export const PLANET_TILEJSON_URL = `${OPENFREEMAP_ORIGIN}/planet`;

export const MAP_STYLE_URL: Record<'light' | 'dark', string> = {
  light: `${OPENFREEMAP_ORIGIN}/styles/positron`,
  dark: `${OPENFREEMAP_ORIGIN}/styles/dark`
};

type RawStyle = Record<string, unknown> & {
  sources?: Record<string, Record<string, unknown>>;
  layers?: Array<Record<string, unknown>>;
};

const styleCache = new Map<'light' | 'dark', Promise<StyleSpecification | string>>();
let preconnected = false;

/**
 * Remove heavy shaded-relief raster layers and 3D buildings, and inline the
 * OpenMapTiles TileJSON so MapLibre starts fetching vector tiles immediately.
 */
export function optimizeMapStyle(
  styleJson: RawStyle,
  planetTileJson?: Record<string, unknown> | null
): StyleSpecification {
  const nextSources: Record<string, Record<string, unknown>> = {};
  for (const [key, source] of Object.entries(styleJson.sources ?? {})) {
    if (key === 'ne2_shaded') continue;
    if (key === 'openmaptiles' && planetTileJson && Array.isArray(planetTileJson.tiles)) {
      const merged: Record<string, unknown> = { ...source, ...planetTileJson, type: 'vector' };
      delete merged.url;
      nextSources[key] = merged;
    } else {
      nextSources[key] = { ...source };
    }
  }

  const nextLayers = (styleJson.layers ?? []).filter(
    (layer) => layer.source !== 'ne2_shaded' && layer.type !== 'fill-extrusion'
  );

  return {
    ...(styleJson as unknown as StyleSpecification),
    sources: nextSources as StyleSpecification['sources'],
    layers: nextLayers as StyleSpecification['layers']
  };
}

/**
 * Fetch style JSON and /planet TileJSON in parallel and cache per mode.
 * Falls back to the remote style URL if either fetch fails.
 */
export function loadOptimizedStyle(mode: 'light' | 'dark'): Promise<StyleSpecification | string> {
  const cached = styleCache.get(mode);
  if (cached) return cached;

  const styleUrl = MAP_STYLE_URL[mode];
  const pending = (async (): Promise<StyleSpecification | string> => {
    try {
      const [styleRes, planetRes] = await Promise.all([
        fetch(styleUrl, { mode: 'cors' }),
        fetch(PLANET_TILEJSON_URL, { mode: 'cors' }).catch(() => null)
      ]);
      if (!styleRes.ok) return styleUrl;
      const styleJson = (await styleRes.json()) as RawStyle;
      const planetJson =
        planetRes && planetRes.ok ? ((await planetRes.json()) as Record<string, unknown>) : null;
      return optimizeMapStyle(styleJson, planetJson);
    } catch {
      styleCache.delete(mode);
      return styleUrl;
    }
  })();

  styleCache.set(mode, pending);
  return pending;
}

export function prefetchMapStyle(mode: 'light' | 'dark'): void {
  if (typeof window === 'undefined') return;
  void loadOptimizedStyle(mode);
}

export function preconnectMapTiles(): void {
  if (typeof document === 'undefined' || preconnected) return;
  preconnected = true;
  if (document.querySelector(`link[rel="preconnect"][href="${OPENFREEMAP_ORIGIN}"]`)) return;
  const link = document.createElement('link');
  link.rel = 'preconnect';
  link.href = OPENFREEMAP_ORIGIN;
  link.crossOrigin = 'anonymous';
  document.head.appendChild(link);
}
