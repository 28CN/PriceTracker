'use client';

import { Check, Pencil, Target, X } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';

import ProductOfferRows from '@/components/ProductOfferRows';
import ProductVisual from '@/components/ProductVisual';
import { resolveCardPrice } from '@/lib/cardState';
import { formatMoney } from '@/lib/format';
import { prefersReducedMotion } from '@/lib/motion';
import { productThumb } from '@/lib/productImage';
import { retailerKey } from '@/lib/retailerMeta';
import type { CategoryView, ProductView } from '@/lib/types';

const EditProductForm = dynamic(() => import('@/components/EditProductForm'), {
  loading: () => (
    <div className="edit-panel" aria-busy="true" role="status">
      <p className="hint">Loading editor…</p>
    </div>
  )
});

const PriceChart = dynamic(() => import('@/components/PriceChart'), {
  loading: () => (
    <div className="price-chart is-loading" role="status" aria-busy="true" aria-label="Loading price history">
      <div className="pc-plot">
        <div className="pc-canvas pc-skel" />
      </div>
    </div>
  )
});

const DEFAULT_HEADER_BOTTOM = 96;
const HEADER_GAP = 8;
const TITLE_CLEARANCE = 4;
const SETTLE_WINDOW_MS = 1200;
const SMOOTH_SETTLE_MS = 500;
const RECHECK_DELAYS_MS = [120, 320, 650, 1050];

const USER_SCROLL_KEYS = new Set([
  'ArrowUp',
  'ArrowDown',
  'PageUp',
  'PageDown',
  'Home',
  'End',
  ' '
]);

function getStickyHeaderBottom(): number {
  const header = document.querySelector<HTMLElement>('header.topbar');
  if (!header) return DEFAULT_HEADER_BOTTOM;
  const style = window.getComputedStyle(header);
  if (style.position !== 'sticky' && style.position !== 'fixed') {
    return 0;
  }
  const bottom = header.getBoundingClientRect().bottom;
  return bottom > 0 ? bottom : DEFAULT_HEADER_BOTTOM;
}

function getDetailScrollTop(
  panel: HTMLElement,
  heading: HTMLElement | null,
  isStickySide: boolean
): number | null {
  const headerBottom = getStickyHeaderBottom();
  const panelRect = panel.getBoundingClientRect();
  const titleRect = heading ? heading.getBoundingClientRect() : panelRect;
  const minTitleTop = headerBottom + TITLE_CLEARANCE;
  const titleHiddenAbove =
    titleRect.top < minTitleTop || (!isStickySide && panelRect.top < headerBottom);
  const titleHiddenBelow =
    titleRect.bottom > window.innerHeight || panelRect.top >= window.innerHeight;

  if (!titleHiddenAbove && !titleHiddenBelow) {
    return null;
  }

  const targetPanelTop = headerBottom + HEADER_GAP;
  return Math.max(0, window.scrollY + (panelRect.top - targetPanelTop));
}

export default function ProductDetailPanel({
  product,
  categories,
  readOnly,
  onClose
}: {
  product: ProductView;
  categories?: CategoryView[];
  readOnly: boolean;
  onClose: () => void;
}) {
  const panelRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [isEditing, setIsEditing] = useState(false);

  useEffect(() => {
    setIsEditing(false);
    const panel = panelRef.current;
    const sticky = panel?.closest<HTMLElement>('.dashboard-aside-sticky') ?? null;
    if (sticky && sticky.scrollTop > 0) {
      sticky.scrollTop = 0;
    }
    headingRef.current?.focus({ preventScroll: true });

    if (!panel) return;

    const isStickySide =
      sticky !== null && window.getComputedStyle(sticky).position === 'sticky';
    let stopped = false;
    let rafId1 = 0;
    let rafId2 = 0;
    let lastTargetTop: number | null = null;
    let smoothUntil = 0;
    const startedAt = performance.now();
    const timerIds: number[] = [];
    let resizeObserver: ResizeObserver | null = null;

    function cleanup() {
      if (stopped) return;
      stopped = true;
      if (rafId1) window.cancelAnimationFrame(rafId1);
      if (rafId2) window.cancelAnimationFrame(rafId2);
      for (const id of timerIds) {
        window.clearTimeout(id);
      }
      timerIds.length = 0;
      resizeObserver?.disconnect();
      resizeObserver = null;
      window.removeEventListener('wheel', cleanup);
      window.removeEventListener('touchstart', cleanup);
      window.removeEventListener('keydown', onUserScrollKey);
    }

    function onUserScrollKey(event: KeyboardEvent) {
      if (USER_SCROLL_KEYS.has(event.key)) {
        cleanup();
      }
    }

    function ensureTitleVisible(isInitial: boolean) {
      if (stopped || !panel) return;
      const now = performance.now();
      if (!isInitial && now - startedAt > SETTLE_WINDOW_MS) {
        cleanup();
        return;
      }

      const targetTop = getDetailScrollTop(panel, headingRef.current, isStickySide);
      if (targetTop === null || Math.abs(targetTop - window.scrollY) < 1) {
        return;
      }

      if (!isInitial && now < smoothUntil && lastTargetTop !== null) {
        // Keep the initial smooth scroll going unless layout / anchoring shifted the target.
        if (Math.abs(targetTop - lastTargetTop) <= 2) {
          return;
        }
      }

      const behavior: ScrollBehavior =
        isInitial && !prefersReducedMotion() ? 'smooth' : 'auto';
      lastTargetTop = targetTop;
      smoothUntil = behavior === 'smooth' ? now + SMOOTH_SETTLE_MS : 0;
      window.scrollTo({ top: targetTop, behavior });
    }

    rafId1 = window.requestAnimationFrame(() => {
      ensureTitleVisible(true);
      rafId2 = window.requestAnimationFrame(() => {
        ensureTitleVisible(false);
      });
    });

    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        ensureTitleVisible(false);
      });
      resizeObserver.observe(panel);
    }

    for (const delay of RECHECK_DELAYS_MS) {
      timerIds.push(window.setTimeout(() => ensureTitleVisible(false), delay));
    }
    timerIds.push(window.setTimeout(cleanup, SETTLE_WINDOW_MS));

    window.addEventListener('wheel', cleanup, { passive: true });
    window.addEventListener('touchstart', cleanup, { passive: true });
    window.addEventListener('keydown', onUserScrollKey);

    return cleanup;
  }, [product.id]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (isEditing) {
          setIsEditing(false);
        } else {
          onClose();
        }
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isEditing, onClose]);

  const activeLinks = product.links.filter((link) => link.isActive);
  const cardPrice = resolveCardPrice({
    links: product.links,
    checkState: product.checkState,
    createdAt: product.createdAt
  });
  const lowestFreshPrice = cardPrice.cheapestFreshLink?.latestPrice ?? null;
  const hitsTarget =
    product.targetPrice !== null &&
    lowestFreshPrice !== null &&
    lowestFreshPrice <= product.targetPrice;
  const leadLink = cardPrice.headlineLink ?? (activeLinks.length === 1 ? activeLinks[0] : null);
  const thumb = productThumb(product, leadLink?.id);
  const shopSlug = leadLink ? retailerKey(leadLink.url || leadLink.retailer) : null;

  return (
    <aside
      ref={panelRef}
      className="detail-panel"
      aria-labelledby="detail-panel-heading"
      data-shop={shopSlug ?? undefined}
    >
      <header className="detail-panel-head">
        <div className="detail-panel-title-wrap">
          <span className="detail-panel-thumb">
            <ProductVisual
              key={thumb?.proxied || product.id}
              source={thumb}
              name={product.name}
              category={product.categoryName}
              shop={leadLink?.retailer}
              shopUrl={leadLink?.url}
            />
          </span>
          <div className="detail-panel-title-copy">
            <h2 id="detail-panel-heading" ref={headingRef} tabIndex={-1}>
              {product.name}
            </h2>
            <div className="detail-panel-meta">
              {product.categoryName ? <span className="chip">{product.categoryName}</span> : null}
              {product.targetPrice !== null ? (
                <span className={`goal-line${hitsTarget ? ' is-at-goal' : ''}`}>
                  {hitsTarget ? (
                    <Check size={13} strokeWidth={2.4} aria-hidden="true" />
                  ) : (
                    <Target size={13} strokeWidth={2} aria-hidden="true" />
                  )}
                  <span>
                    {hitsTarget ? 'Below goal' : 'Goal'} {formatMoney(product.targetPrice)}
                  </span>
                </span>
              ) : null}
            </div>
          </div>
        </div>
        <div className="detail-panel-head-actions">
          {!readOnly ? (
            <button
              type="button"
              className="icon-button detail-panel-edit"
              onClick={() => setIsEditing((current) => !current)}
              aria-label={isEditing ? 'Close edit form' : 'Edit product'}
              aria-pressed={isEditing}
              title={isEditing ? 'Close editor' : 'Edit'}
            >
              <Pencil size={15} aria-hidden="true" />
            </button>
          ) : null}
          <button
            type="button"
            className="icon-button detail-panel-close"
            onClick={onClose}
            aria-label="Close details"
            title="Close"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      </header>

      <div className="detail-panel-body">
        {isEditing ? (
          <EditProductForm
            product={product}
            categories={categories}
            onClose={() => setIsEditing(false)}
          />
        ) : null}
        {product.links.length > 0 ? <PriceChart productId={product.id} /> : null}
        <div className="rows">
          <ProductOfferRows
            product={product}
            readOnly={readOnly}
            onAddLink={() => setIsEditing(true)}
            onDeleted={onClose}
          />
        </div>
      </div>
    </aside>
  );
}
