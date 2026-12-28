'use client';

import {
  ArrowUp,
  CarFront,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Eye,
  EyeOff,
  Maximize2,
  Search,
  SlidersHorizontal,
  Undo2,
  X
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  AU_STATUS_LABEL,
  countItemsByTab,
  filterDiecastItems,
  HIDEABLE_SECTIONS,
  SECTION_META,
  SECTION_ORDER,
  sortDiecastItems,
  type BoardTab,
  type DiecastBoardData,
  type DiecastItem,
  type DiecastSectionId,
  type HotSinglesBrandFilter,
  type MainlineSubFilter,
  type MatchboxFormatFilter
} from '@/lib/diecastBoard';
import {
  buildFallbackCnQuery,
  buildXianyuSearchUrl,
  formatCnPrice
} from '@/lib/diecastCnPrice';
import { toggleDiecastHiddenId } from '@/lib/diecastHidden';
import {
  computeHoverPreviewPosition,
  type HoverPreviewBox
} from '@/lib/diecastHoverPreview';

import ImageLightbox from './ImageLightbox';
import InfoTip from './InfoTip';

const TAB_DEFS: ReadonlyArray<{ id: BoardTab; label: string }> = [
  { id: 'y2027', label: '2027' },
  { id: 'y2026', label: '2026' },
  { id: 'leftovers_2025', label: '2025 leftovers' },
  { id: 'archive', label: 'Archive' }
];

const SIDEBAR_STORAGE_KEY = 'pt:dh:sidebar-collapsed';

const MAINLINE_FILTERS: ReadonlyArray<{ id: MainlineSubFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'STH', label: 'STH' },
  { id: 'TH', label: 'TH' }
];

const MATCHBOX_FILTERS: ReadonlyArray<{ id: MatchboxFormatFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'Basics', label: 'Basics' },
  { id: 'Moving Parts', label: 'Moving Parts' }
];

const HOT_SINGLES_FILTERS: ReadonlyArray<{ id: HotSinglesBrandFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'Hot Wheels', label: 'Hot Wheels' },
  { id: 'Matchbox', label: 'Matchbox' }
];

function tierBadgeClass(tier: DiecastItem['tier']): string {
  switch (tier) {
    case 'STH':
    case '0/5':
      return 'dh-tier is-super';
    case 'Super Chase':
    case 'Spectraflame Chase':
    case 'Redline TH':
      return 'dh-tier is-chase';
    case 'Metal Base':
      return 'dh-tier is-metal';
    case '2-Pack':
    case 'Team Transport':
    case 'Hauler':
    case 'Collectors':
      return 'dh-tier is-premium';
    case 'Hype':
    case 'Short Pack':
      return 'dh-tier is-hype';
    case 'Hot Single':
      return 'dh-tier is-single';
    case 'TH':
    default:
      return 'dh-tier is-th';
  }
}

function statusClass(status: DiecastItem['auStatus']): string {
  switch (status) {
    case 'out':
      return 'dh-status is-out';
    case 'coming':
      return 'dh-status is-coming';
    case 'archived':
    default:
      return 'dh-status is-older';
  }
}

function cardMetaLabel(item: DiecastItem): string {
  if (item.section === 'hw_mainline_chases') {
    const parts: string[] = [];
    if (item.seriesNumber) parts.push(`#${item.seriesNumber}`);
    if (item.toyCode) parts.push(item.toyCode);
    return parts.join(' · ') || item.line;
  }
  if (item.section === 'hw_hot_singles') {
    if (item.brand === 'Matchbox') {
      const parts: string[] = [item.line];
      if (item.seriesNumber && item.seriesNumber !== item.line) {
        parts.push(item.seriesNumber);
      }
      return parts.join(' · ');
    }
    const parts: string[] = [];
    if (item.seriesNumber) parts.push(`#${item.seriesNumber}`);
    if (item.toyCode) parts.push(item.toyCode);
    return parts.join(' · ') || item.line;
  }
  if (item.section === 'hw_car_culture_chases') {
    return item.toyCode || item.seriesName || item.line;
  }
  if (item.section === 'mbx_chases') {
    const parts: string[] = [item.line];
    if (item.seriesNumber && item.seriesNumber !== item.line) {
      parts.push(item.seriesNumber);
    }
    return parts.join(' · ');
  }
  if (item.section === 'other_brand_hype') {
    return item.seriesNumber || item.toyCode || item.caseOrMix;
  }
  if (item.seriesNumber && item.seriesNumber !== item.line) {
    return item.seriesNumber;
  }
  return item.toyCode || item.line;
}

function DiecastThumb({
  item,
  size = 'card'
}: {
  item: DiecastItem;
  size?: 'card' | 'modal';
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [item.image]);

  if (!item.image || failed) {
    return (
      <div className={`dh-photo-fallback${size === 'modal' ? ' is-modal' : ''}`} aria-hidden="true">
        <CarFront size={size === 'modal' ? 44 : 28} strokeWidth={1.6} />
        <span>Photo pending</span>
      </div>
    );
  }

  return (
    /* eslint-disable-next-line @next/next/no-img-element -- local pre-sized WebP */
    <img
      src={item.image}
      alt={item.imageKind === 'carded' ? `${item.castingName} carded package` : item.castingName}
      className={`dh-photo-img${size === 'modal' ? ' is-modal' : ''}`}
      loading={size === 'modal' ? 'eager' : 'lazy'}
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}

export default function DiecastBoard({
  data,
  isPinnedInNav,
  initialHiddenIds = []
}: {
  data: DiecastBoardData;
  isPinnedInNav: boolean;
  initialHiddenIds?: string[];
}) {
  const [tab, setTab] = useState<BoardTab>('y2027');
  const [query, setQuery] = useState('');
  const [sectionFilter, setSectionFilter] = useState<DiecastSectionId | null>(null);
  const [mainlineFilter, setMainlineFilter] = useState<MainlineSubFilter>('all');
  const [matchboxFilter, setMatchboxFilter] = useState<MatchboxFormatFilter>('all');
  const [hotSinglesBrandFilter, setHotSinglesBrandFilter] = useState<HotSinglesBrandFilter>('all');
  const [hiddenIds, setHiddenIds] = useState<string[]>(initialHiddenIds);
  const [sessionJustHiddenIds, setSessionJustHiddenIds] = useState<string[]>([]);
  const [showHiddenSingles, setShowHiddenSingles] = useState(false);
  const [hideSaveError, setHideSaveError] = useState<string | null>(null);
  const [selected, setSelected] = useState<DiecastItem | null>(null);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [showFloatDock, setShowFloatDock] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [hoverPreview, setHoverPreview] = useState<{
    item: DiecastItem;
    box: HoverPreviewBox;
  } | null>(null);

  const dialogRef = useRef<HTMLDialogElement>(null);
  const sheetDialogRef = useRef<HTMLDialogElement>(null);
  const controlsSentinelRef = useRef<HTMLDivElement>(null);
  const hoverTimerRef = useRef<number | null>(null);
  const lastTriggerRef = useRef<HTMLButtonElement | null>(null);
  const hiddenIdsRef = useRef<string[]>(initialHiddenIds);

  useEffect(() => {
    hiddenIdsRef.current = hiddenIds;
  }, [hiddenIds]);

  const hiddenSet = useMemo(() => new Set(hiddenIds), [hiddenIds]);
  const justHiddenSet = useMemo(() => new Set(sessionJustHiddenIds), [sessionJustHiddenIds]);

  const tabCounts = useMemo(() => countItemsByTab(data.items), [data.items]);

  const filteredItems = useMemo(
    () =>
      filterDiecastItems(data.items, {
        tab,
        query,
        section: sectionFilter,
        mainlineFilter,
        matchboxFilter,
        hotSinglesBrandFilter
      }),
    [data.items, tab, query, sectionFilter, mainlineFilter, matchboxFilter, hotSinglesBrandFilter]
  );

  const groups = useMemo(() => {
    const buckets = new Map<DiecastSectionId, DiecastItem[]>();
    for (const id of SECTION_ORDER) {
      buckets.set(id, []);
    }
    for (const item of filteredItems) {
      buckets.get(item.section)?.push(item);
    }
    return SECTION_ORDER.map((id) => {
      const allInSection = sortDiecastItems(buckets.get(id) ?? []);
      if (!HIDEABLE_SECTIONS.has(id)) {
        return {
          meta: SECTION_META[id],
          visibleItems: allInSection,
          hiddenItems: [] as DiecastItem[],
          displayItems: allInSection
        };
      }
      const hiddenItems = allInSection.filter((item) => hiddenSet.has(item.id));
      const visibleItems = allInSection.filter((item) => !hiddenSet.has(item.id));
      // Keep items hidden during this visit in their slot as an inline Undo card.
      const displayItems = allInSection.filter(
        (item) => !hiddenSet.has(item.id) || (!showHiddenSingles && justHiddenSet.has(item.id))
      );
      return {
        meta: SECTION_META[id],
        visibleItems,
        hiddenItems,
        displayItems
      };
    }).filter((group) => group.visibleItems.length > 0 || group.hiddenItems.length > 0);
  }, [filteredItems, hiddenSet, justHiddenSet, showHiddenSingles]);

  const sectionCounts = useMemo(() => {
    const allInTab = filterDiecastItems(data.items, { tab, query });
    const map = new Map<DiecastSectionId, number>();
    for (const item of allInTab) {
      map.set(item.section, (map.get(item.section) ?? 0) + 1);
    }
    return map;
  }, [data.items, tab, query]);

  const availableSectionIds = useMemo(
    () => SECTION_ORDER.filter((id) => (sectionCounts.get(id) ?? 0) > 0),
    [sectionCounts]
  );

  const totalInTabForQuery = useMemo(
    () => availableSectionIds.reduce((sum, id) => sum + (sectionCounts.get(id) ?? 0), 0),
    [availableSectionIds, sectionCounts]
  );

  useEffect(() => {
    const sentinel = controlsSentinelRef.current;
    if (!sentinel || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        setShowFloatDock(!entry.isIntersecting && entry.boundingClientRect.top < 0);
      },
      { threshold: 0 }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const sheet = sheetDialogRef.current;
    if (!sheet) return;
    if (sheetOpen) {
      if (!sheet.open) sheet.showModal();
    } else if (sheet.open) {
      sheet.close();
    }
  }, [sheetOpen]);

  const clearHoverPreview = useCallback(() => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    setHoverPreview(null);
  }, []);

  const scheduleHoverPreview = useCallback(
    (item: DiecastItem, el: HTMLElement) => {
      if (!item.image || selected !== null || sheetOpen) return;
      if (
        typeof window === 'undefined' ||
        !window.matchMedia('(hover: hover) and (pointer: fine)').matches
      ) {
        return;
      }
      if (hoverTimerRef.current !== null) {
        window.clearTimeout(hoverTimerRef.current);
      }
      hoverTimerRef.current = window.setTimeout(() => {
        hoverTimerRef.current = null;
        const rect = el.getBoundingClientRect();
        const box = computeHoverPreviewPosition(rect, {
          width: window.innerWidth,
          height: window.innerHeight,
          topOffset: 72
        });
        setHoverPreview({ item, box });
      }, 150);
    },
    [selected, sheetOpen]
  );

  useEffect(() => {
    try {
      if (window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === '1') {
        setSidebarCollapsed(true);
      }
    } catch {
      // Ignore storage access errors in private browsing.
    }
  }, []);

  useEffect(() => {
    window.addEventListener('scroll', clearHoverPreview, { passive: true });
    window.addEventListener('resize', clearHoverPreview, { passive: true });
    return () => {
      window.removeEventListener('scroll', clearHoverPreview);
      window.removeEventListener('resize', clearHoverPreview);
      if (hoverTimerRef.current !== null) {
        window.clearTimeout(hoverTimerRef.current);
      }
    };
  }, [clearHoverPreview]);

  useEffect(() => {
    clearHoverPreview();
  }, [tab, query, sectionFilter, sidebarCollapsed, sheetOpen, clearHoverPreview]);

  function toggleSidebar() {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage write errors.
      }
      return next;
    });
  }

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (selected) {
      setLightboxOpen(false);
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      setLightboxOpen(false);
      dialog.close();
    }
  }, [selected]);

  async function persistHiddenIds(next: string[], prev: string[]) {
    setHideSaveError(null);
    try {
      const res = await fetch('/api/preferences/diecast-hidden', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hiddenIds: next })
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
    } catch {
      hiddenIdsRef.current = prev;
      setHiddenIds(prev);
      setHideSaveError('Could not save hidden state. Please try again.');
    }
  }

  function handleToggleHide(item: DiecastItem, hide: boolean) {
    if (!HIDEABLE_SECTIONS.has(item.section)) return;
    const prev = hiddenIdsRef.current;
    const next = toggleDiecastHiddenId(prev, item.id, hide);
    hiddenIdsRef.current = next;
    setHiddenIds(next);

    if (hide) {
      setSessionJustHiddenIds((curr) => (curr.includes(item.id) ? curr : [...curr, item.id]));
    } else {
      setSessionJustHiddenIds((curr) => curr.filter((id) => id !== item.id));
    }

    void persistHiddenIds(next, prev);
  }

  function openDetail(item: DiecastItem, trigger: HTMLButtonElement) {
    clearHoverPreview();
    lastTriggerRef.current = trigger;
    setSelected(item);
  }

  function closeDetail() {
    setLightboxOpen(false);
    setSelected(null);
    lastTriggerRef.current?.focus();
  }

  function resetFilters() {
    setQuery('');
    setSectionFilter(null);
    setMainlineFilter('all');
    setMatchboxFilter('all');
    setHotSinglesBrandFilter('all');
  }

  function scrollToBoardTop() {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: prefersReduced ? 'auto' : 'smooth' });
  }

  function selectSectionFromSheet(id: DiecastSectionId | null) {
    setSectionFilter(id);
    setSheetOpen(false);
    scrollToBoardTop();
  }

  function renderCard(item: DiecastItem, options?: { isHiddenPreview?: boolean }) {
    const isOtherBrand = item.section === 'other_brand_hype';
    const isHideable = HIDEABLE_SECTIONS.has(item.section);
    const isHiddenPreview = Boolean(options?.isHiddenPreview);
    const showBrandPill = isOtherBrand || (isHideable && item.brand !== 'Hot Wheels');

    const cardButton = (
      <button
        type="button"
        className={`dh-card${item.auStatus === 'coming' ? ' is-coming' : ''}${isHiddenPreview ? ' is-hidden-preview' : ''}`}
        onClick={(event) => openDetail(item, event.currentTarget)}
        aria-label={`${item.castingName}, ${item.year} ${item.caseOrMix}, ${item.tier}${item.toyCode ? `, code ${item.toyCode}` : ''}`}
      >
        <div className="dh-card-top">
          {showBrandPill ? (
            <>
              <span className="dh-brand-pill">{item.brand}</span>
              <span className="dh-case-pill">{item.year}</span>
            </>
          ) : (
            <>
              <span className="dh-case-pill">
                {item.year} {item.caseOrMix}
              </span>
              <span className={tierBadgeClass(item.tier)}>{item.tier}</span>
            </>
          )}
        </div>

        <div
          className="dh-photo-box"
          onMouseEnter={(event) => scheduleHoverPreview(item, event.currentTarget)}
          onMouseLeave={clearHoverPreview}
        >
          <DiecastThumb item={item} size="card" />
        </div>

        <div className="dh-card-body">
          <strong className="dh-casting">{item.castingName}</strong>
          <div className="dh-meta-row">
            <span className="dh-code">{cardMetaLabel(item)}</span>
            <span className={statusClass(item.auStatus)}>{AU_STATUS_LABEL[item.auStatus]}</span>
          </div>
          {item.cnPriceRef &&
          (item.cnPriceRef.confidence === 'high' || item.cnPriceRef.confidence === 'medium') ? (
            <div className="dh-cn-row">
              <span
                className="dh-cn-pill"
                title={`Xianyu carded median${
                  item.cnPriceRef.lowCny != null && item.cnPriceRef.highCny != null
                    ? `: ${formatCnPrice(item.cnPriceRef.lowCny)}–${formatCnPrice(item.cnPriceRef.highCny)}`
                    : ''
                }${
                  item.cnPriceRef.sampleCount
                    ? ` (${item.cnPriceRef.sampleCount} listings, ${item.cnPriceRef.checkedAt})`
                    : ''
                }`}
              >
                CN ~{formatCnPrice(item.cnPriceRef.priceCny)}
              </span>
            </div>
          ) : null}
          {item.whyWorth ? <span className="dh-why">{item.whyWorth}</span> : null}
        </div>
      </button>
    );

    if (!isHideable) {
      return <div key={item.id}>{cardButton}</div>;
    }

    return (
      <div
        key={item.id}
        className={`dh-card-wrap${isHiddenPreview ? ' is-hidden-preview' : ''}`}
      >
        {cardButton}
        {isHiddenPreview ? (
          <button
            type="button"
            className="dh-restore-btn"
            aria-label={`Restore ${item.castingName}`}
            onClick={() => handleToggleHide(item, false)}
          >
            <Undo2 size={13} aria-hidden="true" />
            <span>Restore</span>
          </button>
        ) : (
          <button
            type="button"
            className="dh-hide-btn"
            aria-label={`Hide ${item.castingName}`}
            title="Not interested"
            onClick={() => handleToggleHide(item, true)}
          >
            <EyeOff size={13} aria-hidden="true" />
          </button>
        )}
      </div>
    );
  }

  const selectedIsHideable = selected ? HIDEABLE_SECTIONS.has(selected.section) : false;
  const selectedIsHidden = selected ? hiddenSet.has(selected.id) : false;

  return (
    <main className="dh-page">
      <header className="dh-header">
        <div className="dh-title-row">
          <div className="dh-title-group">
            <span className="page-head-icon" aria-hidden="true">
              <CarFront size={20} strokeWidth={1.9} />
            </span>
            <h1>Diecast hunt</h1>
            <InfoTip label="About shelf order">
              {data.auFocusNote} Hover a photo on desktop to preview larger, or tap any card for details and full-screen zoom.
            </InfoTip>
          </div>
          <span className="dh-updated">Updated {data.updatedAt}</span>
        </div>
        {!isPinnedInNav ? (
          <p className="dh-pin-note">
            Hidden from navigation.{' '}
            <Link href="/account#experimental-features">Pin Hunt tab in Account</Link>
          </p>
        ) : null}
      </header>

      <div className={`dh-layout${sidebarCollapsed ? ' is-collapsed' : ''}`}>
        <aside className="dh-sidebar" aria-label="Diecast filters">
          <div className="dh-sidebar-rail">
            <button
              type="button"
              className="dh-expand-btn"
              onClick={toggleSidebar}
              aria-label="Expand filters sidebar"
              aria-expanded={false}
              title="Show filters"
            >
              <ChevronRight size={16} aria-hidden="true" />
              <span className="dh-rail-year">
                {tab === 'y2027'
                  ? '27'
                  : tab === 'y2026'
                    ? '26'
                    : tab === 'leftovers_2025'
                      ? '25'
                      : 'Ar'}
              </span>
              {query || sectionFilter !== null ? (
                <span className="dh-rail-dot" aria-label="Active filters" />
              ) : null}
            </button>
          </div>

          <div className="dh-controls">
            <div className="dh-sidebar-head">
              <span className="dh-sidebar-label">Filters</span>
              <button
                type="button"
                className="dh-collapse-btn"
                onClick={toggleSidebar}
                aria-label="Collapse filters sidebar"
                aria-expanded={true}
                title="Collapse sidebar"
              >
                <ChevronLeft size={16} aria-hidden="true" />
              </button>
            </div>

            <div className="dh-tabs" role="tablist" aria-label="Release window">
              {TAB_DEFS.map((def) => {
                const active = tab === def.id;
                return (
                  <button
                    key={def.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    className={`dh-tab${active ? ' is-active' : ''}`}
                    onClick={() => {
                      setTab(def.id);
                      setSectionFilter(null);
                    }}
                  >
                    <span>{def.label}</span>
                    <span className="dh-tab-count">{tabCounts[def.id]}</span>
                  </button>
                );
              })}
            </div>

            <div className="dh-search-row">
              <label className="dh-search-box">
                <Search size={16} aria-hidden="true" />
                <span className="sr-only">Filter castings, cases or toy codes</span>
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.currentTarget.value)}
                  placeholder="Filter car, case, number or code…"
                  autoComplete="off"
                />
                {query ? (
                  <button
                    type="button"
                    className="dh-search-clear"
                    aria-label="Clear filter"
                    onClick={() => setQuery('')}
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                ) : null}
              </label>
            </div>

            {availableSectionIds.length > 1 ? (
              <div className="dh-section-chips" aria-label="Filter by line">
                <button
                  type="button"
                  className={`dh-chip${sectionFilter === null ? ' is-active' : ''}`}
                  aria-pressed={sectionFilter === null}
                  onClick={() => setSectionFilter(null)}
                >
                  <span>All lines</span>
                  <span className="dh-chip-count">{totalInTabForQuery}</span>
                </button>
                {availableSectionIds.map((id) => {
                  const active = sectionFilter === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      className={`dh-chip${active ? ' is-active' : ''}`}
                      aria-pressed={active}
                      onClick={() => setSectionFilter(active ? null : id)}
                    >
                      <span>{SECTION_META[id].shortLabel}</span>
                      <span className="dh-chip-count">{sectionCounts.get(id) ?? 0}</span>
                    </button>
                  );
                })}
              </div>
            ) : null}

            {query || sectionFilter !== null ? (
              <button
                type="button"
                className="dh-sidebar-reset"
                onClick={resetFilters}
              >
                Reset filters
              </button>
            ) : null}
          </div>
          <div ref={controlsSentinelRef} className="dh-sentinel" aria-hidden="true" />
        </aside>

        <div className="dh-main-col">
          {data.cardCornerGuides.length > 0 &&
          (tab === 'y2027' || tab === 'y2026' || tab === 'leftovers_2025') ? (
            <details className="dh-corner-guide">
              <summary>
                <span>Mainline card corner &amp; case code guide</span>
                <ChevronDown size={16} aria-hidden="true" />
              </summary>
              <div className="dh-corner-body">
                <ul className="dh-corner-list">
                  {data.cardCornerGuides.map((guide) => (
                    <li key={guide.year} className="dh-corner-item">
                      <span className={`dh-corner-swatch is-${guide.colorKey}`} aria-hidden="true" />
                      <div>
                        <strong>{guide.year}</strong>
                        <span className="dh-corner-name">{guide.colorName}</span>
                        <small>{guide.summary}</small>
                      </div>
                    </li>
                  ))}
                </ul>
                <p className="dh-corner-tip">
                  Case letter check: on international long cards, read the final letter printed at the top of the card back (e.g. ending in <code>Q</code> or <code>A</code>).
                </p>
              </div>
            </details>
          ) : null}

      {groups.length === 0 ? (
        <section className="dh-empty" aria-live="polite">
          {tab === 'archive' && !query ? (
            <>
              <h2>No archived years yet</h2>
              <p>Completed years move here during the annual rollover to keep active pegs fast to scan.</p>
            </>
          ) : (
            <>
              <h2>No matching castings</h2>
              <p>Try a different case letter, toy code or release tab.</p>
              <button type="button" className="button secondary" onClick={resetFilters}>
                Clear filters
              </button>
            </>
          )}
        </section>
      ) : (
        <div className="dh-sections">
          {groups.map(({ meta, visibleItems, hiddenItems, displayItems }) => {
            const isHideableSection = HIDEABLE_SECTIONS.has(meta.id);

            return (
              <section key={meta.id} id={meta.id} className="dh-section" aria-labelledby={`heading-${meta.id}`}>
                <div className="dh-section-head">
                  <div className="dh-section-title">
                    <h2 id={`heading-${meta.id}`}>{meta.title}</h2>
                    <span className="dh-section-count">{visibleItems.length}</span>
                    <InfoTip label={`About ${meta.title}`}>{meta.tip}</InfoTip>
                  </div>

                  <div className="dh-section-controls">
                    {meta.id === 'hw_mainline_chases' ? (
                      <div className="dh-segmented" role="group" aria-label="Mainline chase tier">
                        {MAINLINE_FILTERS.map((choice) => {
                          const active = mainlineFilter === choice.id;
                          return (
                            <button
                              key={choice.id}
                              type="button"
                              className={`dh-seg-btn${active ? ' is-active' : ''}`}
                              aria-pressed={active}
                              onClick={() => setMainlineFilter(choice.id)}
                            >
                              {choice.label}
                            </button>
                          );
                        })}
                      </div>
                    ) : null}

                    {meta.id === 'mbx_chases' ? (
                      <div className="dh-segmented" role="group" aria-label="Matchbox format">
                        {MATCHBOX_FILTERS.map((choice) => {
                          const active = matchboxFilter === choice.id;
                          return (
                            <button
                              key={choice.id}
                              type="button"
                              className={`dh-seg-btn${active ? ' is-active' : ''}`}
                              aria-pressed={active}
                              onClick={() => setMatchboxFilter(choice.id)}
                            >
                              {choice.label}
                            </button>
                          );
                        })}
                      </div>
                    ) : null}

                    {meta.id === 'hw_hot_singles' ? (
                      <>
                        <div className="dh-segmented" role="group" aria-label="Hot singles brand">
                          {HOT_SINGLES_FILTERS.map((choice) => {
                            const active = hotSinglesBrandFilter === choice.id;
                            return (
                              <button
                                key={choice.id}
                                type="button"
                                className={`dh-seg-btn${active ? ' is-active' : ''}`}
                                aria-pressed={active}
                                onClick={() => setHotSinglesBrandFilter(choice.id)}
                              >
                                {choice.label}
                              </button>
                            );
                          })}
                        </div>
                        {hiddenItems.length > 0 ? (
                          <button
                            type="button"
                            className={`dh-hidden-toggle${showHiddenSingles ? ' is-active' : ''}`}
                            aria-pressed={showHiddenSingles}
                            onClick={() => setShowHiddenSingles((prev) => !prev)}
                          >
                            {showHiddenSingles ? (
                              <EyeOff size={14} aria-hidden="true" />
                            ) : (
                              <Eye size={14} aria-hidden="true" />
                            )}
                            <span>
                              {showHiddenSingles
                                ? `Hide hidden (${hiddenItems.length})`
                                : `Hidden (${hiddenItems.length})`}
                            </span>
                          </button>
                        ) : null}
                      </>
                    ) : null}
                  </div>
                </div>

                {isHideableSection && hideSaveError ? (
                  <p className="dh-inline-error" role="alert">
                    {hideSaveError}
                  </p>
                ) : null}

                {displayItems.length > 0 ? (
                  <div className="dh-grid">
                    {displayItems.map((item) => {
                      if (
                        isHideableSection &&
                        !showHiddenSingles &&
                        hiddenSet.has(item.id) &&
                        justHiddenSet.has(item.id)
                      ) {
                        return (
                          <div key={item.id} className="dh-undo-card" role="status">
                            <span className="dh-undo-label">Hidden</span>
                            <strong className="dh-undo-name">{item.castingName}</strong>
                            <button
                              type="button"
                              className="dh-undo-btn"
                              onClick={() => handleToggleHide(item, false)}
                            >
                              <Undo2 size={14} aria-hidden="true" />
                              <span>Undo</span>
                            </button>
                          </div>
                        );
                      }
                      return renderCard(item);
                    })}
                  </div>
                ) : isHideableSection && !showHiddenSingles && hiddenItems.length > 0 ? (
                  <div className="dh-hidden-empty">
                    <span>All {hiddenItems.length} picks in this view are hidden.</span>
                    <button
                      type="button"
                      className="dh-undo-btn"
                      onClick={() => setShowHiddenSingles(true)}
                    >
                      <Eye size={14} aria-hidden="true" />
                      <span>Show hidden</span>
                    </button>
                  </div>
                ) : null}

                {isHideableSection && showHiddenSingles && hiddenItems.length > 0 ? (
                  <div className="dh-hidden-tray">
                    <h3 className="dh-hidden-tray-title">Hidden picks ({hiddenItems.length})</h3>
                    <div className="dh-grid">
                      {hiddenItems.map((item) => renderCard(item, { isHiddenPreview: true }))}
                    </div>
                  </div>
                ) : null}
              </section>
            );
          })}
        </div>
      )}
        </div>
      </div>

      {showFloatDock ? (
        <div className="dh-float-dock" role="group" aria-label="Quick navigation">
          <button
            type="button"
            className="dh-float-btn is-primary"
            onClick={() => setSheetOpen(true)}
          >
            <SlidersHorizontal size={15} aria-hidden="true" />
            <span>{sectionFilter ? SECTION_META[sectionFilter].shortLabel : 'Jump / Filter'}</span>
          </button>
          <button
            type="button"
            className="dh-float-btn is-top"
            aria-label="Back to top"
            onClick={scrollToBoardTop}
          >
            <ArrowUp size={16} aria-hidden="true" />
          </button>
        </div>
      ) : null}

      <dialog
        ref={sheetDialogRef}
        className="dh-sheet"
        aria-labelledby="dh-sheet-title"
        onCancel={(event) => {
          event.preventDefault();
          setSheetOpen(false);
        }}
        onClick={(event) => {
          if (event.target === sheetDialogRef.current) {
            setSheetOpen(false);
          }
        }}
      >
        <div className="dh-sheet-inner">
          <div className="dh-sheet-head">
            <h2 id="dh-sheet-title">Filter &amp; jump</h2>
            <button
              type="button"
              className="icon-button dh-dialog-close"
              aria-label="Close filter sheet"
              onClick={() => setSheetOpen(false)}
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>

          <div className="dh-sheet-tabs" role="tablist" aria-label="Release window">
            {TAB_DEFS.map((def) => {
              const active = tab === def.id;
              return (
                <button
                  key={def.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`dh-tab${active ? ' is-active' : ''}`}
                  onClick={() => {
                    setTab(def.id);
                    setSectionFilter(null);
                  }}
                >
                  <span>{def.label}</span>
                  <span className="dh-tab-count">{tabCounts[def.id]}</span>
                </button>
              );
            })}
          </div>

          <label className="dh-search-box">
            <Search size={16} aria-hidden="true" />
            <span className="sr-only">Filter castings, cases or toy codes</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.currentTarget.value)}
              placeholder="Filter car, case, number or code…"
              autoComplete="off"
            />
            {query ? (
              <button
                type="button"
                className="dh-search-clear"
                aria-label="Clear filter"
                onClick={() => setQuery('')}
              >
                <X size={14} aria-hidden="true" />
              </button>
            ) : null}
          </label>

          {availableSectionIds.length > 0 ? (
            <div className="dh-sheet-sections" aria-label="Jump to line">
              <button
                type="button"
                className={`dh-sheet-sec-btn${sectionFilter === null ? ' is-active' : ''}`}
                aria-pressed={sectionFilter === null}
                onClick={() => selectSectionFromSheet(null)}
              >
                <span>All lines</span>
                <span className="dh-chip-count">{totalInTabForQuery}</span>
              </button>
              {availableSectionIds.map((id) => {
                const active = sectionFilter === id;
                return (
                  <button
                    key={id}
                    type="button"
                    className={`dh-sheet-sec-btn${active ? ' is-active' : ''}`}
                    aria-pressed={active}
                    onClick={() => selectSectionFromSheet(active ? null : id)}
                  >
                    <span>{SECTION_META[id].shortLabel}</span>
                    <span className="dh-chip-count">{sectionCounts.get(id) ?? 0}</span>
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      </dialog>

      <dialog
        ref={dialogRef}
        className="dh-dialog"
        aria-labelledby="dh-dialog-title"
        onCancel={(event) => {
          if (lightboxOpen) {
            event.preventDefault();
            return;
          }
          event.preventDefault();
          closeDetail();
        }}
        onClick={(event) => {
          if (event.target === dialogRef.current) {
            closeDetail();
          }
        }}
      >
        {selected ? (
          <div className="dh-dialog-inner">
            <div className="dh-dialog-head">
              <div className="dh-dialog-badges">
                <span className="dh-case-pill">
                  {selected.year} {selected.caseOrMix}
                </span>
                <span className={tierBadgeClass(selected.tier)}>{selected.tier}</span>
                <span className={statusClass(selected.auStatus)}>
                  {AU_STATUS_LABEL[selected.auStatus]}
                </span>
              </div>
              <button
                type="button"
                className="icon-button dh-dialog-close"
                aria-label="Close details"
                onClick={closeDetail}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <div
              className={`dh-dialog-photo${selected.image ? ' is-interactive' : ''}`}
              onClick={() => {
                if (selected.image) setLightboxOpen(true);
              }}
              role={selected.image ? 'button' : undefined}
              tabIndex={selected.image ? 0 : undefined}
              aria-label={selected.image ? `Open full-screen photo of ${selected.castingName}` : undefined}
              onKeyDown={(event) => {
                if (selected.image && (event.key === 'Enter' || event.key === ' ')) {
                  event.preventDefault();
                  setLightboxOpen(true);
                }
              }}
            >
              <DiecastThumb item={selected} size="modal" />
            </div>

            <div className="dh-dialog-photo-actions">
              {selected.image ? (
                <button
                  type="button"
                  className="dh-zoom-btn"
                  onClick={() => setLightboxOpen(true)}
                >
                  <Maximize2 size={15} aria-hidden="true" />
                  <span>View full image</span>
                </button>
              ) : null}
              {!selected.cnPriceRef ? (
                <a
                  href={buildXianyuSearchUrl(
                    buildFallbackCnQuery(selected.brand, selected.castingName)
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="dh-zoom-btn"
                >
                  <ExternalLink size={14} aria-hidden="true" />
                  <span>Check Xianyu</span>
                </a>
              ) : null}
              {selectedIsHideable ? (
                <button
                  type="button"
                  className="dh-zoom-btn"
                  onClick={() => handleToggleHide(selected, !selectedIsHidden)}
                >
                  {selectedIsHidden ? (
                    <Undo2 size={15} aria-hidden="true" />
                  ) : (
                    <EyeOff size={15} aria-hidden="true" />
                  )}
                  <span>{selectedIsHidden ? 'Restore pick' : 'Hide pick'}</span>
                </button>
              ) : null}
            </div>

            <h2 id="dh-dialog-title" className="dh-dialog-title">
              {selected.castingName}
            </h2>

            <dl className="dh-dialog-facts">
              <div>
                <dt>Brand / line</dt>
                <dd>
                  {selected.brand} · {selected.line}
                </dd>
              </div>
              {selected.cnPriceRef ? (
                <div>
                  <dt>CN market</dt>
                  <dd className="dh-cn-modal">
                    <div className="dh-cn-modal-line">
                      <strong>~{formatCnPrice(selected.cnPriceRef.priceCny)}</strong>
                      {selected.cnPriceRef.lowCny != null &&
                      selected.cnPriceRef.highCny != null &&
                      selected.cnPriceRef.lowCny !== selected.cnPriceRef.highCny ? (
                        <span className="dh-cn-range">
                          ({formatCnPrice(selected.cnPriceRef.lowCny)}–
                          {formatCnPrice(selected.cnPriceRef.highCny)})
                        </span>
                      ) : null}
                      {selected.cnPriceRef.confidence === 'low' ? (
                        <span className="dh-cn-low">Low confidence</span>
                      ) : null}
                    </div>
                    <div className="dh-cn-meta">
                      <span>
                        Xianyu
                        {selected.cnPriceRef.sampleCount
                          ? ` · ${selected.cnPriceRef.sampleCount} carded`
                          : ''}
                        {` · ${selected.cnPriceRef.checkedAt}`}
                      </span>
                      <a
                        href={
                          selected.cnPriceRef.sourceUrl ??
                          buildXianyuSearchUrl(
                            selected.cnPriceRef.query ??
                              buildFallbackCnQuery(selected.brand, selected.castingName)
                          )
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        className="dh-cn-link"
                      >
                        Check Xianyu <ExternalLink size={12} aria-hidden="true" />
                      </a>
                    </div>
                  </dd>
                </div>
              ) : null}
              {selected.seriesName || selected.seriesNumber ? (
                <div>
                  <dt>Series</dt>
                  <dd>
                    {selected.seriesName ?? selected.line}
                    {selected.seriesNumber ? ` (${selected.seriesNumber})` : ''}
                  </dd>
                </div>
              ) : null}
              {selected.toyCode ? (
                <div>
                  <dt>Toy code</dt>
                  <dd className="dh-mono">{selected.toyCode}</dd>
                </div>
              ) : null}
              {selected.spotTip ? (
                <div>
                  <dt>Note</dt>
                  <dd>{selected.spotTip}</dd>
                </div>
              ) : null}
              {selected.whyWorth ? (
                <div>
                  <dt>Why watch</dt>
                  <dd>{selected.whyWorth}</dd>
                </div>
              ) : null}
              {selected.sources.length > 0 ? (
                <div>
                  <dt>Sources</dt>
                  <dd>{selected.sources.join(' · ')}</dd>
                </div>
              ) : null}
            </dl>
          </div>
        ) : null}
      </dialog>

      <ImageLightbox
        open={Boolean(lightboxOpen && selected?.image)}
        src={selected?.image ?? ''}
        alt={selected ? `${selected.castingName} full photo` : ''}
        title={selected?.castingName ?? ''}
        subtitle={
          selected
            ? `${selected.year} ${selected.caseOrMix}${selected.toyCode ? ` · ${selected.toyCode}` : ''}`
            : undefined
        }
        onClose={() => setLightboxOpen(false)}
      />

      {hoverPreview && hoverPreview.item.image && !selected ? (
        <div
          className="dh-hover-preview"
          role="presentation"
          aria-hidden="true"
          style={{
            left: `${hoverPreview.box.left}px`,
            top: `${hoverPreview.box.top}px`,
            width: `${hoverPreview.box.width}px`
          }}
        >
          <div
            className="dh-hover-preview-img-wrap"
            style={{ maxHeight: `${Math.max(200, hoverPreview.box.maxHeight - 68)}px` }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- local pre-sized WebP */}
            <img
              src={hoverPreview.item.image}
              alt=""
              className="dh-hover-preview-img"
            />
          </div>
          <div className="dh-hover-preview-meta">
            <strong>{hoverPreview.item.castingName}</strong>
            <span>
              {hoverPreview.item.year} {hoverPreview.item.caseOrMix}
              {cardMetaLabel(hoverPreview.item) ? ` · ${cardMetaLabel(hoverPreview.item)}` : ''}
              {hoverPreview.item.cnPriceRef &&
              (hoverPreview.item.cnPriceRef.confidence === 'high' ||
                hoverPreview.item.cnPriceRef.confidence === 'medium')
                ? ` · CN ~${formatCnPrice(hoverPreview.item.cnPriceRef.priceCny)}`
                : ''}
            </span>
          </div>
        </div>
      ) : null}
    </main>
  );
}
