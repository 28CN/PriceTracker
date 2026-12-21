'use client';

import {
  CarFront,
  ChevronDown,
  ExternalLink,
  Search,
  X,
  ZoomIn,
  ZoomOut
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';

import {
  AU_STATUS_LABEL,
  countItemsByTab,
  filterDiecastItems,
  getQuickScanNumbers,
  groupBySection,
  SECTION_META,
  SECTION_ORDER,
  type BoardTab,
  type DiecastBoardData,
  type DiecastItem,
  type DiecastSectionId,
  type MainlineSubFilter,
  type MatchboxFormatFilter
} from '@/lib/diecastBoard';

import InfoTip from './InfoTip';

const TAB_DEFS: ReadonlyArray<{ id: BoardTab; label: string }> = [
  { id: 'current', label: '2026–27' },
  { id: 'leftovers_2025', label: '2025 leftovers' },
  { id: 'archive', label: 'Archive' }
];

const MAINLINE_FILTERS: ReadonlyArray<{ id: MainlineSubFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'STH', label: 'STH' },
  { id: 'TH', label: 'TH' },
  { id: 'Hot Single', label: 'Hot Singles' }
];

const MATCHBOX_FILTERS: ReadonlyArray<{ id: MatchboxFormatFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'Basics', label: 'Basics' },
  { id: 'Power Grabs', label: 'Power Grabs' },
  { id: 'Moving Parts', label: 'Moving Parts' },
  { id: 'Collectors', label: 'Collectors' }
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

function scanPillClass(tier: DiecastItem['tier']): string {
  if (tier === 'STH') return 'dh-scan-num is-super';
  if (tier === 'TH') return 'dh-scan-num is-th';
  return 'dh-scan-num is-single';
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
  size = 'card',
  zoomed = false
}: {
  item: DiecastItem;
  size?: 'card' | 'modal';
  zoomed?: boolean;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [item.image]);

  if (!item.image || failed) {
    return (
      <div className={`dh-photo-fallback${size === 'modal' ? ' is-modal' : ''}`} aria-hidden="true">
        <CarFront size={size === 'modal' ? 44 : 28} strokeWidth={1.6} />
        <span>{item.toyCode || item.caseOrMix}</span>
      </div>
    );
  }

  return (
    /* eslint-disable-next-line @next/next/no-img-element -- local pre-sized WebP */
    <img
      src={item.image}
      alt={item.imageKind === 'carded' ? `${item.castingName} carded package` : item.castingName}
      className={`dh-photo-img${size === 'modal' ? ' is-modal' : ''}${zoomed ? ' is-zoomed' : ''}`}
      loading={size === 'modal' ? 'eager' : 'lazy'}
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}

export default function DiecastBoard({
  data,
  isPinnedInNav
}: {
  data: DiecastBoardData;
  isPinnedInNav: boolean;
}) {
  const [tab, setTab] = useState<BoardTab>('current');
  const [query, setQuery] = useState('');
  const [sectionFilter, setSectionFilter] = useState<DiecastSectionId | null>(null);
  const [mainlineFilter, setMainlineFilter] = useState<MainlineSubFilter>('all');
  const [matchboxFilter, setMatchboxFilter] = useState<MatchboxFormatFilter>('all');
  const [selected, setSelected] = useState<DiecastItem | null>(null);
  const [zoomed, setZoomed] = useState(false);

  const dialogRef = useRef<HTMLDialogElement>(null);
  const lastTriggerRef = useRef<HTMLButtonElement | null>(null);

  const tabCounts = useMemo(() => countItemsByTab(data.items), [data.items]);

  const filteredItems = useMemo(
    () =>
      filterDiecastItems(data.items, {
        tab,
        query,
        section: sectionFilter,
        mainlineFilter,
        matchboxFilter
      }),
    [data.items, tab, query, sectionFilter, mainlineFilter, matchboxFilter]
  );

  const groups = useMemo(() => groupBySection(filteredItems), [filteredItems]);

  const availableSectionIds = useMemo(() => {
    const allInTab = filterDiecastItems(data.items, { tab, query });
    const ids = new Set(allInTab.map((item) => item.section));
    return SECTION_ORDER.filter((id) => ids.has(id));
  }, [data.items, tab, query]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (selected) {
      setZoomed(false);
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [selected]);

  function openDetail(item: DiecastItem, trigger: HTMLButtonElement) {
    lastTriggerRef.current = trigger;
    setSelected(item);
  }

  function closeDetail() {
    setSelected(null);
    setZoomed(false);
    lastTriggerRef.current?.focus();
  }

  function resetFilters() {
    setQuery('');
    setSectionFilter(null);
    setMainlineFilter('all');
    setMatchboxFilter('all');
  }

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
              {data.auFocusNote} Tap any card or collector number to inspect the photo and code.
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

      <div className="dh-controls">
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
              All lines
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
                  {SECTION_META[id].shortLabel}
                </button>
              );
            })}
          </div>
        ) : null}
      </div>

      {data.cardCornerGuides.length > 0 && (tab === 'current' || tab === 'leftovers_2025') ? (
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
          {groups.map(({ meta, items }) => {
            const scanGroups =
              meta.id === 'hw_mainline_chases' ? getQuickScanNumbers(items) : [];

            return (
              <section key={meta.id} id={meta.id} className="dh-section" aria-labelledby={`heading-${meta.id}`}>
                <div className="dh-section-head">
                  <div className="dh-section-title">
                    <h2 id={`heading-${meta.id}`}>{meta.title}</h2>
                    <span className="dh-section-count">{items.length}</span>
                    <InfoTip label={`About ${meta.title}`}>{meta.tip}</InfoTip>
                  </div>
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
                </div>

                {scanGroups.length > 0 ? (
                  <div className="dh-scan-strip" aria-label="Quick scan collector numbers">
                    {scanGroups.map((group) => (
                      <div key={group.year} className="dh-scan-row">
                        <span className="dh-scan-year">{group.year}</span>
                        <div className="dh-scan-nums">
                          {group.entries.map(({ num, item }) => (
                            <button
                              key={`${group.year}-${item.id}`}
                              type="button"
                              className={scanPillClass(item.tier)}
                              onClick={(event) => openDetail(item, event.currentTarget)}
                              title={`#${num}/250 ${item.castingName} (${item.tier})`}
                              aria-label={`#${num} of 250, ${item.castingName}, ${item.tier}`}
                            >
                              {num}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : null}

                <div className="dh-grid">
                  {items.map((item) => {
                    const isOtherBrand = item.section === 'other_brand_hype';
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={`dh-card${item.auStatus === 'coming' ? ' is-coming' : ''}`}
                        onClick={(event) => openDetail(item, event.currentTarget)}
                        aria-label={`${item.castingName}, ${item.year} ${item.caseOrMix}, ${item.tier}${item.toyCode ? `, code ${item.toyCode}` : ''}`}
                      >
                        <div className="dh-card-top">
                          {isOtherBrand ? (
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

                        <div className="dh-photo-box">
                          <DiecastThumb item={item} size="card" />
                        </div>

                        <div className="dh-card-body">
                          <strong className="dh-casting">{item.castingName}</strong>
                          <div className="dh-meta-row">
                            <span className="dh-code">{cardMetaLabel(item)}</span>
                            <span className={statusClass(item.auStatus)}>
                              {AU_STATUS_LABEL[item.auStatus]}
                            </span>
                          </div>
                          {item.whyWorth ? <span className="dh-why">{item.whyWorth}</span> : null}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      <dialog
        ref={dialogRef}
        className="dh-dialog"
        aria-labelledby="dh-dialog-title"
        onCancel={(event) => {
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
              className={`dh-dialog-photo${zoomed ? ' is-zoomed' : ''}${selected.image ? ' is-interactive' : ''}`}
              onClick={() => {
                if (selected.image) setZoomed((prev) => !prev);
              }}
              role={selected.image ? 'button' : undefined}
              tabIndex={selected.image ? 0 : undefined}
              aria-label={selected.image ? (zoomed ? 'Reset photo zoom' : 'Zoom in on photo') : undefined}
              onKeyDown={(event) => {
                if (selected.image && (event.key === 'Enter' || event.key === ' ')) {
                  event.preventDefault();
                  setZoomed((prev) => !prev);
                }
              }}
            >
              <DiecastThumb item={selected} size="modal" zoomed={zoomed} />
            </div>

            {selected.image ? (
              <div className="dh-dialog-photo-actions">
                <button
                  type="button"
                  className="dh-zoom-btn"
                  onClick={() => setZoomed((prev) => !prev)}
                >
                  {zoomed ? <ZoomOut size={15} aria-hidden="true" /> : <ZoomIn size={15} aria-hidden="true" />}
                  <span>{zoomed ? 'Reset zoom' : 'Zoom in'}</span>
                </button>
                <a
                  href={selected.image}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="dh-zoom-btn"
                >
                  <ExternalLink size={15} aria-hidden="true" />
                  <span>Open full image</span>
                </a>
              </div>
            ) : null}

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
    </main>
  );
}
