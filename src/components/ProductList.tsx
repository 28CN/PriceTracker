'use client';

import { shopDisplayName } from '@/lib/retailerMeta';
import { Check, ChevronDown, Clock, Pencil, Target } from 'lucide-react';
import dynamic from 'next/dynamic';
import { memo, useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';

import { useCurrency } from '@/components/CurrencyProvider';
import InfoTip from '@/components/InfoTip';
import PausedPriceNote from '@/components/PausedPriceNote';
import ProductVisual from '@/components/ProductVisual';
import RetailerLogo from '@/components/RetailerLogo';
import { hasNonEmptySelection, shouldToggleCardOnClick } from '@/lib/cardInteraction';
import {
  NEW_PRODUCT_PENDING_LABEL,
  NEW_PRODUCT_PENDING_TIP,
  resolveCardPrice
} from '@/lib/cardState';
import {
  formatCheckedAt,
  formatCheckedShort,
  formatLastSeen,
  formatMoney,
  latestTimestamp
} from '@/lib/format';
import {
  canPrepareGoalCelebration,
  claimGoalCelebration,
  GOAL_PRICE_MOTION_MS,
  MAX_GOAL_CELEBRATIONS_PER_LOAD,
  prefersReducedMotion
} from '@/lib/motion';
import { formatSmallerPackTip, productSmallerPack } from '@/lib/packSize';
import { isLinkPaused } from '@/lib/pausedShops';
import { productThumb } from '@/lib/productImage';
import { hasCrawlerSupport, retailerKey } from '@/lib/retailerMeta';
import type { CategoryView, ProductView } from '@/lib/types';
import { linkUnitPrice } from '@/lib/unitPrice';

import motionStyles from './ProductMotion.module.css';

const ProductOfferRows = dynamic(() => import('@/components/ProductOfferRows'), {
  loading: () => (
    <div className="row" role="status" aria-busy="true" aria-label="Loading shop prices">
      <span className="hint">Loading shop prices…</span>
    </div>
  )
});

const EditProductForm = dynamic(() => import('@/components/EditProductForm'), {
  loading: () => (
    <div className="edit-panel" aria-busy="true" role="status">
      <p className="hint">Loading editor…</p>
    </div>
  )
});

let goalBurstsThisLoad = 0;

function getSessionStorageSafe(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

const PriceChart = dynamic(() => import('@/components/PriceChart'), {
  loading: () => (
    <div className="price-chart is-loading" role="status" aria-busy="true" aria-label="Loading price history">
      <div className="pc-plot">
        <div className="pc-canvas pc-skel" />
      </div>
    </div>
  )
});

function CheckedOn({ iso }: { iso: string }) {
  const full = formatCheckedAt(iso);
  const short = formatCheckedShort(iso);
  if (!full || !short) return null;
  return (
    <span className="rail-when rail-checked" title={`Checked ${full}`}>
      <Clock size={12} aria-hidden="true" />
      <span className="sr-only">Checked </span>
      <time dateTime={iso} suppressHydrationWarning>
        {short}
      </time>
    </span>
  );
}

function LastSeen({ iso }: { iso: string | null | undefined }) {
  const label = formatLastSeen(iso);
  if (!label || !iso) return null;
  return (
    <span className="price-last-seen">
      Last seen <time dateTime={iso}>{label}</time>
    </span>
  );
}

// Memoised: selecting one card or typing in search does not re-render the others.
const ProductCard = memo(function ProductCard({
  product,
  categories,
  readOnly,
  directImages,
  hideCategoryChip,
  sidePanelActive,
  isSelected,
  onToggleSelect
}: {
  product: ProductView;
  categories?: CategoryView[];
  readOnly: boolean;
  directImages: boolean;
  hideCategoryChip: boolean;
  sidePanelActive: boolean;
  isSelected: boolean;
  onToggleSelect?: (productId: string, triggerEl: HTMLElement | null) => void;
}) {
  const { formatPrice, formatUnitPrice } = useCurrency();
  const [isOpen, setIsOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [goalPricePhase, setGoalPricePhase] = useState<'idle' | 'celebrating' | 'settled'>('idle');
  const openBtnRef = useRef<HTMLButtonElement>(null);
  const priceRef = useRef<HTMLSpanElement>(null);

  const activeLinks = product.links.filter((link) => link.isActive);
  const cardPrice = resolveCardPrice({
    links: product.links,
    checkState: product.checkState,
    createdAt: product.createdAt
  });
  const { headline, allUnavailable, cheapestFreshLink } = cardPrice;
  const lowestFreshPrice = cheapestFreshLink?.latestPrice ?? null;
  const hitsTarget =
    product.targetPrice !== null &&
    lowestFreshPrice !== null &&
    lowestFreshPrice <= product.targetPrice;

  useEffect(() => {
    const el = priceRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    if (
      !canPrepareGoalCelebration({
        hitsGoal: hitsTarget,
        productId: product.id,
        price: lowestFreshPrice,
        reducedMotion: prefersReducedMotion(),
        claimedThisLoad: goalBurstsThisLoad,
        maxPerLoad: MAX_GOAL_CELEBRATIONS_PER_LOAD,
        storage: getSessionStorageSafe()
      })
    ) {
      return;
    }

    const priceToClaim = lowestFreshPrice as number;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        const result = claimGoalCelebration({
          productId: product.id,
          price: priceToClaim,
          reducedMotion: prefersReducedMotion(),
          claimedThisLoad: goalBurstsThisLoad,
          maxPerLoad: MAX_GOAL_CELEBRATIONS_PER_LOAD,
          storage: getSessionStorageSafe()
        });
        goalBurstsThisLoad = result.nextClaimedThisLoad;
        if (result.claimed) {
          setGoalPricePhase('celebrating');
        }
      },
      { threshold: 0.3 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [hitsTarget, lowestFreshPrice, product.id]);

  useEffect(() => {
    if (goalPricePhase !== 'celebrating') return;
    const id = window.setTimeout(() => {
      setGoalPricePhase('settled');
    }, GOAL_PRICE_MOTION_MS);
    return () => window.clearTimeout(id);
  }, [goalPricePhase]);
  const headlineLink = allUnavailable
    ? activeLinks.length === 1
      ? activeLinks[0]
      : null
    : cardPrice.headlineLink;
  const checkedAt = allUnavailable
    ? latestTimestamp(activeLinks.map((link) => link.latestAt))
    : headlineLink?.latestAt ?? null;
  const shopSource = headlineLink ?? (activeLinks.length === 1 ? activeLinks[0] : null);
  const shopRetailer = shopSource?.retailer ?? null;
  const shopUrl = shopSource?.url;
  const shopSlug = shopSource ? retailerKey(shopSource.url || shopSource.retailer) : null;
  const thumb = productThumb(product, shopSource?.id, { direct: directImages });
  const shopLabel = shopRetailer
    ? shopDisplayName(shopRetailer, shopUrl)
    : product.links.length > 0
      ? product.links.map((link) => shopDisplayName(link.retailer, link.url)).join(', ')
      : '';
  const headlineIsPaused = Boolean(
    headlineLink &&
      (headline.kind === 'price' || headline.kind === 'stale') &&
      isLinkPaused(headlineLink)
  );
  const shopIsPaused = isLinkPaused(shopSource);
  const shopUnsupported = Boolean(
    shopSource && !shopIsPaused && !hasCrawlerSupport(shopSource.url || shopSource.retailer)
  );
  const showChecked =
    !headlineIsPaused &&
    Boolean(checkedAt) &&
    (headline.kind === 'price' || headline.kind === 'unavailable');
  const leadingUnit =
    headlineLink && (headline.kind === 'price' || headline.kind === 'stale')
      ? linkUnitPrice(headlineLink, product.name)
      : null;
  const shrink = productSmallerPack(
    headlineLink
      ? [headlineLink, ...product.links.filter((link) => link.id !== headlineLink.id)]
      : product.links
  );

  const expanded = sidePanelActive ? isSelected : isOpen;
  const showInlineDetails = !sidePanelActive && !isEditing && isOpen;

  const toggleExpanded = useCallback(() => {
    if (isEditing) return;
    if (sidePanelActive && onToggleSelect) {
      onToggleSelect(product.id, openBtnRef.current);
    } else {
      setIsOpen((current) => !current);
    }
  }, [isEditing, onToggleSelect, product.id, sidePanelActive]);

  const handleCardClick = useCallback(
    (event: MouseEvent<HTMLElement>) => {
      if (
        !shouldToggleCardOnClick({
          isEditing,
          target: event.target,
          hasTextSelection: hasNonEmptySelection()
        })
      ) {
        return;
      }
      toggleExpanded();
    },
    [isEditing, toggleExpanded]
  );

  return (
    <article
      id={`p-${product.id}`}
      tabIndex={-1}
      data-shop={shopSlug ?? undefined}
      onClick={handleCardClick}
      className={`card product-card${shopSource ? ' has-shop-accent' : ''}${
        hitsTarget ? ' is-at-goal' : ''
      }${isEditing ? ' is-editing' : ''}${sidePanelActive && isSelected ? ' is-selected' : ''}${
        showInlineDetails ? ' is-expanded-inline' : ''
      }`}
    >
      <div className={`card-layout${!readOnly ? ' has-edit' : ''}${showInlineDetails ? ' is-expanded' : ''}`}>
        <div className="card-main">
          <span className="card-thumb-slot">
            <ProductVisual
              key={thumb?.proxied || product.id}
              source={thumb}
              name={product.name}
              category={product.categoryName}
              shop={shopRetailer}
              shopUrl={shopUrl}
            />
          </span>
          <button
            ref={openBtnRef}
            type="button"
            className="card-open"
            aria-expanded={expanded}
            onClick={(event) => {
              event.stopPropagation();
              toggleExpanded();
            }}
          >
            <span className="product-title-copy">
              <span className="product-name" title={product.name}>
                {product.name}
              </span>
              {(!hideCategoryChip && product.categoryName) || product.targetPrice !== null ? (
                <span className="product-card-meta">
                  {!hideCategoryChip && product.categoryName ? (
                    <span className="chip">{product.categoryName}</span>
                  ) : null}
                  {product.targetPrice !== null ? (
                    <span className={`goal-line${hitsTarget ? ' is-at-goal' : ''}`}>
                      <span className="goal-line-text">
                        {hitsTarget ? (
                          <Check size={13} strokeWidth={2.4} aria-hidden="true" />
                        ) : (
                          <Target size={13} strokeWidth={2} aria-hidden="true" />
                        )}
                        <span>
                          {hitsTarget ? 'Below goal' : 'Goal'} {formatMoney(product.targetPrice)}
                        </span>
                      </span>
                    </span>
                  ) : null}
                </span>
              ) : null}
            </span>
            <ChevronDown
              className={`card-chevron${expanded ? ' is-open' : ''}`}
              size={16}
              aria-hidden="true"
            />
          </button>
        </div>

        <div className="price-rail">
          <div className="price-rail-primary">
            {headline.kind === 'price' ? (
              <span
                ref={hitsTarget ? priceRef : undefined}
                data-goal-celebrated={goalPricePhase !== 'idle' ? goalPricePhase : undefined}
                className={`price${hitsTarget ? ` is-at-goal ${motionStyles.goalPriceAnchor}` : ''}${
                  goalPricePhase === 'celebrating'
                    ? ` ${motionStyles.goalPriceCelebrate}`
                    : goalPricePhase === 'settled'
                      ? ` ${motionStyles.goalPriceSettled}`
                      : ''
                }`}
              >
                {formatPrice(headline.price)}
              </span>
            ) : null}
            {headline.kind === 'stale' ? (
              <span className="price is-stale">{formatPrice(headline.price)}</span>
            ) : null}
            {leadingUnit ? <span className="price-unit">{formatUnitPrice(leadingUnit)}</span> : null}
            {headline.kind === 'unavailable' ? <span className="price-state">Unavailable</span> : null}
            {headline.kind === 'checking' ? <span className="price-state">Checking…</span> : null}
            {headline.kind === 'queued' ? <span className="price-state">Checking soon</span> : null}
            {headline.kind === 'new_pending' ? (
              <span className="price-state is-new-pending">
                <span>{NEW_PRODUCT_PENDING_LABEL}</span>
                <span onClick={(event) => event.stopPropagation()}>
                  <InfoTip label="About first price check">{NEW_PRODUCT_PENDING_TIP}</InfoTip>
                </span>
              </span>
            ) : null}
            {headline.kind === 'none' ? (
              <span className="price-state">
                {product.links.length === 0 ? 'No shop links' : 'No price yet'}
              </span>
            ) : null}
          </div>
          {shopLabel || shopUnsupported || shrink || headlineIsPaused || headline.kind === 'stale' || (showChecked && checkedAt) ? (
            <div className="price-rail-secondary">
              {shopLabel ? (
                <span className="rail-shop">
                  {shopRetailer ? <RetailerLogo retailer={shopRetailer} url={shopUrl} /> : null}
                  <span className="rail-shop-name">{shopLabel}</span>
                </span>
              ) : null}
              {shopUnsupported ? <span className="shop-gap">Not checked here</span> : null}
              {headlineIsPaused ? (
                <PausedPriceNote retailerOrUrl={headlineLink?.url} retailer={headlineLink?.retailer} />
              ) : (
                <>
                  {headline.kind === 'stale' ? <LastSeen iso={headline.lastSeenAt} /> : null}
                  {showChecked && checkedAt ? <CheckedOn iso={checkedAt} /> : null}
                </>
              )}
              {shrink ? (
                <span className="chip is-shrink" onClick={(event) => event.stopPropagation()}>
                  <span>Smaller pack</span>
                  <InfoTip label="Smaller pack details">{formatSmallerPackTip(shrink)}</InfoTip>
                </span>
              ) : null}
            </div>
          ) : null}
        </div>

        {!readOnly ? (
          <button
            type="button"
            className="card-edit-btn card-edit-icon"
            aria-label="Edit"
            title="Edit"
            onClick={(event) => {
              event.stopPropagation();
              setIsEditing(true);
              setIsOpen(true);
            }}
          >
            <Pencil size={15} aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {isEditing ? (
        <EditProductForm
          product={product}
          categories={categories}
          onClose={() => setIsEditing(false)}
          onDeleted={() => {
            setIsEditing(false);
            setIsOpen(false);
          }}
        />
      ) : null}

      {showInlineDetails ? (
        <div className="rows">
          {product.links.length > 0 ? <PriceChart productId={product.id} /> : null}
          <ProductOfferRows
            product={product}
            readOnly={readOnly}
            onAddLink={() => {
              setIsEditing(true);
              setIsOpen(true);
            }}
          />
        </div>
      ) : null}
    </article>
  );
});

const ProductList = memo(function ProductList({
  products,
  categories,
  readOnly = false,
  directImages = false,
  hideCategoryChip = false,
  sidePanelActive = false,
  selectedProductId = null,
  onToggleSelect
}: {
  products: ProductView[];
  categories?: CategoryView[];
  readOnly?: boolean;
  directImages?: boolean;
  hideCategoryChip?: boolean;
  sidePanelActive?: boolean;
  selectedProductId?: string | null;
  onToggleSelect?: (productId: string, triggerEl: HTMLElement | null) => void;
}) {
  if (products.length === 0) {
    return (
      <div className="card empty">
        <p className="hint">Nothing tracked yet.</p>
      </div>
    );
  }

  return (
    <div className="product-list-container">
      <div className="stack product-grid">
        {products.map((product) => (
          <ProductCard
            key={product.id}
            product={product}
            categories={categories}
            readOnly={readOnly}
            directImages={directImages}
            hideCategoryChip={hideCategoryChip}
            sidePanelActive={sidePanelActive}
            isSelected={selectedProductId === product.id}
            onToggleSelect={onToggleSelect}
          />
        ))}
      </div>
    </div>
  );
});

export default ProductList;
