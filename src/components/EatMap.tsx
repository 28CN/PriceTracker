'use client';

import 'maplibre-gl/dist/maplibre-gl.css';

import { LocateFixed, Maximize2, Minimize2, Minus, Plus, RefreshCw } from 'lucide-react';
import * as maplibregl from 'maplibre-gl';
import type {
  ErrorEvent as MapLibreErrorEvent,
  Map as MapLibreMap,
  Marker as MapLibreMarker,
  Popup as MapLibrePopup
} from 'maplibre-gl';
import { useCallback, useEffect, useRef, useState } from 'react';

import { clusterPoints } from '@/lib/eat/cluster';
import { directionsUrl, formatKm, type LatLon } from '@/lib/eat/geo';
import { computeSmartBounds, WA_MAX_BOUNDS } from '@/lib/eat/mapBounds';
import { loadOptimizedStyle } from '@/lib/eat/mapStyle';

export type EatMapPoint = {
  chain: string;
  mark: string;
  logo?: string;
  name: string;
  suburb: string;
  lat: number;
  lon: number;
  km: number;
  deals: number;
};

type EatMapProps = {
  center: LatLon;
  here: LatLon | null;
  points: EatMapPoint[];
  ariaLabel?: string;
  visible?: boolean;
  showDirections?: boolean;
  onSelectChain?: (chainKey: string) => void;
};

const CLUSTER_RADIUS_PX = 44;
const CLUSTER_MAX_ZOOM = 16;

function isDarkTheme(): boolean {
  const theme = document.documentElement.dataset.theme;
  if (theme === 'dark') return true;
  if (theme === 'light') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function createPinMedia(point: EatMapPoint, imgClass: string, markClass: string): HTMLElement {
  const wrap = document.createElement('span');
  wrap.className = 'eat-map-pin-media';

  if (point.logo) {
    const img = document.createElement('img');
    img.className = imgClass;
    img.src = point.logo;
    img.alt = '';
    img.width = 30;
    img.height = 30;
    img.decoding = 'async';
    img.addEventListener('error', () => {
      const mark = document.createElement('span');
      mark.className = markClass;
      mark.textContent = point.mark;
      img.replaceWith(mark);
    });
    wrap.appendChild(img);
  } else {
    const mark = document.createElement('span');
    mark.className = markClass;
    mark.textContent = point.mark;
    wrap.appendChild(mark);
  }

  return wrap;
}

function appendPopupActions(
  container: HTMLElement,
  point: EatMapPoint,
  showDirections: boolean,
  onSelectChain?: (chainKey: string) => void,
  onAfterSelect?: () => void
) {
  const hasDealsAction = Boolean(onSelectChain && point.deals > 0);
  if (!showDirections && !hasDealsAction) return;

  const actions = document.createElement('div');
  actions.className = 'eat-map-popup-actions';

  if (showDirections) {
    const dir = document.createElement('a');
    dir.className = 'eat-map-popup-btn';
    dir.href = directionsUrl(point);
    dir.target = '_blank';
    dir.rel = 'noopener noreferrer';
    dir.textContent = 'Directions';
    actions.appendChild(dir);
  }

  if (hasDealsAction && onSelectChain) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'eat-map-popup-btn is-primary';
    btn.textContent = `Show deals (${point.deals})`;
    btn.addEventListener('click', (event) => {
      event.stopPropagation();
      onSelectChain(point.chain);
      onAfterSelect?.();
    });
    actions.appendChild(btn);
  }

  container.appendChild(actions);
}

function buildPopupNode(
  point: EatMapPoint,
  showDirections: boolean,
  onSelectChain?: (chainKey: string) => void,
  onClose?: () => void
): HTMLDivElement {
  const wrap = document.createElement('div');
  wrap.className = 'eat-map-popup';

  const title = document.createElement('strong');
  title.className = 'eat-map-popup-name';
  title.textContent = point.name;
  wrap.appendChild(title);

  const meta = document.createElement('div');
  meta.className = 'eat-map-popup-meta';
  const parts: string[] = [];
  if (point.suburb) parts.push(point.suburb);
  parts.push(formatKm(point.km));
  meta.textContent = parts.join(' · ');
  wrap.appendChild(meta);

  appendPopupActions(wrap, point, showDirections, onSelectChain, onClose);
  return wrap;
}

function buildClusterPopupNode(
  items: EatMapPoint[],
  showDirections: boolean,
  onSelectChain?: (chainKey: string) => void,
  onClose?: () => void
): HTMLDivElement {
  const wrap = document.createElement('div');
  wrap.className = 'eat-map-popup eat-map-cluster-popup';

  const list = document.createElement('ul');
  list.className = 'eat-map-cluster-list';

  for (const point of items) {
    const row = document.createElement('li');
    row.className = 'eat-map-cluster-item';

    row.appendChild(createPinMedia(point, 'eat-map-cluster-popup-img', 'eat-map-cluster-popup-mark'));

    const text = document.createElement('div');
    text.className = 'eat-map-cluster-item-text';

    const title = document.createElement('strong');
    title.className = 'eat-map-popup-name';
    title.textContent = point.name;
    text.appendChild(title);

    const meta = document.createElement('div');
    meta.className = 'eat-map-popup-meta';
    const parts: string[] = [];
    if (point.suburb) parts.push(point.suburb);
    parts.push(formatKm(point.km));
    meta.textContent = parts.join(' · ');
    text.appendChild(meta);

    appendPopupActions(text, point, showDirections, onSelectChain, onClose);

    row.appendChild(text);
    list.appendChild(row);
  }

  wrap.appendChild(list);
  return wrap;
}

export default function EatMap({
  center,
  here,
  points,
  ariaLabel = 'Nearby fast-food stores map',
  visible = true,
  showDirections = true,
  onSelectChain
}: EatMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const storeMarkersRef = useRef<MapLibreMarker[]>([]);
  const hereMarkerRef = useRef<MapLibreMarker | null>(null);
  const clusterPopupRef = useRef<MapLibrePopup | null>(null);
  const clusterSigRef = useRef<string>('');
  const pointsRef = useRef<EatMapPoint[]>(points);
  const hereRef = useRef<LatLon | null>(here);
  const centerRef = useRef<LatLon>(center);
  const darkRef = useRef<boolean>(false);
  const onSelectChainRef = useRef(onSelectChain);
  const showDirectionsRef = useRef(showDirections);
  const initialSyncedRef = useRef(false);

  const [ready, setReady] = useState(false);
  const [mapState, setMapState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [expanded, setExpanded] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  pointsRef.current = points;
  hereRef.current = here;
  centerRef.current = center;
  onSelectChainRef.current = onSelectChain;
  showDirectionsRef.current = showDirections;

  const clearStoreMarkers = useCallback(() => {
    clusterPopupRef.current?.remove();
    clusterPopupRef.current = null;
    for (const marker of storeMarkersRef.current) marker.remove();
    storeMarkersRef.current = [];
    clusterSigRef.current = '';
  }, []);

  const syncStoreMarkers = useCallback(
    (force: boolean) => {
      const map = mapRef.current;
      if (!map) return;

      const sorted = [...pointsRef.current].sort(
        (a, b) => b.deals - a.deals || a.km - b.km || a.chain.localeCompare(b.chain)
      );

      const projected = sorted.map((item) => {
        const pt = map.project([item.lon, item.lat]);
        return { item, x: pt.x, y: pt.y };
      });

      const clusters = clusterPoints(projected, CLUSTER_RADIUS_PX);
      const signature = clusters
        .map((cluster) => cluster.items.map((item) => `${item.chain}:${item.lat}:${item.lon}:${item.deals}`).join('+'))
        .join('|');

      if (!force && signature === clusterSigRef.current) return;

      clearStoreMarkers();
      clusterSigRef.current = signature;

      for (const cluster of clusters) {
        if (cluster.items.length === 1) {
          const point = cluster.items[0];
          const el = document.createElement('button');
          el.type = 'button';
          el.className = 'eat-map-pin';
          el.setAttribute(
            'aria-label',
            `${point.name}${point.suburb ? `, ${point.suburb}` : ''}, ${formatKm(point.km)}${
              point.deals > 0 ? `, ${point.deals} ${point.deals === 1 ? 'deal' : 'deals'}` : ''
            }`
          );

          el.appendChild(createPinMedia(point, 'eat-map-pin-img', 'eat-map-pin-mark'));

          if (point.deals > 0) {
            const countEl = document.createElement('span');
            countEl.className = 'eat-map-pin-count';
            countEl.textContent = String(point.deals);
            el.appendChild(countEl);
          }

          const popup = new maplibregl.Popup({ offset: 22 });
          popup.setDOMContent(
            buildPopupNode(point, showDirectionsRef.current, onSelectChainRef.current, () => popup.remove())
          );
          const marker = new maplibregl.Marker({ element: el })
            .setLngLat([point.lon, point.lat])
            .setPopup(popup)
            .addTo(map);
          storeMarkersRef.current.push(marker);
          continue;
        }

        const items = cluster.items;
        const avgLat = items.reduce((sum, item) => sum + item.lat, 0) / items.length;
        const avgLon = items.reduce((sum, item) => sum + item.lon, 0) / items.length;
        const totalDeals = items.reduce((sum, item) => sum + item.deals, 0);
        const extra = items.length - 2;

        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'eat-map-pin eat-map-cluster';
        el.dataset.clusterCount = String(items.length);
        el.setAttribute(
          'aria-label',
          `${items.length} stores: ${items.map((item) => item.name).join(', ')}${
            totalDeals > 0 ? `, ${totalDeals} ${totalDeals === 1 ? 'deal' : 'deals'}` : ''
          }`
        );

        const logosEl = document.createElement('span');
        logosEl.className = 'eat-map-cluster-logos';
        for (const item of items.slice(0, 2)) {
          const slot = document.createElement('span');
          slot.className = 'eat-map-cluster-slot';
          slot.appendChild(createPinMedia(item, 'eat-map-cluster-img', 'eat-map-cluster-mark'));
          logosEl.appendChild(slot);
        }
        el.appendChild(logosEl);

        if (extra > 0) {
          const moreEl = document.createElement('span');
          moreEl.className = 'eat-map-cluster-more';
          moreEl.textContent = `+${extra}`;
          el.appendChild(moreEl);
        }

        if (totalDeals > 0) {
          const countEl = document.createElement('span');
          countEl.className = 'eat-map-pin-count';
          countEl.textContent = String(totalDeals);
          el.appendChild(countEl);
        }

        el.addEventListener('click', (event) => {
          event.stopPropagation();
          const bounds = new maplibregl.LngLatBounds();
          for (const item of items) bounds.extend([item.lon, item.lat]);
          const ne = bounds.getNorthEast();
          const sw = bounds.getSouthWest();
          const tooClose = Math.abs(ne.lng - sw.lng) < 0.0001 && Math.abs(ne.lat - sw.lat) < 0.0001;

          if (map.getZoom() >= CLUSTER_MAX_ZOOM - 0.05 || tooClose) {
            clusterPopupRef.current?.remove();
            const clusterPopup = new maplibregl.Popup({ offset: 24 });
            clusterPopup
              .setLngLat([avgLon, avgLat])
              .setDOMContent(
                buildClusterPopupNode(items, showDirectionsRef.current, onSelectChainRef.current, () =>
                  clusterPopup.remove()
                )
              )
              .addTo(map);
            clusterPopupRef.current = clusterPopup;
            return;
          }

          const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
          map.fitBounds(bounds, { padding: 60, maxZoom: CLUSTER_MAX_ZOOM, duration: reduced ? 0 : 350 });
        });

        const marker = new maplibregl.Marker({ element: el }).setLngLat([avgLon, avgLat]).addTo(map);
        storeMarkersRef.current.push(marker);
      }
    },
    [clearStoreMarkers]
  );

  useEffect(() => {
    let cancelled = false;
    let resizeObserver: ResizeObserver | null = null;
    const container = containerRef.current;
    if (!container) return;

    setMapState('loading');
    initialSyncedRef.current = false;

    const init = async () => {
      try {
        // MapLibre 6 finds its worker from import.meta.url at runtime, which the
        // bundler cannot see. Point it at the emitted worker file instead.
        maplibregl.setWorkerUrl(new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).toString());

        const dark = isDarkTheme();
        darkRef.current = dark;
        const style = await loadOptimizedStyle(dark ? 'dark' : 'light');
        if (cancelled || !containerRef.current) return;

        const initialBounds = computeSmartBounds(pointsRef.current, hereRef.current);
        const map = new maplibregl.Map({
          container: containerRef.current,
          style,
          ...(initialBounds
            ? { bounds: initialBounds, fitBoundsOptions: { padding: 40, maxZoom: 14 } }
            : { center: [centerRef.current.lon, centerRef.current.lat], zoom: 12 }),
          pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
          pitchWithRotate: false,
          dragRotate: false,
          touchPitch: false,
          maxPitch: 0,
          fadeDuration: 0,
          renderWorldCopies: false,
          maxTileCacheSize: 20,
          minZoom: 8,
          maxZoom: 17,
          maxBounds: WA_MAX_BOUNDS,
          attributionControl: { compact: true }
        });

        let loaded = false;
        map.once('load', () => {
          loaded = true;
          if (cancelled) return;
          map.resize();
          containerRef.current?.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
          setMapState('ready');
        });

        map.on('error', (event: MapLibreErrorEvent) => {
          if (!loaded && !cancelled && event?.error) {
            const msg = String((event.error as { message?: unknown })?.message ?? '').toLowerCase();
            if (msg.includes('style') || msg.includes('webgl')) {
              setMapState('error');
            }
          }
        });

        const canvas = map.getCanvas();
        const onContextLost = () => {
          if (!cancelled) setMapState('error');
        };
        canvas?.addEventListener('webglcontextlost', onContextLost);

        resizeObserver = new ResizeObserver(() => map.resize());
        resizeObserver.observe(containerRef.current);

        mapRef.current = map;
        setReady(true);
      } catch {
        if (!cancelled) setMapState('error');
      }
    };

    void init();

    return () => {
      cancelled = true;
      resizeObserver?.disconnect();
      clearStoreMarkers();
      hereMarkerRef.current?.remove();
      hereMarkerRef.current = null;
      mapRef.current?.remove();
      mapRef.current = null;
      setReady(false);
    };
  }, [clearStoreMarkers, retryCount]);

  useEffect(() => {
    if (!ready) return;

    const syncStyle = () => {
      const nextDark = isDarkTheme();
      if (nextDark !== darkRef.current && mapRef.current) {
        darkRef.current = nextDark;
        void loadOptimizedStyle(nextDark ? 'dark' : 'light').then((style) => {
          if (mapRef.current && darkRef.current === nextDark) {
            mapRef.current.setStyle(style);
          }
        });
      }
    };

    const observer = new MutationObserver(syncStyle);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-palette'] });

    const media = window.matchMedia('(prefers-color-scheme: dark)');
    media.addEventListener('change', syncStyle);

    return () => {
      observer.disconnect();
      media.removeEventListener('change', syncStyle);
    };
  }, [ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;

    const onZoomEnd = () => syncStoreMarkers(false);
    map.on('zoomend', onZoomEnd);
    return () => {
      map.off('zoomend', onZoomEnd);
    };
  }, [ready, syncStoreMarkers]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !visible) return;
    const frame = window.requestAnimationFrame(() => {
      map.resize();
      syncStoreMarkers(false);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [ready, visible, expanded, syncStoreMarkers]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;

    hereMarkerRef.current?.remove();
    hereMarkerRef.current = null;

    if (here) {
      const hereEl = document.createElement('div');
      hereEl.className = 'eat-map-here';
      hereEl.setAttribute('role', 'img');
      hereEl.setAttribute('aria-label', 'Selected location');
      hereMarkerRef.current = new maplibregl.Marker({ element: hereEl })
        .setLngLat([here.lon, here.lat])
        .addTo(map);
    }

    if (!initialSyncedRef.current) {
      initialSyncedRef.current = true;
      map.resize();
      syncStoreMarkers(true);
      return;
    }

    map.resize();
    const smart = computeSmartBounds(points, here);
    if (smart) {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      map.fitBounds(smart, { padding: 40, maxZoom: 14, duration: reduced ? 0 : 350 });
    } else {
      map.jumpTo({ center: [center.lon, center.lat], zoom: 12 });
    }

    syncStoreMarkers(true);
  }, [ready, center, here, points, syncStoreMarkers]);

  const handleZoom = (delta: number) => {
    const map = mapRef.current;
    if (!map) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (delta > 0) map.zoomIn({ duration: reduced ? 0 : 200 });
    else map.zoomOut({ duration: reduced ? 0 : 200 });
  };

  const handleResetView = () => {
    const map = mapRef.current;
    if (!map) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const smart = computeSmartBounds(points, here);
    if (smart) {
      map.fitBounds(smart, { padding: 40, maxZoom: 14, duration: reduced ? 0 : 300 });
    } else {
      map.jumpTo({ center: [center.lon, center.lat], zoom: 12 });
    }
  };

  if (mapState === 'error') {
    const fallbackPoints = [...points].sort((a, b) => a.km - b.km).slice(0, 10);
    return (
      <div className="eat-map-wrap eat-map-fallback" role="region" aria-label={ariaLabel}>
        <div className="eat-map-fallback-head">
          <span>Map couldn&apos;t load on this device.</span>
          <button
            type="button"
            className="eat-map-fallback-retry"
            onClick={() => setRetryCount((c) => c + 1)}
          >
            <RefreshCw size={13} aria-hidden="true" />
            Try map again
          </button>
        </div>
        {fallbackPoints.length > 0 ? (
          <ul className="eat-map-fallback-list">
            {fallbackPoints.map((point) => (
              <li key={`${point.chain}:${point.lat}:${point.lon}`} className="eat-map-fallback-item">
                <div className="eat-map-fallback-info">
                  <strong>{point.name}</strong>
                  <span>
                    {point.suburb ? `${point.suburb} · ` : ''}
                    {formatKm(point.km)}
                  </span>
                </div>
                {showDirections ? (
                  <a
                    className="eat-directions"
                    href={directionsUrl(point)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Directions
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    );
  }

  return (
    <div className={`eat-map-wrap${expanded ? ' is-expanded' : ''}`}>
      <div ref={containerRef} className="eat-map-canvas" role="region" aria-label={ariaLabel} />

      {mapState === 'loading' ? (
        <div className="eat-map-loading" role="status" aria-live="polite">
          Loading map…
        </div>
      ) : null}

      <div className="eat-map-controls" role="group" aria-label="Map controls">
        <button type="button" className="eat-map-ctrl-btn" onClick={() => handleZoom(1)} aria-label="Zoom in">
          <Plus size={16} aria-hidden="true" />
        </button>
        <button type="button" className="eat-map-ctrl-btn" onClick={() => handleZoom(-1)} aria-label="Zoom out">
          <Minus size={16} aria-hidden="true" />
        </button>
        <button type="button" className="eat-map-ctrl-btn" onClick={handleResetView} aria-label="Reset map view">
          <LocateFixed size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="eat-map-ctrl-btn eat-map-expand-btn"
          onClick={() => setExpanded((value) => !value)}
          aria-pressed={expanded}
          aria-label={expanded ? 'Shrink map' : 'Expand map'}
        >
          {expanded ? <Minimize2 size={15} aria-hidden="true" /> : <Maximize2 size={15} aria-hidden="true" />}
        </button>
      </div>
    </div>
  );
}
