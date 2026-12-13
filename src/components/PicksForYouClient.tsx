'use client';

import { Check, EyeOff, Package, Plus, RefreshCw, Undo2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import InfoTip from '@/components/InfoTip';
import PickTrackDialog, { type CataloguePickView } from '@/components/PickTrackDialog';
import RetailerLogo from '@/components/RetailerLogo';
import { browserCanLoadImage } from '@/lib/productImage';
import type { CategoryView, ProductView } from '@/lib/types';

import styles from './PicksForYou.module.css';

type PicksResponse = {
  picks?: CataloguePickView[];
  source?: 'ai' | 'rules';
};

const PAGE_SIZE = 12;

function canShowThumb(src: string | null | undefined): src is string {
  if (!src) return false;
  if (src.startsWith('/')) return true;
  return browserCanLoadImage(src);
}

function PickThumb({ image, firstShop }: { image: string | null; firstShop?: string }) {
  const [broken, setBroken] = useState(false);

  if (!broken && canShowThumb(image)) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- local or retailer product thumbnail
      <img
        src={image}
        alt=""
        width={44}
        height={44}
        className={styles.thumb}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
      />
    );
  }

  return (
    <span className={styles.thumbFallback} aria-hidden="true">
      {firstShop ? <RetailerLogo retailer={firstShop} /> : <Package size={18} strokeWidth={1.7} />}
    </span>
  );
}

export default function PicksForYou({
  readOnly = false,
  categories = [],
  products = []
}: {
  readOnly?: boolean;
  categories?: CategoryView[];
  products?: ProductView[];
}) {
  const router = useRouter();
  const [picks, setPicks] = useState<CataloguePickView[]>([]);
  const [addedIds, setAddedIds] = useState<Set<string>>(() => new Set());
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(() => new Set());
  const [undoBusyIds, setUndoBusyIds] = useState<Set<string>>(() => new Set());
  const [activePick, setActivePick] = useState<CataloguePickView | null>(null);
  const [batchOffset, setBatchOffset] = useState(0);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const lastTriggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    fetch('/api/catalogue/picks', { signal: controller.signal })
      .then((res) => (res.ok ? (res.json() as Promise<PicksResponse>) : null))
      .then((data) => {
        if (!controller.signal.aborted && Array.isArray(data?.picks)) {
          setPicks(data.picks);
        }
      })
      .catch(() => {
        // Hide quietly if picks cannot be loaded.
      });

    return () => controller.abort();
  }, []);

  // Dismissed picks stay in their slot as an inline Undo strip until the next load.
  const availablePicks = picks;

  const visiblePicks = useMemo(() => {
    const total = availablePicks.length;
    if (total === 0) return [];
    const safeOffset = ((batchOffset % total) + total) % total;
    const rotated = [
      ...availablePicks.slice(safeOffset),
      ...availablePicks.slice(0, safeOffset)
    ];
    return rotated.slice(0, Math.min(visibleCount, total));
  }, [availablePicks, batchOffset, visibleCount]);

  const handleCloseDialog = useCallback(() => {
    setActivePick(null);
    window.requestAnimationFrame(() => {
      if (lastTriggerRef.current && lastTriggerRef.current.isConnected) {
        lastTriggerRef.current.focus();
      }
    });
  }, []);

  const handleDialogSaved = useCallback(
    (itemId: string) => {
      setAddedIds((prev) => {
        const next = new Set(prev);
        next.add(itemId);
        return next;
      });
      setActivePick(null);
      router.refresh();
      window.requestAnimationFrame(() => {
        if (lastTriggerRef.current && lastTriggerRef.current.isConnected) {
          lastTriggerRef.current.focus();
        }
      });
    },
    [router]
  );

  async function handleDismiss(pick: CataloguePickView) {
    if (readOnly) return;
    setErrorMessage(null);
    setDismissedIds((prev) => {
      const next = new Set(prev);
      next.add(pick.itemId);
      return next;
    });

    try {
      const response = await fetch('/api/catalogue/picks/dismiss', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ itemId: pick.itemId })
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error || 'Could not hide item.');
      }
    } catch (error) {
      setDismissedIds((prev) => {
        const next = new Set(prev);
        next.delete(pick.itemId);
        return next;
      });
      setErrorMessage(error instanceof Error ? error.message : 'Could not hide item.');
    }
  }

  async function handleUndoDismiss(itemId: string) {
    if (undoBusyIds.has(itemId)) return;
    setUndoBusyIds((prev) => new Set(prev).add(itemId));
    setErrorMessage(null);
    try {
      const response = await fetch(
        `/api/catalogue/picks/dismiss?itemId=${encodeURIComponent(itemId)}`,
        { method: 'DELETE' }
      );
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error || 'Could not restore item.');
      }
      setDismissedIds((prev) => {
        const next = new Set(prev);
        next.delete(itemId);
        return next;
      });
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Could not restore item.');
    } finally {
      setUndoBusyIds((prev) => {
        const next = new Set(prev);
        next.delete(itemId);
        return next;
      });
    }
  }

  function handleShowMore() {
    setVisibleCount((current) => Math.min(current + PAGE_SIZE, availablePicks.length));
  }

  function handleRefreshBatch() {
    if (availablePicks.length <= PAGE_SIZE) return;
    setBatchOffset((current) => (current + PAGE_SIZE) % availablePicks.length);
    setVisibleCount(PAGE_SIZE);
  }

  if (picks.length === 0) {
    return null;
  }

  const canShowMore = visiblePicks.length < availablePicks.length;
  const canRefresh = availablePicks.length > PAGE_SIZE;

  return (
    <section className={styles.section} aria-label="Picked for you">
      <div className={styles.head}>
        <h2 className={styles.title}>
          Picked for you
          <InfoTip label="About picked for you">
            Ideas based on what you already track.
          </InfoTip>
        </h2>
      </div>

      {errorMessage ? (
        <div className={styles.errorBar} role="alert">
          {errorMessage}
        </div>
      ) : null}

      {visiblePicks.length > 0 ? (
        <div className={styles.grid} role="region" tabIndex={0} aria-label="Picked for you">
          {visiblePicks.map((pick) => {
            const isAdded = addedIds.has(pick.itemId);

            if (dismissedIds.has(pick.itemId)) {
              return (
                <article
                  key={pick.itemId}
                  className={`${styles.card} ${styles.undoCard}`}
                  role="status"
                  aria-live="polite"
                >
                  <span className={styles.undoText} title={pick.name}>
                    Hidden
                  </span>
                  <button
                    type="button"
                    className={styles.undoButton}
                    aria-label={`Unhide ${pick.name}`}
                    disabled={undoBusyIds.has(pick.itemId)}
                    onClick={() => handleUndoDismiss(pick.itemId)}
                  >
                    <Undo2 size={14} aria-hidden="true" />
                    <span>Undo</span>
                  </button>
                </article>
              );
            }

            return (
              <article key={pick.itemId} className={styles.card}>
                <div className={styles.cardTop}>
                  <PickThumb image={pick.image} firstShop={pick.shops[0]} />
                  {isAdded ? (
                    <span className={styles.addedBadge} role="status">
                      <Check size={13} strokeWidth={2.4} aria-hidden="true" />
                      Added
                    </span>
                  ) : (
                    <button
                      type="button"
                      className={styles.addButton}
                      aria-label={`Track ${pick.name}`}
                      disabled={readOnly}
                      title={readOnly ? 'Saving is off on the sample list' : undefined}
                      onClick={(event) => {
                        if (readOnly) return;
                        lastTriggerRef.current = event.currentTarget;
                        setErrorMessage(null);
                        setActivePick(pick);
                      }}
                    >
                      <Plus size={16} strokeWidth={2.2} aria-hidden="true" />
                    </button>
                  )}
                </div>

                <h3 className={styles.name}>{pick.name}</h3>
                <p className={styles.reason} title={pick.reason}>
                  {pick.reason}
                </p>

                <div className={styles.cardFoot}>
                  {pick.shops.length > 0 ? (
                    <div className={styles.shops} aria-label={`At ${pick.shops.join(', ')}`}>
                      {pick.shops.map((shop) => (
                        <span key={shop} className={styles.shopLogo} title={shop}>
                          <RetailerLogo retailer={shop} />
                        </span>
                      ))}
                    </div>
                  ) : null}

                  {!readOnly && !isAdded ? (
                    <button
                      type="button"
                      className={styles.dismissButton}
                      aria-label={`Not interested in ${pick.name}`}
                      title="Not interested"
                      onClick={() => handleDismiss(pick)}
                    >
                      <EyeOff size={15} aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      ) : null}

      {canShowMore || canRefresh ? (
        <div className={styles.footerActions}>
          {canShowMore ? (
            <button
              type="button"
              className={styles.footerBtn}
              onClick={handleShowMore}
            >
              Show more ({availablePicks.length - visiblePicks.length} left)
            </button>
          ) : null}
          {canRefresh ? (
            <button
              type="button"
              className={styles.footerBtn}
              onClick={handleRefreshBatch}
            >
              <RefreshCw size={14} aria-hidden="true" />
              <span>Refresh</span>
            </button>
          ) : null}
        </div>
      ) : null}

      {activePick ? (
        <PickTrackDialog
          key={activePick.itemId}
          pick={activePick}
          categories={categories}
          products={products}
          readOnly={readOnly}
          onClose={handleCloseDialog}
          onSaved={handleDialogSaved}
        />
      ) : null}
    </section>
  );
}
