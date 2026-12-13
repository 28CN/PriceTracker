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
    const sticky = panel?.closest<HTMLElement>('.dashboard-aside-sticky');
    if (sticky && sticky.scrollTop > 0) {
      sticky.scrollTop = 0;
    }
    if (panel) {
      const rect = panel.getBoundingClientRect();
      const outOfView = rect.bottom < 80 || rect.top > window.innerHeight - 60;
      if (outOfView) {
        panel.scrollIntoView({
          block: 'nearest',
          behavior: prefersReducedMotion() ? 'auto' : 'smooth'
        });
      }
    }
    headingRef.current?.focus({ preventScroll: true });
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
