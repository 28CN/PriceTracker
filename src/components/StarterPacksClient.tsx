'use client';

import {
  Baby,
  Blocks,
  Car,
  CarFront,
  Coffee,
  Cookie,
  Hammer,
  HeartPulse,
  LoaderCircle,
  Milk,
  Package,
  PawPrint,
  ScrollText,
  SprayCan,
  Sprout,
  Wheat,
  Wrench,
  X,
  type LucideIcon
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import InfoTip from '@/components/InfoTip';
import RetailerLogo from '@/components/RetailerLogo';
import {
  activeCatalogueLinks,
  getPackDisplayItems,
  getPacks,
  isItemTracked,
  normaliseTrackedUrls,
  urlKey,
  type CatalogueItem,
  type CataloguePack
} from '@/lib/catalogue';
import { isLinkPaused, isShopPaused, pausedShopTip } from '@/lib/pausedShops';
import { browserCanLoadImage } from '@/lib/productImage';

import styles from './StarterPacks.module.css';

const PACK_ICONS: Record<string, LucideIcon> = {
  SprayCan,
  ScrollText,
  Milk,
  Coffee,
  Cookie,
  Wheat,
  Sprout,
  Wrench,
  Hammer,
  Car,
  CarFront,
  Blocks,
  HeartPulse,
  Baby,
  PawPrint
};

function PackIcon({ name, size = 16 }: { name: string; size?: number }) {
  const Icon = PACK_ICONS[name] ?? Package;
  return <Icon size={size} strokeWidth={1.9} aria-hidden="true" />;
}

function canShowThumb(src: string | null | undefined): src is string {
  if (!src) return false;
  if (src.startsWith('/')) return true;
  return browserCanLoadImage(src);
}

function SafeThumb({
  src,
  className,
  size
}: {
  src: string;
  className: string;
  size: number;
}) {
  const [broken, setBroken] = useState(false);
  if (broken || !canShowThumb(src)) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- external retailer product thumbnails
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      className={className}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setBroken(true)}
    />
  );
}

function SheetItemThumb({ item }: { item: CatalogueItem }) {
  const [broken, setBroken] = useState(false);
  const canLoad = !broken && canShowThumb(item.image);
  const firstLink = item.links[0];

  if (canLoad && item.image) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- external retailer product thumbnails
      <img
        src={item.image}
        alt=""
        width={38}
        height={38}
        className={styles.itemThumb}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
      />
    );
  }

  return (
    <span className={styles.itemThumbFallback} aria-hidden="true">
      {firstLink ? (
        <RetailerLogo retailer={firstLink.retailer} url={firstLink.url} />
      ) : (
        <Package size={18} strokeWidth={1.7} />
      )}
    </span>
  );
}

type UndoState = {
  count: number;
  productIds: string[];
  addedUrls: string[];
  itemUrlsByProduct: Record<string, string[]>;
};

const UNDO_MS = 10_000;

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export default function StarterPacks({
  trackedUrls,
  readOnly = false,
  compact = false
}: {
  trackedUrls: string[];
  readOnly?: boolean;
  compact?: boolean;
}) {
  const router = useRouter();
  const titleId = useId();
  const packs = useMemo(() => getPacks(), []);

  const [extraTracked, setExtraTracked] = useState<string[]>([]);
  const [removedTracked, setRemovedTracked] = useState<string[]>([]);

  const trackedSet = useMemo(() => {
    const base = normaliseTrackedUrls(trackedUrls);
    for (const u of extraTracked) base.add(urlKey(u));
    for (const u of removedTracked) base.delete(urlKey(u));
    return base;
  }, [trackedUrls, extraTracked, removedTracked]);

  const [activePackId, setActivePackId] = useState<string | null>(null);
  const [enabledShops, setEnabledShops] = useState<Set<string>>(new Set());
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());
  const [submitting, setSubmitting] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);

  const [undoState, setUndoState] = useState<UndoState | null>(null);
  const [undoing, setUndoing] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  const activePack: CataloguePack | null = useMemo(
    () => (activePackId ? packs.find((p) => p.id === activePackId) ?? null : null),
    [activePackId, packs]
  );

  const activeDisplay = useMemo(
    () =>
      activePack
        ? getPackDisplayItems(activePack.id)
        : { items: [], retailers: [], allPaused: false, activeCount: 0 },
    [activePack]
  );

  const activeItems = activeDisplay.items;
  const activeRetailers = activeDisplay.retailers;
  const activePackAllPaused = activeDisplay.allPaused;

  const closeSheet = useCallback(() => {
    setActivePackId(null);
    setSheetError(null);
    window.requestAnimationFrame(() => {
      if (triggerRef.current && triggerRef.current.isConnected) {
        triggerRef.current.focus();
      }
    });
  }, []);

  function openPack(pack: CataloguePack, trigger: HTMLButtonElement) {
    triggerRef.current = trigger;
    const { items, retailers, allPaused } = getPackDisplayItems(pack.id);
    const activeRetailerSet = new Set(retailers.filter((retailer) => !isShopPaused(retailer)));
    setEnabledShops(activeRetailerSet);
    setCheckedIds(
      allPaused
        ? new Set()
        : new Set(
            items
              .filter(
                (item) =>
                  !isItemTracked(item, trackedSet) &&
                  activeCatalogueLinks(item).some((link) => activeRetailerSet.has(link.retailer))
              )
              .map((item) => item.id)
          )
    );
    setSheetError(null);
    setActivePackId(pack.id);
  }

  // Focus trap, Esc handling, and background scroll lock while sheet is open.
  useEffect(() => {
    if (!activePack) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.requestAnimationFrame(() => {
      const sheet = sheetRef.current;
      if (!sheet) return;
      const first = sheet.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
      first?.focus();
    });

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeSheet();
        return;
      }
      if (event.key !== 'Tab') return;
      const sheet = sheetRef.current;
      if (!sheet) return;
      const nodes = [...sheet.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)];
      if (nodes.length === 0) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      const current = document.activeElement as HTMLElement | null;
      if (event.shiftKey) {
        if (current === first || !sheet.contains(current)) {
          event.preventDefault();
          last.focus();
        }
      } else if (current === last || !sheet.contains(current)) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.cancelAnimationFrame(focusTimer);
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [activePack, closeSheet]);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current);
      }
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  function toggleShop(retailer: string) {
    if (isShopPaused(retailer)) return;
    setEnabledShops((current) => {
      const next = new Set(current);
      if (next.has(retailer)) next.delete(retailer);
      else next.add(retailer);
      return next;
    });
  }

  function toggleItem(itemId: string) {
    setCheckedIds((current) => {
      const next = new Set(current);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
  }

  const selectableIds = useMemo(() => {
    if (activePackAllPaused) return [];
    return activeItems
      .filter((item) => {
        if (isItemTracked(item, trackedSet)) return false;
        if (!checkedIds.has(item.id)) return false;
        return activeCatalogueLinks(item).some((link) => enabledShops.has(link.retailer));
      })
      .map((item) => item.id);
  }, [activeItems, activePackAllPaused, checkedIds, enabledShops, trackedSet]);

  async function handleAdd() {
    if (!activePack || readOnly || submitting || selectableIds.length === 0) return;
    setSubmitting(true);
    setSheetError(null);
    setStatusError(null);
    setStatusNotice(null);

    try {
      const response = await fetch('/api/catalogue/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          itemIds: selectableIds,
          retailers: [...enabledShops],
          category: 'pack',
          packId: activePack.id,
          skipPaused: true
        })
      });
      const data = (await response.json().catch(() => ({}))) as {
        added?: Array<{ itemId: string; productId: string }>;
        error?: string;
      };
      if (!response.ok) {
        throw new Error(data.error || 'Could not add products.');
      }

      const added = data.added || [];
      const addedItemSet = new Set(added.map((entry) => entry.itemId));
      const addedUrls = activeItems
        .filter((item) => addedItemSet.has(item.id))
        .flatMap((item) => item.links.map((link) => link.url));

      if (addedUrls.length > 0) {
        setExtraTracked((prev) => [...prev, ...addedUrls]);
        setRemovedTracked((prev) => prev.filter((u) => !addedUrls.includes(u)));
      }

      const itemUrlsByProduct: Record<string, string[]> = {};
      for (const entry of added) {
        const item = activeItems.find((i) => i.id === entry.itemId);
        if (item) {
          itemUrlsByProduct[entry.productId] = item.links.map((link) => link.url);
        }
      }

      closeSheet();

      if (added.length > 0) {
        if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
        setUndoState({
          count: added.length,
          productIds: added.map((entry) => entry.productId),
          addedUrls,
          itemUrlsByProduct
        });
        undoTimerRef.current = window.setTimeout(() => {
          undoTimerRef.current = null;
          setUndoState(null);
        }, UNDO_MS);
        router.refresh();
      }
    } catch (error) {
      setSheetError(error instanceof Error ? error.message : 'Could not add products.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUndo() {
    if (!undoState || undoing) return;
    setUndoing(true);
    setStatusError(null);
    setStatusNotice(null);
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }

    try {
      const response = await fetch('/api/catalogue/undo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productIds: undoState.productIds })
      });
      const data = (await response.json().catch(() => ({}))) as {
        removed?: string[];
        kept?: string[];
        error?: string;
      };

      if (!response.ok) {
        throw new Error(data.error || 'Could not undo.');
      }

      const removed = data.removed || [];
      const kept = data.kept || [];

      const removedUrls: string[] = [];
      for (const pid of removed) {
        const urls = undoState.itemUrlsByProduct[pid] || [];
        removedUrls.push(...urls);
      }

      if (removedUrls.length > 0) {
        setRemovedTracked((prev) => [...prev, ...removedUrls]);
      }

      setUndoState(null);

      if (kept.length > 0) {
        setStatusNotice('Some items already have prices, so they stay');
        if (noticeTimerRef.current !== null) {
          window.clearTimeout(noticeTimerRef.current);
        }
        noticeTimerRef.current = window.setTimeout(() => {
          noticeTimerRef.current = null;
          setStatusNotice(null);
        }, 5000);
      }

      router.refresh();
    } catch (error) {
      setStatusError(error instanceof Error ? error.message : 'Could not undo.');
      setUndoState(null);
    } finally {
      setUndoing(false);
    }
  }

  return (
    <section
      className={compact ? styles.sectionCompact : styles.section}
      aria-label="Starter packs"
    >
      <div className={styles.head}>
        <h2 className={styles.title}>
          Starter packs
          <InfoTip label="About starter packs">
            Ready-made lists of common products. Remove anything you don&rsquo;t need.
          </InfoTip>
        </h2>
      </div>

      {undoState ? (
        <div className={styles.statusBar} role="status">
          <span>Added {undoState.count}</span>
          <div className={styles.statusActions}>
            <button
              type="button"
              className={styles.undoButton}
              onClick={handleUndo}
              disabled={undoing}
            >
              {undoing ? 'Undoing...' : 'Undo'}
            </button>
          </div>
        </div>
      ) : null}

      {statusNotice ? (
        <div className={styles.statusBar} role="status">
          <span>{statusNotice}</span>
        </div>
      ) : null}

      {statusError ? (
        <div className={`${styles.statusBar} ${styles.statusError}`} role="alert">
          <span>{statusError}</span>
        </div>
      ) : null}

      <div className={styles.grid}>
        {packs.map((pack) => {
          const { items, allPaused, activeCount } = getPackDisplayItems(pack.id);
          const previewImages = items
            .map((item) => item.image)
            .filter(canShowThumb)
            .slice(0, 3);

          return (
            <button
              key={pack.id}
              type="button"
              className={`${styles.tile}${allPaused ? ` ${styles.tilePaused}` : ''}`}
              onClick={(event) => openPack(pack, event.currentTarget)}
            >
              <div className={styles.tileTop}>
                <span className={styles.tileIcon}>
                  <PackIcon name={pack.icon} size={17} />
                </span>
                <span className={`${styles.tileCount}${allPaused ? ` ${styles.tileCountPaused}` : ''}`}>
                  {allPaused ? 'Paused' : activeCount}
                </span>
              </div>
              <span className={styles.tileName}>{pack.name}</span>
              {previewImages.length > 0 ? (
                <div className={styles.tileThumbs} aria-hidden="true">
                  {previewImages.map((src) => (
                    <SafeThumb key={src} src={src} className={styles.tileThumb} size={28} />
                  ))}
                </div>
              ) : null}
            </button>
          );
        })}
      </div>

      {activePack && typeof document !== 'undefined'
        ? createPortal(
            <div
              className={styles.backdrop}
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) closeSheet();
              }}
            >
              <div
                ref={sheetRef}
                className={styles.sheet}
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
              >
                <div className={styles.sheetHead}>
                  <div className={styles.sheetTitleWrap}>
                    <span className={styles.tileIcon}>
                      <PackIcon name={activePack.icon} size={17} />
                    </span>
                    <h3 id={titleId} className={styles.sheetTitle}>
                      {activePack.name}
                    </h3>
                  </div>
                  <button
                    type="button"
                    className={styles.closeButton}
                    onClick={closeSheet}
                    aria-label="Close"
                  >
                    <X size={17} aria-hidden="true" />
                  </button>
                </div>

                {activeRetailers.length > 0 ? (
                  <div className={styles.shopBar} role="group" aria-label="Shops">
                    {activeRetailers.map((retailer) => {
                      const paused = isShopPaused(retailer);
                      const active = !paused && enabledShops.has(retailer);
                      return (
                        <button
                          key={retailer}
                          type="button"
                          className={`${styles.shopChip}${active ? ` ${styles.shopChipActive}` : ''}${paused ? ` ${styles.shopChipPaused}` : ''}`}
                          aria-pressed={active}
                          aria-label={paused ? `${retailer} (price checks paused)` : undefined}
                          title={paused ? pausedShopTip(retailer) : undefined}
                          disabled={paused}
                          onClick={() => toggleShop(retailer)}
                        >
                          <RetailerLogo retailer={retailer} />
                          <span>{paused ? `${retailer} · paused` : retailer}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : null}

                {activePackAllPaused ? (
                  <div className={styles.pausedBanner} role="status">
                    <span>Price checks paused</span>
                    <InfoTip label="About paused shops">
                      {pausedShopTip(activeRetailers[0])}
                    </InfoTip>
                  </div>
                ) : null}

                <ul className={styles.itemList}>
                  {activeItems.map((item) => {
                    const already = isItemTracked(item, trackedSet);
                    const hasEnabledShop =
                      !activePackAllPaused &&
                      activeCatalogueLinks(item).some((link) => enabledShops.has(link.retailer));
                    const disabled = already || !hasEnabledShop;
                    const checked = !disabled && checkedIds.has(item.id);

                    return (
                      <li key={item.id} className={styles.itemRow}>
                        <label
                          className={`${styles.itemLabel}${disabled ? ` ${styles.itemDisabled}` : ''}`}
                        >
                          <input
                            type="checkbox"
                            className={styles.checkbox}
                            checked={checked}
                            disabled={disabled}
                            onChange={() => toggleItem(item.id)}
                          />
                          <SheetItemThumb item={item} />
                          <span className={styles.itemInfo}>
                            <span className={styles.itemName}>{item.name}</span>
                            <span className={styles.itemMeta}>
                              <span className={styles.itemShops}>
                                {item.links.map((link) => {
                                  const linkPaused = isLinkPaused(link);
                                  return (
                                    <span
                                      key={link.url}
                                      title={
                                        linkPaused
                                          ? `${link.retailer} (price checks paused)`
                                          : link.retailer
                                      }
                                      style={{
                                        opacity:
                                          !linkPaused && enabledShops.has(link.retailer) ? 1 : 0.35,
                                        display: 'inline-flex'
                                      }}
                                    >
                                      <RetailerLogo retailer={link.retailer} url={link.url} />
                                    </span>
                                  );
                                })}
                              </span>
                              {already ? (
                                <span className={styles.trackedTag}>On your list</span>
                              ) : null}
                            </span>
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>

                <div className={styles.sheetFoot}>
                  {sheetError ? (
                    <p className={styles.sheetError} role="alert">
                      {sheetError}
                    </p>
                  ) : null}
                  <div className={styles.sheetActions}>
                    <button
                      type="button"
                      className={`button primary ${styles.addButton}`}
                      disabled={readOnly || submitting || selectableIds.length === 0}
                      onClick={handleAdd}
                    >
                      {submitting ? (
                        <LoaderCircle className="spin" size={16} aria-hidden="true" />
                      ) : null}
                      {submitting ? 'Adding...' : `Add ${selectableIds.length}`}
                    </button>
                  </div>
                  {readOnly ? (
                    <p className={styles.demoNote}>
                      This is the sample list, so saving is off.{' '}
                      <Link href="/register">Make my own list</Link>
                    </p>
                  ) : null}
                </div>
              </div>
            </div>,
            document.body
          )
        : null}
    </section>
  );
}
