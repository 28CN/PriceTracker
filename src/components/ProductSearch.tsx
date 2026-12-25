'use client';

import {
  Check,
  Clock,
  ExternalLink,
  Link2,
  LoaderCircle,
  Package,
  RotateCcw,
  Search,
  X
} from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  FormEvent,
  KeyboardEvent,
  useCallback,
  useEffect,
  useId,
  useDeferredValue,
  useMemo,
  useRef,
  useState
} from 'react';

import InfoTip from '@/components/InfoTip';
import ProductVisual from '@/components/ProductVisual';
import RetailerLogo from '@/components/RetailerLogo';
import type { CatalogueItem } from '@/lib/catalogue';
import { formatLastSeen, formatMoney } from '@/lib/format';
import { isLinkPaused, isShopPaused, pausedShopTip } from '@/lib/pausedShops';
import { browserCanLoadImage } from '@/lib/productImage';
import type { ShopHit } from '@/lib/productSearch';
import { cleanHttpUrl } from '@/lib/productUrl';
import {
  addRecentSearch,
  isNearIdenticalName,
  prepareCandidate,
  rankPreparedItems
} from '@/lib/searchMatch';
import {
  areShopHitsMostlyUntrackable,
  buildDirectShopSearchLinks,
  parsePastedTrackUrl,
  partitionShopHits
} from '@/lib/shopSearchLinks';
import { trackedSearchCandidate, type TrackedSearchItem } from '@/lib/trackedSearch';

import catalogueStyles from './ProductSearchCatalogue.module.css';

type CatalogueClientModule = typeof import('@/lib/catalogueClient');

let catalogueModulePromise: Promise<CatalogueClientModule> | null = null;
let resolvedCatalogueModule: CatalogueClientModule | null = null;

function loadCatalogueModule(): Promise<CatalogueClientModule> {
  if (!catalogueModulePromise) {
    catalogueModulePromise = import('@/lib/catalogueClient').then((mod) => {
      resolvedCatalogueModule = mod;
      return mod;
    });
  }
  return catalogueModulePromise;
}

const ProductSearchHits = dynamic(() => import('@/components/ProductSearchHits'), {
  loading: () => (
    <div className="product-search-results" aria-hidden="true">
      {[0, 1, 2].map((n) => (
        <div key={n} className="product-search-skel" />
      ))}
    </div>
  )
});

type Limited = 'demo' | 'off' | 'user_day' | 'user_month' | 'site_day' | 'error';

type SearchApiResponse = {
  query?: string;
  shops?: ShopHit[];
  cached?: boolean;
  limited?: Limited;
  error?: string;
};

type CacheState = {
  query: string;
  loading: boolean;
  error: boolean;
  hits: ShopHit[];
};

type LiveState = {
  query: string;
  loading: boolean;
  error: boolean;
  hits: ShopHit[];
  limited: Limited | null;
  cached: boolean;
};

type FlatOption =
  | { kind: 'recent'; term: string }
  | { kind: 'own'; item: TrackedSearchItem }
  | { kind: 'shop'; hit: ShopHit };

const RECENT_STORAGE_KEY = 'pricetracker.recentSearches';
const CACHE_DEBOUNCE_MS = 350;
const CATALOGUE_DEBOUNCE_MS = 180;
const MIN_CACHE_CHARS = 3;
const MIN_CATALOGUE_CHARS = 2;
const MAX_OWN_RESULTS = 5;
const MAX_CATALOGUE_RESULTS = 8;

function canShowCatalogueThumb(src: string | null | undefined): src is string {
  if (!src) return false;
  if (src.startsWith('/')) return true;
  return browserCanLoadImage(src);
}

function CatalogueItemThumb({ item }: { item: CatalogueItem }) {
  const [broken, setBroken] = useState(false);
  const canLoad = !broken && canShowCatalogueThumb(item.image);
  const firstLink = item.links[0];

  if (canLoad && item.image) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- local or retailer catalogue thumbnails
      <img
        src={item.image}
        alt=""
        width={44}
        height={44}
        className={catalogueStyles.thumb}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
      />
    );
  }

  return (
    <span className={catalogueStyles.thumbFallback} aria-hidden="true">
      {firstLink ? (
        <RetailerLogo retailer={firstLink.retailer} url={firstLink.url} />
      ) : (
        <Package size={18} strokeWidth={1.7} />
      )}
    </span>
  );
}

const LIMIT_TEXT: Record<Limited, string> = {
  demo: 'Make your own free list to search every shop.',
  off: 'Shop search is resting today.',
  user_day: "You've used today's searches. Try again tomorrow.",
  user_month: "You've used this month's searches.",
  site_day: 'Shop search is resting until tomorrow.',
  error: 'Shops did not answer. Please try again.'
};

const EMPTY_CACHE: CacheState = { query: '', loading: false, error: false, hits: [] };
const EMPTY_LIVE: LiveState = {
  query: '',
  loading: false,
  error: false,
  hits: [],
  limited: null,
  cached: false
};

function urlKey(url: string): string {
  return cleanHttpUrl(url) || url.trim();
}

function readRecentSearches(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RECENT_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).slice(0, 5)
      : [];
  } catch {
    return [];
  }
}

function writeRecentSearches(items: string[]) {
  try {
    if (items.length === 0) {
      window.localStorage.removeItem(RECENT_STORAGE_KEY);
    } else {
      window.localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(items));
    }
  } catch {
    // Storage unavailable or full; UI still works.
  }
}

function isEditableTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return el.isContentEditable || el.closest('[contenteditable="true"], [contenteditable=""]') !== null;
}

export default function ProductSearch({
  trackedItems = [],
  trackedUrls,
  isDemo = false,
  enableSlashShortcut = false,
  onSelectTracked
}: {
  trackedItems?: TrackedSearchItem[];
  trackedUrls?: string[];
  isDemo?: boolean;
  enableSlashShortcut?: boolean;
  onSelectTracked?: (productId: string) => void;
}) {
  const router = useRouter();
  const baseId = useId();
  const listboxId = `${baseId}-listbox`;
  const recentHeadingId = `${baseId}-recent-heading`;
  const ownHeadingId = `${baseId}-own-heading`;
  const catalogueHeadingId = `${baseId}-catalogue-heading`;
  const supportedShopsHeadingId = `${baseId}-supported-shops-heading`;
  const pausedShopsHeadingId = `${baseId}-paused-shops-heading`;
  const otherShopsHeadingId = `${baseId}-other-shops-heading`;
  const loadingShopsHeadingId = `${baseId}-loading-shops-heading`;

  const rootRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const cacheAbortRef = useRef<AbortController | null>(null);
  const liveAbortRef = useRef<AbortController | null>(null);
  const cacheReqIdRef = useRef(0);
  const liveReqIdRef = useRef(0);
  const catalogueStatusTimerRef = useRef<number | null>(null);

  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const [listDismissed, setListDismissed] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [cacheState, setCacheState] = useState<CacheState>(EMPTY_CACHE);
  const [liveState, setLiveState] = useState<LiveState>(EMPTY_LIVE);
  const [openId, setOpenId] = useState<string | null>(null);
  const [doneIds, setDoneIds] = useState<Map<string, string>>(() => new Map());
  const [catalogueQuery, setCatalogueQuery] = useState('');
  const [catalogueMod, setCatalogueMod] = useState<CatalogueClientModule | null>(
    () => resolvedCatalogueModule
  );
  const [checkedCatalogueIds, setCheckedCatalogueIds] = useState<Set<string>>(() => new Set());
  const [shopsByItemId, setShopsByItemId] = useState<Record<string, string[]>>({});
  const [addedCatalogueUrls, setAddedCatalogueUrls] = useState<string[]>([]);
  const [catalogueSaving, setCatalogueSaving] = useState(false);
  const [catalogueStatus, setCatalogueStatus] = useState<string | null>(null);
  const [catalogueError, setCatalogueError] = useState<string | null>(null);

  useEffect(() => {
    setRecentSearches(readRecentSearches());
  }, []);

  // Cleanup in-flight requests and timers on unmount.
  useEffect(() => {
    return () => {
      cacheAbortRef.current?.abort();
      liveAbortRef.current?.abort();
      if (catalogueStatusTimerRef.current !== null) {
        window.clearTimeout(catalogueStatusTimerRef.current);
      }
    };
  }, []);

  // Close empty-input recent dropdown when clicking outside the search widget.
  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setFocused(false);
      }
    }
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, []);

  // Pressing "/" anywhere on the dashboard focuses the search box unless typing or a dialog is open.
  useEffect(() => {
    if (!enableSlashShortcut) return;
    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (
        event.key !== '/' ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.isComposing ||
        event.defaultPrevented
      ) {
        return;
      }
      if (isEditableTarget(event.target) || isEditableTarget(document.activeElement)) {
        return;
      }
      if (document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) {
        return;
      }
      const input = inputRef.current;
      if (!input || input.disabled) return;
      event.preventDefault();
      input.focus();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [enableSlashShortcut]);

  const trackedUrlSet = useMemo(() => {
    const urls = trackedUrls ?? trackedItems.flatMap((item) => item.urls);
    return new Set(urls.map(urlKey));
  }, [trackedUrls, trackedItems]);

  const effectiveTrackedUrlSet = useMemo(() => {
    if (addedCatalogueUrls.length === 0) return trackedUrlSet;
    const next = new Set(trackedUrlSet);
    for (const url of addedCatalogueUrls) {
      next.add(urlKey(url));
    }
    return next;
  }, [trackedUrlSet, addedCatalogueUrls]);

  const urlToProductId = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of trackedItems) {
      for (const url of item.urls) {
        map.set(urlKey(url), item.id);
      }
    }
    return map;
  }, [trackedItems]);

  const preparedTracked = useMemo(
    () =>
      trackedItems.map((item) => ({
        item,
        prepared: prepareCandidate(trackedSearchCandidate(item))
      })),
    [trackedItems]
  );

  const trimmed = query.trim();
  const pastedUrl = useMemo(() => parsePastedTrackUrl(trimmed), [trimmed]);
  const pastedTrackedId = useMemo(() => {
    if (!pastedUrl) return undefined;
    const key = urlKey(pastedUrl.url);
    const byUrl = urlToProductId.get(key);
    if (byUrl) return byUrl;
    if (effectiveTrackedUrlSet.has(key)) return '';
    return undefined;
  }, [pastedUrl, urlToProductId, effectiveTrackedUrlSet]);
  // The input updates on every key; the list ranking can lag a frame behind.
  const deferredTrimmed = useDeferredValue(trimmed);

  // 1. Instant client-side filter of the user's own tracked items (no network).
  const ownMatches = useMemo(() => {
    if (!deferredTrimmed || pastedUrl) return [];
    return rankPreparedItems(deferredTrimmed, preparedTracked, MAX_OWN_RESULTS).map((entry) => entry.item);
  }, [deferredTrimmed, pastedUrl, preparedTracked]);

  // 1b. Lazy-load the shop catalogue bundle once the user focuses or starts typing.
  useEffect(() => {
    if (catalogueMod || (!focused && trimmed.length === 0)) return;
    let cancelled = false;
    void loadCatalogueModule().then((mod) => {
      if (!cancelled) setCatalogueMod(mod);
    });
    return () => {
      cancelled = true;
    };
  }, [catalogueMod, focused, trimmed.length]);

  useEffect(() => {
    if (trimmed.length < MIN_CATALOGUE_CHARS || pastedUrl) {
      setCatalogueQuery('');
      return;
    }

    const timer = window.setTimeout(() => {
      setCatalogueQuery(trimmed);
    }, CATALOGUE_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
    };
  }, [trimmed, pastedUrl]);

  const catalogueMatches = useMemo(() => {
    if (!catalogueMod || catalogueQuery.length < MIN_CATALOGUE_CHARS) return [];
    return catalogueMod.searchCatalogue(
      catalogueQuery,
      catalogueMod.getCatalogue().items,
      MAX_CATALOGUE_RESULTS
    );
  }, [catalogueMod, catalogueQuery]);

  const selectedCatalogueItems = useMemo(
    () =>
      catalogueMod
        ? catalogueMatches.filter(
            (item) =>
              checkedCatalogueIds.has(item.id) &&
              !catalogueMod.isItemTracked(item, effectiveTrackedUrlSet) &&
              !catalogueMod.isCatalogueItemPausedOnly(item)
          )
        : [],
    [catalogueMod, catalogueMatches, checkedCatalogueIds, effectiveTrackedUrlSet]
  );

  const toggleCatalogueItem = useCallback(
    (itemId: string) => {
      if (isDemo || catalogueSaving) return;
      setCatalogueError(null);
      setCheckedCatalogueIds((prev) => {
        const next = new Set(prev);
        if (next.has(itemId)) next.delete(itemId);
        else next.add(itemId);
        return next;
      });
    },
    [isDemo, catalogueSaving]
  );

  const toggleCatalogueShop = useCallback(
    (item: CatalogueItem, retailer: string) => {
      if (isDemo || catalogueSaving || isShopPaused(retailer)) return;
      setCatalogueError(null);
      setShopsByItemId((prev) => {
        const activeLinks = item.links.filter((link) => !isLinkPaused(link));
        const current = prev[item.id] ?? activeLinks.map((link) => link.retailer);
        const has = current.includes(retailer);
        if (has) {
          if (current.length <= 1) return prev;
          return { ...prev, [item.id]: current.filter((r) => r !== retailer) };
        }
        const nextSet = new Set([...current, retailer]);
        const ordered = activeLinks
          .map((link) => link.retailer)
          .filter((r) => nextSet.has(r));
        return { ...prev, [item.id]: ordered };
      });
    },
    [isDemo, catalogueSaving]
  );

  const recordRecent = useCallback((term: string) => {
    const clean = term.trim();
    if (clean.length < 2) return;
    setRecentSearches((prev) => {
      const next = addRecentSearch(prev, clean, 5);
      writeRecentSearches(next);
      return next;
    });
  }, []);

  const handleTrackCatalogue = useCallback(async () => {
    if (isDemo || catalogueSaving || selectedCatalogueItems.length === 0) return;
    setCatalogueSaving(true);
    setCatalogueError(null);
    setCatalogueStatus(null);

    const itemIds = selectedCatalogueItems.map((item) => item.id);
    const perItemRetailers: Record<string, string[]> = {};
    const retailerUnion = new Set<string>();

    for (const item of selectedCatalogueItems) {
      const activeLinks = item.links.filter((link) => !isLinkPaused(link));
      const chosen = (shopsByItemId[item.id] ?? activeLinks.map((link) => link.retailer)).filter(
        (retailer) => !isShopPaused(retailer)
      );
      const safeChosen =
        chosen.length > 0 ? chosen : activeLinks.slice(0, 1).map((link) => link.retailer);
      if (safeChosen.length === 0) continue;
      perItemRetailers[item.id] = safeChosen;
      for (const shop of safeChosen) {
        retailerUnion.add(shop);
      }
    }

    try {
      const response = await fetch('/api/catalogue/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          itemIds,
          retailers: [...retailerUnion],
          perItemRetailers,
          category: null,
          skipPaused: true
        })
      });
      const data = (await response.json().catch(() => ({}))) as {
        added?: Array<{ itemId: string; productId: string }>;
        skipped?: Array<{ itemId: string; reason: string }>;
        error?: string;
      };
      if (!response.ok) {
        throw new Error(data.error || 'Could not add products.');
      }

      const added = data.added || [];
      const trackedItemIds = new Set<string>([
        ...added.map((entry) => entry.itemId),
        ...(data.skipped || [])
          .filter((entry) => entry.reason === 'tracked')
          .map((entry) => entry.itemId)
      ]);

      const newUrls = selectedCatalogueItems
        .filter((item) => trackedItemIds.has(item.id))
        .flatMap((item) => item.links.map((link) => link.url));

      if (newUrls.length > 0) {
        setAddedCatalogueUrls((prev) => [...prev, ...newUrls]);
      }

      setCheckedCatalogueIds((prev) => {
        const next = new Set(prev);
        for (const id of trackedItemIds) next.delete(id);
        return next;
      });

      if (trimmed.length >= 2) {
        recordRecent(trimmed);
      }

      if (added.length > 0) {
        setCatalogueStatus(`Added ${added.length}`);
        if (catalogueStatusTimerRef.current !== null) {
          window.clearTimeout(catalogueStatusTimerRef.current);
        }
        catalogueStatusTimerRef.current = window.setTimeout(() => {
          catalogueStatusTimerRef.current = null;
          setCatalogueStatus(null);
        }, 6000);
        router.refresh();
      }
    } catch (error) {
      setCatalogueError(error instanceof Error ? error.message : 'Could not add products.');
    } finally {
      setCatalogueSaving(false);
    }
  }, [
    isDemo,
    catalogueSaving,
    selectedCatalogueItems,
    shopsByItemId,
    trimmed,
    recordRecent,
    router
  ]);

  const clearRecent = useCallback(() => {
    setRecentSearches([]);
    writeRecentSearches([]);
    setActiveIndex(-1);
    inputRef.current?.focus();
  }, []);

  const fetchCacheFor = useCallback(async (term: string) => {
    cacheAbortRef.current?.abort();
    const controller = new AbortController();
    cacheAbortRef.current = controller;
    const reqId = ++cacheReqIdRef.current;

    setCacheState({ query: term, loading: true, error: false, hits: [] });

    const response = await fetch(`/api/search?q=${encodeURIComponent(term)}`, {
      method: 'GET',
      signal: controller.signal
    }).catch(() => null);

    if (controller.signal.aborted || cacheReqIdRef.current !== reqId) return;

    const data = (await response?.json().catch(() => null)) as SearchApiResponse | null;
    if (controller.signal.aborted || cacheReqIdRef.current !== reqId) return;

    if (!response?.ok || !data) {
      setCacheState({ query: term, loading: false, error: true, hits: [] });
      return;
    }

    setCacheState({
      query: term,
      loading: false,
      error: false,
      hits: data.shops || []
    });
  }, []);

  // 2. Debounced (~350ms) free cache search once user types >= 3 chars (skipped for pasted URLs).
  useEffect(() => {
    cacheAbortRef.current?.abort();
    cacheReqIdRef.current += 1;

    if (trimmed.length < MIN_CACHE_CHARS || pastedUrl) {
      setCacheState(EMPTY_CACHE);
      return;
    }

    // If a live search already succeeded for this exact query, keep those results.
    if (liveState.query === trimmed && !liveState.error && !liveState.loading) {
      return;
    }

    const timer = window.setTimeout(() => {
      void fetchCacheFor(trimmed);
    }, CACHE_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
    };
  }, [trimmed, pastedUrl, fetchCacheFor, liveState.query, liveState.error, liveState.loading]);

  // 3. Explicit paid live search (Enter or "Search shops" button).
  const runLiveSearch = useCallback(
    async (explicitQuery?: string) => {
      const nextQuery = (explicitQuery ?? query).trim();
      if (!nextQuery) return;

      cacheAbortRef.current?.abort();
      cacheReqIdRef.current += 1;
      liveAbortRef.current?.abort();

      const controller = new AbortController();
      liveAbortRef.current = controller;
      const reqId = ++liveReqIdRef.current;

      setListDismissed(false);
      setOpenId(null);
      setActiveIndex(-1);
      recordRecent(nextQuery);

      setLiveState((prev) => ({
        query: nextQuery,
        loading: true,
        error: false,
        hits: prev.query === nextQuery ? prev.hits : [],
        limited: null,
        cached: false
      }));

      const response = await fetch('/api/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: nextQuery }),
        signal: controller.signal
      }).catch(() => null);

      if (controller.signal.aborted || liveReqIdRef.current !== reqId) return;

      const data = (await response?.json().catch(() => null)) as SearchApiResponse | null;
      if (controller.signal.aborted || liveReqIdRef.current !== reqId) return;

      if (response?.ok && data) {
        setLiveState({
          query: nextQuery,
          loading: false,
          error: false,
          hits: data.shops || [],
          limited: data.limited ?? null,
          cached: Boolean(data.cached)
        });
        return;
      }

      setLiveState((prev) => ({
        query: nextQuery,
        loading: false,
        error: true,
        hits: prev.query === nextQuery ? prev.hits : [],
        limited: 'error',
        cached: false
      }));
    },
    [query, recordRecent]
  );

  const hasLiveForQuery = trimmed.length > 0 && liveState.query === trimmed;
  const hasCacheForQuery = trimmed.length >= MIN_CACHE_CHARS && cacheState.query === trimmed;
  const partitionedShops = useMemo(() => {
    const raw = hasLiveForQuery ? liveState.hits : hasCacheForQuery ? cacheState.hits : [];
    return partitionShopHits(raw);
  }, [hasLiveForQuery, liveState.hits, hasCacheForQuery, cacheState.hits]);
  const {
    supported: supportedShops,
    paused: pausedShops,
    other: otherShops
  } = partitionedShops;
  const shops = useMemo(
    () => [...supportedShops, ...pausedShops, ...otherShops],
    [supportedShops, pausedShops, otherShops]
  );
  const isLiveLoading = hasLiveForQuery && liveState.loading;
  const isCacheLoading = !hasLiveForQuery && hasCacheForQuery && cacheState.loading;
  const limited = hasLiveForQuery ? liveState.limited : null;
  const errorSource: 'live' | 'cache' | null =
    hasLiveForQuery && liveState.error
      ? 'live'
      : !hasLiveForQuery && hasCacheForQuery && cacheState.error
        ? 'cache'
        : null;

  // Match shop hits against tracked URLs or near-identical product names.
  const trackedMatchByHitId = useMemo(() => {
    const matches = new Map<string, string>();
    for (const hit of shops) {
      if (hit.url) {
        const key = urlKey(hit.url);
        const byUrl = urlToProductId.get(key);
        if (byUrl) {
          matches.set(hit.id, byUrl);
          continue;
        }
        if (trackedUrlSet.has(key)) {
          matches.set(hit.id, '');
          continue;
        }
      }
      const near = trackedItems.find((item) => isNearIdenticalName(hit.name, item.name));
      if (near) {
        matches.set(hit.id, near.id);
      }
    }
    return matches;
  }, [shops, trackedItems, trackedUrlSet, urlToProductId]);

  const showRecent = !trimmed && focused && !listDismissed && recentSearches.length > 0;
  const showResultsPanel = trimmed.length > 0 && !listDismissed;
  const isListOpen = showRecent || showResultsPanel;

  const flatOptions = useMemo<FlatOption[]>(() => {
    if (showRecent) {
      return recentSearches.map((term) => ({ kind: 'recent', term }));
    }
    if (!showResultsPanel) return [];
    return [
      ...ownMatches.map((item): FlatOption => ({ kind: 'own', item })),
      ...shops.map((hit): FlatOption => ({ kind: 'shop', hit }))
    ];
  }, [showRecent, recentSearches, showResultsPanel, ownMatches, shops]);

  useEffect(() => {
    if (activeIndex >= flatOptions.length) {
      setActiveIndex(flatOptions.length > 0 ? flatOptions.length - 1 : -1);
    }
  }, [activeIndex, flatOptions.length]);

  const activeOptionId =
    isListOpen && activeIndex >= 0 && activeIndex < flatOptions.length
      ? `${listboxId}-opt-${activeIndex}`
      : undefined;

  useEffect(() => {
    if (!activeOptionId) return;
    const node = document.getElementById(activeOptionId);
    node?.scrollIntoView({ block: 'nearest' });
  }, [activeOptionId]);

  const jumpToTracked = useCallback(
    (productId: string) => {
      if (trimmed.length >= 2) {
        recordRecent(trimmed);
      }
      setListDismissed(true);
      setActiveIndex(-1);
      setOpenId(null);

      if (onSelectTracked) {
        try {
          window.history.replaceState(null, '', `#p-${productId}`);
        } catch {
          // ignore
        }
        onSelectTracked(productId);
        return;
      }

      const card = document.getElementById(`p-${productId}`);
      if (card) {
        const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        card.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'center' });
        card.classList.remove('is-highlight');
        void card.offsetWidth;
        card.classList.add('is-highlight');
        card.focus({ preventScroll: true });
        window.setTimeout(() => card.classList.remove('is-highlight'), 1800);
        return;
      }

      router.push(`/#p-${productId}`);
    },
    [trimmed, recordRecent, onSelectTracked, router]
  );

  const selectRecent = useCallback((term: string) => {
    setQuery(term);
    setListDismissed(false);
    setActiveIndex(-1);
    setOpenId(null);
    inputRef.current?.focus();
  }, []);

  const clearAll = useCallback(() => {
    cacheAbortRef.current?.abort();
    liveAbortRef.current?.abort();
    cacheReqIdRef.current += 1;
    liveReqIdRef.current += 1;
    setQuery('');
    setCatalogueQuery('');
    setCheckedCatalogueIds(new Set());
    setCatalogueStatus(null);
    setCatalogueError(null);
    setCacheState(EMPTY_CACHE);
    setLiveState(EMPTY_LIVE);
    setOpenId(null);
    setActiveIndex(-1);
    setListDismissed(false);
    inputRef.current?.focus();
  }, []);

  const activateOption = useCallback(
    (option: FlatOption) => {
      if (option.kind === 'recent') {
        selectRecent(option.term);
        return;
      }
      if (option.kind === 'own') {
        jumpToTracked(option.item.id);
        return;
      }
      if (trimmed.length >= 2) {
        recordRecent(trimmed);
      }
      setOpenId((current) => (current === option.hit.id ? null : option.hit.id));
    },
    [selectRecent, jumpToTracked, trimmed, recordRecent]
  );

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pastedUrl) {
      if (pastedTrackedId) {
        jumpToTracked(pastedTrackedId);
      } else {
        router.push(isDemo ? '/register' : pastedUrl.trackHref);
      }
      return;
    }
    if (trimmed) {
      void runLiveSearch(trimmed);
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (listDismissed) {
        setListDismissed(false);
      }
      if (flatOptions.length > 0) {
        setActiveIndex((current) => (current + 1) % flatOptions.length);
      }
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (listDismissed) {
        setListDismissed(false);
      }
      if (flatOptions.length > 0) {
        setActiveIndex((current) => (current <= 0 ? flatOptions.length - 1 : current - 1));
      }
      return;
    }

    if (event.key === 'Enter') {
      if (pastedUrl) {
        event.preventDefault();
        if (pastedTrackedId) {
          jumpToTracked(pastedTrackedId);
        } else {
          router.push(isDemo ? '/register' : pastedUrl.trackHref);
        }
        return;
      }
      if (isListOpen && activeIndex >= 0 && activeIndex < flatOptions.length) {
        event.preventDefault();
        activateOption(flatOptions[activeIndex]);
        return;
      }
      if (trimmed) {
        event.preventDefault();
        void runLiveSearch(trimmed);
      }
      return;
    }

    if (event.key === 'Escape') {
      if (isListOpen) {
        event.preventDefault();
        setListDismissed(true);
        setActiveIndex(-1);
        setOpenId(null);
      } else if (query.length > 0) {
        event.preventDefault();
        clearAll();
      }
    }
  }

  // Live status announcement text for screen readers and subtle status line.
  const statusAnnouncement = useMemo(() => {
    if (isLiveLoading) return 'Searching shops…';
    if (!trimmed || listDismissed) return '';
    if (pastedUrl) {
      if (pastedTrackedId !== undefined) return 'Already on your list';
      if (pastedUrl.paused) {
        return `${pastedUrl.retailer || 'Shop'} link detected. Price checks are paused for this shop.`;
      }
      return `${pastedUrl.retailer ? `${pastedUrl.retailer} product link` : 'Shop link'} ready to track`;
    }
    if (errorSource) return 'Shops did not answer.';

    const parts: string[] = [];
    if (ownMatches.length > 0) {
      parts.push(`${ownMatches.length} on your list`);
    }
    if (catalogueMatches.length > 0) {
      parts.push(`${catalogueMatches.length} from our shop list`);
    }
    if (supportedShops.length > 0) {
      parts.push(`${supportedShops.length} from shops we check`);
    }
    if (pausedShops.length > 0) {
      parts.push(`${pausedShops.length} from paused shops`);
    }
    if (otherShops.length > 0) {
      parts.push(`${otherShops.length} from other shops`);
    }

    if (limited && limited !== 'error') {
      const limitMsg = LIMIT_TEXT[limited];
      return parts.length > 0 ? `${parts.join(', ')}. ${limitMsg}` : limitMsg;
    }

    if (isCacheLoading) {
      return parts.length > 0 ? `${parts.join(', ')}. Checking shops…` : 'Checking shops…';
    }

    if (parts.length > 0) return parts.join(', ');
    return 'No matches on your list';
  }, [
    isLiveLoading,
    trimmed,
    listDismissed,
    pastedUrl,
    pastedTrackedId,
    errorSource,
    ownMatches.length,
    catalogueMatches.length,
    supportedShops.length,
    pausedShops.length,
    otherShops.length,
    limited,
    isCacheLoading
  ]);

  const showEmptyOwnState =
    showResultsPanel &&
    !pastedUrl &&
    ownMatches.length === 0 &&
    catalogueMatches.length === 0 &&
    shops.length === 0 &&
    !isLiveLoading &&
    !isCacheLoading &&
    !errorSource;

  const showGoogleFallback =
    showResultsPanel &&
    !pastedUrl &&
    trimmed.length > 0 &&
    (Boolean(limited) ||
      Boolean(errorSource) ||
      (hasLiveForQuery && !isLiveLoading && shops.length === 0) ||
      showEmptyOwnState);

  const showDirectShopSearch =
    showResultsPanel &&
    !pastedUrl &&
    trimmed.length >= 2 &&
    !isLiveLoading;

  const directShopLinks = useMemo(
    () => (showDirectShopSearch ? buildDirectShopSearchLinks(trimmed) : []),
    [showDirectShopSearch, trimmed]
  );

  const ownStartIndex = 0;
  const supportedStartIndex = ownMatches.length;
  const pausedStartIndex = supportedStartIndex + supportedShops.length;
  const otherStartIndex = pausedStartIndex + pausedShops.length;
  const mostlyUntrackable = areShopHitsMostlyUntrackable(shops) || showGoogleFallback;

  return (
    <section
      ref={rootRef}
      className="product-search card"
      aria-label="Search your list or shops"
      aria-busy={isLiveLoading || isCacheLoading}
    >
      <form onSubmit={handleSubmit} role="search" className="product-search-form">
        <div className="product-search-field">
          <Search className="product-search-icon" size={18} aria-hidden="true" />
          <input
            ref={inputRef}
            className="product-search-input"
            type="text"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            spellCheck={false}
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={isListOpen}
            aria-controls={listboxId}
            aria-activedescendant={activeOptionId}
            aria-label="Search your list or shops"
            aria-keyshortcuts={enableSlashShortcut ? '/' : undefined}
            value={query}
            onFocus={() => {
              setFocused(true);
              setListDismissed(false);
            }}
            onChange={(event) => {
              setQuery(event.target.value);
              setListDismissed(false);
              setActiveIndex(-1);
              setOpenId(null);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Search your list or shops"
            maxLength={120}
          />
          {query.length > 0 ? (
            <button
              type="button"
              className="product-search-clear-icon"
              aria-label="Clear search"
              onClick={clearAll}
            >
              <X size={16} aria-hidden="true" />
            </button>
          ) : null}
        </div>
        <button
          className="button primary"
          type="submit"
          disabled={isLiveLoading || !trimmed}
        >
          {isLiveLoading ? <LoaderCircle className="spin" size={16} aria-hidden="true" /> : null}
          {isLiveLoading
            ? 'Searching…'
            : pastedUrl
              ? pastedTrackedId
                ? 'View on list'
                : 'Track link'
              : 'Search shops'}
        </button>
      </form>

      <div className="product-search-status" role="status" aria-live="polite">
        {statusAnnouncement ? (
          <span
            className={
              showEmptyOwnState
                ? 'visually-hidden'
                : limited || errorSource
                  ? 'product-search-status-warn'
                  : undefined
            }
          >
            {statusAnnouncement}
          </span>
        ) : null}
      </div>

      {isListOpen ? (
        <div id={listboxId} role="listbox" aria-label="Search results" className="product-search-panel">
          {showRecent ? (
            <div role="group" aria-labelledby={recentHeadingId} className="product-search-group">
              <div className="product-search-group-head">
                <span id={recentHeadingId} className="product-search-group-label">
                  Recent
                </span>
                <button
                  type="button"
                  className="product-search-clear-recent"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={clearRecent}
                >
                  Clear
                </button>
              </div>
              <div className="product-search-recent-list">
                {recentSearches.map((term, idx) => {
                  const isActive = activeIndex === idx;
                  return (
                    <div
                      key={term}
                      id={`${listboxId}-opt-${idx}`}
                      role="option"
                      aria-selected={isActive}
                      className={`product-search-recent-item${isActive ? ' is-active' : ''}`}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => selectRecent(term)}
                    >
                      <Clock size={14} aria-hidden="true" />
                      <span>{term}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          {showResultsPanel && pastedUrl ? (
            <div className="product-search-group">
              <div className="product-search-pasted">
                <div className="product-search-pasted-info">
                  {pastedUrl.retailer ? (
                    <RetailerLogo retailer={pastedUrl.retailer} url={pastedUrl.url} />
                  ) : (
                    <Link2 size={16} aria-hidden="true" />
                  )}
                  <div className="product-search-pasted-copy">
                    <strong>
                      {pastedUrl.retailer
                        ? `${pastedUrl.retailer} product link`
                        : 'Shop link detected'}
                    </strong>
                    {pastedTrackedId !== undefined ? (
                      <span className="hint">This link is already on your list.</span>
                    ) : pastedUrl.paused ? (
                      <span className="hint">Price checks are paused for this shop.</span>
                    ) : !pastedUrl.supported ? (
                      <span className="hint">Not checked automatically yet, but you can still save it.</span>
                    ) : (
                      <span className="hint">Track this link directly on your list.</span>
                    )}
                  </div>
                </div>
                {pastedTrackedId ? (
                  <button
                    type="button"
                    className="button primary"
                    onClick={() => jumpToTracked(pastedTrackedId)}
                  >
                    View on my list
                  </button>
                ) : pastedTrackedId === '' ? (
                  <span className="product-search-onlist-mark">
                    <Check size={12} aria-hidden="true" /> On your list
                  </span>
                ) : isDemo ? (
                  <Link className="button primary" href="/register">
                    Make my own list
                  </Link>
                ) : (
                  <Link className="button primary" href={pastedUrl.trackHref}>
                    Track this link
                  </Link>
                )}
              </div>
            </div>
          ) : null}

          {showResultsPanel && ownMatches.length > 0 ? (
            <div role="group" aria-labelledby={ownHeadingId} className="product-search-group">
              <div className="product-search-group-head">
                <span id={ownHeadingId} className="product-search-group-label">
                  On your list
                </span>
              </div>
              <div className="product-search-own-list">
                {ownMatches.map((item, idx) => {
                  const optIndex = ownStartIndex + idx;
                  const isActive = activeIndex === optIndex;
                  const staleLabel = item.stalePrice !== null ? formatLastSeen(item.lastSeenAt) : '';
                  return (
                    <div
                      key={item.id}
                      id={`${listboxId}-opt-${optIndex}`}
                      role="option"
                      aria-selected={isActive}
                      className={`product-search-own-row${isActive ? ' is-active' : ''}`}
                      onMouseEnter={() => setActiveIndex(optIndex)}
                      onClick={() => jumpToTracked(item.id)}
                    >
                      <span className="product-search-own-thumb">
                        <ProductVisual source={item.thumb} name={item.name} shop={item.shop} />
                      </span>
                      <span className="product-search-text">
                        <strong>{item.name}</strong>
                        {item.shop ? (
                          <span>
                            <RetailerLogo retailer={item.shop} />
                            {item.shop}
                          </span>
                        ) : null}
                      </span>
                      <span className="product-search-own-price">
                        {item.price !== null ? (
                          <b>{formatMoney(item.price)}</b>
                        ) : item.stalePrice !== null ? (
                          <>
                            <b className="is-stale">{formatMoney(item.stalePrice)}</b>
                            {staleLabel ? <small>Last seen {staleLabel}</small> : null}
                          </>
                        ) : (
                          <small>No price yet</small>
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          {showResultsPanel && catalogueMatches.length > 0 ? (
            <div role="group" aria-labelledby={catalogueHeadingId} className="product-search-group">
              <div className="product-search-group-head">
                <div className={catalogueStyles.groupTitle}>
                  <span id={catalogueHeadingId} className="product-search-group-label">
                    From our shop list
                  </span>
                  <InfoTip label="About our shop list">
                    Products we already know at several shops. Pick the shops to watch.
                  </InfoTip>
                </div>
                {catalogueStatus ? (
                  <span className={catalogueStyles.statusBadge} role="status">
                    <Check size={13} aria-hidden="true" />
                    {catalogueStatus}
                  </span>
                ) : null}
              </div>

              {catalogueError ? (
                <p className={catalogueStyles.error} role="alert">
                  {catalogueError}
                </p>
              ) : null}

              <div className={catalogueStyles.list}>
                {catalogueMatches.map((item) => {
                  const alreadyTracked = catalogueMod
                    ? catalogueMod.isItemTracked(item, effectiveTrackedUrlSet)
                    : false;
                  const pausedOnly = catalogueMod
                    ? catalogueMod.isCatalogueItemPausedOnly(item)
                    : false;
                  const activeLinks = item.links.filter((link) => !isLinkPaused(link));
                  const checked = !alreadyTracked && !pausedOnly && checkedCatalogueIds.has(item.id);
                  const chosenShops =
                    shopsByItemId[item.id] ?? activeLinks.map((link) => link.retailer);
                  const chosenSet = new Set(chosenShops);
                  const lowest = catalogueMod ? catalogueMod.lowestCataloguePrice(item) : null;

                  return (
                    <div
                      key={item.id}
                      className={`${catalogueStyles.row}${checked ? ` ${catalogueStyles.rowChecked}` : ''}${pausedOnly ? ` ${catalogueStyles.rowPaused}` : ''}`}
                    >
                      <CatalogueItemThumb item={item} />
                      <div className={catalogueStyles.info}>
                        <span className={catalogueStyles.name}>{item.name}</span>
                        {lowest ? (
                          <span className={catalogueStyles.price}>
                            {lowest.paused
                              ? `last seen ${formatMoney(lowest.price)} at ${lowest.retailer} · paused`
                              : `from ${formatMoney(lowest.price)} at ${lowest.retailer}`}
                          </span>
                        ) : null}
                      </div>
                      <div className={catalogueStyles.action}>
                        {alreadyTracked ? (
                          <span className={catalogueStyles.onList}>
                            <Check size={12} aria-hidden="true" />
                            On your list
                          </span>
                        ) : pausedOnly ? (
                          <span className={catalogueStyles.pausedTag} title={pausedShopTip(item.links[0]?.retailer)}>
                            Paused
                          </span>
                        ) : (
                          <label
                            className={`${catalogueStyles.checkWrap}${isDemo || catalogueSaving ? ` ${catalogueStyles.checkWrapDisabled}` : ''}`}
                          >
                            <input
                              type="checkbox"
                              className={catalogueStyles.checkbox}
                              checked={checked}
                              disabled={isDemo || catalogueSaving}
                              aria-label={`Select ${item.name}`}
                              onChange={() => toggleCatalogueItem(item.id)}
                            />
                          </label>
                        )}
                      </div>
                      <div className={catalogueStyles.chips} role="group" aria-label={`Shops for ${item.name}`}>
                        {item.links.map((link) => {
                          const linkPaused = isLinkPaused(link);
                          const active = !linkPaused && chosenSet.has(link.retailer);
                          return (
                            <button
                              key={link.url}
                              type="button"
                              className={`${catalogueStyles.shopChip}${active ? ` ${catalogueStyles.shopChipActive}` : ''}${linkPaused ? ` ${catalogueStyles.shopChipPaused}` : ''}`}
                              aria-pressed={active}
                              aria-label={linkPaused ? `${link.retailer} (price checks paused)` : undefined}
                              title={linkPaused ? pausedShopTip(link.retailer) : undefined}
                              disabled={linkPaused || alreadyTracked || isDemo || catalogueSaving}
                              onClick={() => toggleCatalogueShop(item, link.retailer)}
                            >
                              <RetailerLogo retailer={link.retailer} url={link.url} />
                              <span>{linkPaused ? `${link.retailer} · paused` : link.retailer}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          {showResultsPanel && (isLiveLoading || isCacheLoading) && shops.length === 0 ? (
            <div role="group" aria-labelledby={loadingShopsHeadingId} className="product-search-group">
              <div className="product-search-group-head">
                <span id={loadingShopsHeadingId} className="product-search-group-label">
                  Shops
                </span>
                <span className="product-search-group-meta">
                  <LoaderCircle className="spin" size={14} aria-hidden="true" />
                  {isLiveLoading ? 'Searching…' : 'Checking…'}
                </span>
              </div>
              <div className="product-search-results" aria-hidden="true">
                {[0, 1, 2].map((n) => (
                  <div key={n} className="product-search-skel" />
                ))}
              </div>
            </div>
          ) : null}

          {showResultsPanel && supportedShops.length > 0 ? (
            <div role="group" aria-labelledby={supportedShopsHeadingId} className="product-search-group">
              <div className="product-search-group-head">
                <span id={supportedShopsHeadingId} className="product-search-group-label">
                  Shops we check
                </span>
                {isCacheLoading || isLiveLoading ? (
                  <span className="product-search-group-meta">
                    <LoaderCircle className="spin" size={14} aria-hidden="true" />
                    {isLiveLoading ? 'Searching…' : 'Checking…'}
                  </span>
                ) : null}
              </div>

              <ProductSearchHits
                listboxId={listboxId}
                shops={supportedShops}
                shopStartIndex={supportedStartIndex}
                activeIndex={activeIndex}
                openId={openId}
                doneIds={doneIds}
                trackedMatchByHitId={trackedMatchByHitId}
                isDemo={isDemo}
                trackedUrlSet={trackedUrlSet}
                trimmed={trimmed}
                onHoverIndex={setActiveIndex}
                onJumpTracked={jumpToTracked}
                onToggleHit={(hitId, trimmedQuery) => {
                  if (trimmedQuery.length >= 2) recordRecent(trimmedQuery);
                  setOpenId((current) => (current === hitId ? null : hitId));
                }}
                onDoneHit={(hitId, productId) => {
                  setDoneIds((current) => new Map(current).set(hitId, productId));
                  setOpenId(null);
                }}
              />
            </div>
          ) : null}

          {showResultsPanel && pausedShops.length > 0 ? (
            <div role="group" aria-labelledby={pausedShopsHeadingId} className="product-search-group">
              <div className="product-search-group-head">
                <span id={pausedShopsHeadingId} className="product-search-group-label">
                  Paused shops
                </span>
              </div>

              <ProductSearchHits
                listboxId={listboxId}
                shops={pausedShops}
                shopStartIndex={pausedStartIndex}
                activeIndex={activeIndex}
                openId={openId}
                doneIds={doneIds}
                trackedMatchByHitId={trackedMatchByHitId}
                isDemo={isDemo}
                trackedUrlSet={trackedUrlSet}
                trimmed={trimmed}
                onHoverIndex={setActiveIndex}
                onJumpTracked={jumpToTracked}
                onToggleHit={(hitId, trimmedQuery) => {
                  if (trimmedQuery.length >= 2) recordRecent(trimmedQuery);
                  setOpenId((current) => (current === hitId ? null : hitId));
                }}
                onDoneHit={(hitId, productId) => {
                  setDoneIds((current) => new Map(current).set(hitId, productId));
                  setOpenId(null);
                }}
              />
            </div>
          ) : null}

          {showResultsPanel && otherShops.length > 0 ? (
            <div role="group" aria-labelledby={otherShopsHeadingId} className="product-search-group">
              <div className="product-search-group-head">
                <span id={otherShopsHeadingId} className="product-search-group-label">
                  Other shops
                </span>
                {supportedShops.length === 0 && (isCacheLoading || isLiveLoading) ? (
                  <span className="product-search-group-meta">
                    <LoaderCircle className="spin" size={14} aria-hidden="true" />
                    {isLiveLoading ? 'Searching…' : 'Checking…'}
                  </span>
                ) : null}
              </div>

              <ProductSearchHits
                listboxId={listboxId}
                shops={otherShops}
                shopStartIndex={otherStartIndex}
                activeIndex={activeIndex}
                openId={openId}
                doneIds={doneIds}
                trackedMatchByHitId={trackedMatchByHitId}
                isDemo={isDemo}
                trackedUrlSet={trackedUrlSet}
                trimmed={trimmed}
                onHoverIndex={setActiveIndex}
                onJumpTracked={jumpToTracked}
                onToggleHit={(hitId, trimmedQuery) => {
                  if (trimmedQuery.length >= 2) recordRecent(trimmedQuery);
                  setOpenId((current) => (current === hitId ? null : hitId));
                }}
                onDoneHit={(hitId, productId) => {
                  setDoneIds((current) => new Map(current).set(hitId, productId));
                  setOpenId(null);
                }}
              />
            </div>
          ) : null}

          {showEmptyOwnState ? (
            <div className="product-search-empty">
              <p>No matches on your list</p>
              <div className="product-search-empty-actions">
                {!hasLiveForQuery ? (
                  <button
                    type="button"
                    className="button primary"
                    onClick={() => void runLiveSearch(trimmed)}
                  >
                    Search shops
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}

          {errorSource ? (
            <div className="product-search-error">
              <p>Shops did not answer.</p>
              <button
                type="button"
                className="button"
                onClick={() => {
                  if (errorSource === 'live') {
                    void runLiveSearch(trimmed);
                  } else {
                    void fetchCacheFor(trimmed);
                  }
                }}
              >
                <RotateCcw size={14} aria-hidden="true" />
                Try again
              </button>
            </div>
          ) : null}

          {showDirectShopSearch || showGoogleFallback ? (
            <div className="product-search-footer">
              {directShopLinks.length > 0 ? (
                <div className="product-search-direct">
                  <span className="product-search-direct-label">
                    {mostlyUntrackable
                      ? 'Search shops we check, then paste the product link:'
                      : 'Search a shop directly:'}
                  </span>
                  <div className="product-search-direct-chips">
                    {directShopLinks.map((shopLink) => (
                      <a
                        key={shopLink.key}
                        className="product-search-direct-chip"
                        href={shopLink.href}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <RetailerLogo retailer={shopLink.shop} url={shopLink.href} />
                        <span>{shopLink.shop}</span>
                        <ExternalLink size={12} aria-hidden="true" />
                      </a>
                    ))}
                  </div>
                </div>
              ) : null}
              <div className="product-search-footer-actions">
                {!isDemo ? (
                  <Link className="button secondary search-fallback" href="/add">
                    <Link2 size={14} aria-hidden="true" />
                    Paste a shop link
                  </Link>
                ) : null}
                {showGoogleFallback ? (
                  <a
                    className="button secondary search-fallback"
                    href={`https://www.google.com.au/search?tbm=shop&q=${encodeURIComponent(trimmed)}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Search Google Shopping <ExternalLink size={14} aria-hidden="true" />
                  </a>
                ) : null}
              </div>
            </div>
          ) : null}

          {showResultsPanel && !isDemo && selectedCatalogueItems.length > 0 ? (
            <div className={catalogueStyles.stickyBar}>
              <button
                type="button"
                className={`button primary ${catalogueStyles.trackButton}`}
                disabled={catalogueSaving}
                onClick={() => void handleTrackCatalogue()}
              >
                {catalogueSaving ? (
                  <LoaderCircle className="spin" size={16} aria-hidden="true" />
                ) : null}
                {catalogueSaving ? 'Adding…' : `Track ${selectedCatalogueItems.length}`}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
