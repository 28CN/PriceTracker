'use client';

import { shopDisplayName } from '@/lib/retailer';
import { ExternalLink, Plus } from 'lucide-react';
import Link from 'next/link';

import BoughtButton from '@/components/BoughtButton';
import CollectionControl from '@/components/CollectionControl';
import { useCurrency } from '@/components/CurrencyProvider';
import DeleteProductButton from '@/components/DeleteProductButton';
import InfoTip from '@/components/InfoTip';
import PausedPriceNote from '@/components/PausedPriceNote';
import RetailerLogo from '@/components/RetailerLogo';
import { isRecentlyCreated, resolveCardPrice, shopGapLabel } from '@/lib/cardState';
import { formatCheckedAt, formatLastSeen, formatMoney } from '@/lib/format';
import { formatSmallerPackTip, smallerPackForView } from '@/lib/packSize';
import { isLinkPaused } from '@/lib/pausedShops';
import { hasCrawlerSupport, retailerKey } from '@/lib/retailerMeta';
import type { ProductView } from '@/lib/types';
import { linkUnitPrice } from '@/lib/unitPrice';

function CheckedOn({ iso }: { iso: string }) {
  const label = formatCheckedAt(iso);
  if (!label) return null;
  return (
    <span className="rail-when">
      Checked <time dateTime={iso}>{label}</time>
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

export default function ProductOfferRows({
  product,
  readOnly = false,
  onAddLink,
  onDeleted
}: {
  product: ProductView;
  readOnly?: boolean;
  onAddLink?: () => void;
  onDeleted?: () => void;
}) {
  const { formatPrice, formatUnitPrice } = useCurrency();
  const { cheapestFreshLink, freshOffers } = resolveCardPrice({
    links: product.links,
    checkState: product.checkState,
    createdAt: product.createdAt
  });
  const lowestFreshPrice = cheapestFreshLink?.latestPrice ?? null;
  const saving = shopGapLabel(freshOffers, formatMoney) !== null;

  if (product.links.length === 0) {
    return (
      <div className="empty-links-state">
        <p className="hint">{readOnly ? 'No shop links are available.' : 'No shop links yet.'}</p>
        {!readOnly ? (
          <div className="offer-actions" onClick={(event) => event.stopPropagation()}>
            {onAddLink ? (
              <button type="button" className="button primary" onClick={onAddLink}>
                <Plus size={15} aria-hidden="true" />
                Add shop link
              </button>
            ) : (
              <Link className="button primary" href="/add">
                <Plus size={15} aria-hidden="true" />
                Add shop link
              </Link>
            )}
            <DeleteProductButton
              productId={product.id}
              productName={product.name}
              readOnly={readOnly}
              onDeleted={onDeleted}
            />
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <>
      {product.links.map((link) => {
        const pausedShop = isLinkPaused(link);
        const effectiveUnavailable = link.stockStatus === 'unavailable' && !pausedShop;
        const hasPrice = link.latestPrice !== null && Number.isFinite(link.latestPrice);
        const isStalePrice = link.priceStale && !effectiveUnavailable && hasPrice;
        const isCheapestFresh =
          link.isActive &&
          !link.priceStale &&
          !effectiveUnavailable &&
          lowestFreshPrice !== null &&
          link.latestPrice === lowestFreshPrice;
        const showCheapestTag = saving && isCheapestFresh;
        const shopSlug = retailerKey(link.url || link.retailer);
        const shrink = smallerPackForView(link);
        const rowUnit = !effectiveUnavailable && hasPrice ? linkUnitPrice(link, product.name) : null;
        const rowPack = link.packSize?.trim() || null;
        const linkPendingNew =
          !hasPrice &&
          !effectiveUnavailable &&
          link.isActive &&
          !pausedShop &&
          hasCrawlerSupport(link.url || link.retailer) &&
          isRecentlyCreated(link.createdAt ?? product.createdAt);

        return (
          <div
            key={link.id}
            className={`row ${link.isActive ? '' : 'inactive'}${showCheapestTag ? ' is-best' : ''}`}
            data-shop={shopSlug ?? undefined}
          >
            <div className="row-main">
              <div className="row-shop">
                <span className="shop-dot" aria-hidden="true" />
                <RetailerLogo retailer={link.retailer} url={link.url} />
                <span>{shopDisplayName(link.retailer, link.url)}</span>
                {showCheapestTag ? <span className="best-tag">Cheapest</span> : null}
                {shrink ? (
                  <span className="chip is-shrink">
                    <span>Smaller pack</span>
                    <InfoTip label={`Smaller pack at ${link.retailer}`}>
                      {formatSmallerPackTip(shrink)}
                    </InfoTip>
                  </span>
                ) : null}
                {!pausedShop && !hasCrawlerSupport(link.url || link.retailer) ? (
                  <span className="shop-gap">Not checked here</span>
                ) : null}
              </div>
              {!link.isActive ? (
                <div className="row-meta">Paused</div>
              ) : isStalePrice ? null : pausedShop ? (
                hasPrice ? (
                  <div className="row-meta">
                    <PausedPriceNote retailerOrUrl={link.url} retailer={link.retailer} />
                  </div>
                ) : null
              ) : (
                <div className="row-meta">
                  {link.latestAt && formatCheckedAt(link.latestAt) ? (
                    <CheckedOn iso={link.latestAt} />
                  ) : linkPendingNew ? (
                    'First check pending'
                  ) : (
                    'Not checked yet'
                  )}
                </div>
              )}
            </div>
            <div className="row-side">
              {isStalePrice ? (
                <span className="row-price-stale">
                  <span className="row-price is-stale">{formatPrice(link.latestPrice)}</span>
                  {rowUnit ? (
                    <span className="row-unit">
                      {rowPack ? `${rowPack} · ` : ''}
                      {formatUnitPrice(rowUnit)}
                    </span>
                  ) : null}
                  {pausedShop ? (
                    <PausedPriceNote retailerOrUrl={link.url} retailer={link.retailer} />
                  ) : (
                    <LastSeen iso={link.latestAt} />
                  )}
                </span>
              ) : rowUnit ? (
                <span className="row-price-stack">
                  <span className={`row-price ${isCheapestFresh ? 'best' : ''}`}>
                    {formatPrice(link.latestPrice)}
                  </span>
                  <span className="row-unit">
                    {rowPack ? `${rowPack} · ` : ''}
                    {formatUnitPrice(rowUnit)}
                  </span>
                </span>
              ) : (
                <span
                  className={`row-price ${
                    effectiveUnavailable
                      ? 'unavailable'
                      : !hasPrice
                        ? 'none'
                        : isCheapestFresh
                          ? 'best'
                          : ''
                  }`}
                >
                  {effectiveUnavailable
                    ? 'Unavailable'
                    : !hasPrice
                      ? linkPendingNew
                        ? 'Pending'
                        : 'No price yet'
                      : formatPrice(link.latestPrice)}
                </span>
              )}
              {link.url ? (
                <a
                  className="open-link"
                  href={link.url}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(event) => event.stopPropagation()}
                >
                  Open shop <ExternalLink size={16} aria-hidden="true" />
                </a>
              ) : null}
            </div>
          </div>
        );
      })}
      {!readOnly ? (
        <div className="offer-actions" onClick={(event) => event.stopPropagation()}>
          <BoughtButton
            productId={product.id}
            productName={product.name}
            shop={cheapestFreshLink?.retailer ?? null}
            price={lowestFreshPrice}
            readOnly={readOnly}
          />
          <CollectionControl
            productId={product.id}
            productName={product.name}
            readOnly={readOnly}
          />
          <DeleteProductButton
            productId={product.id}
            productName={product.name}
            readOnly={readOnly}
            onDeleted={onDeleted}
          />
        </div>
      ) : null}
    </>
  );
}
