import Link from 'next/link';

import DisplayMoney from '@/components/DisplayMoney';
import DisplayUnitPrice from '@/components/DisplayUnitPrice';
import PausedPriceNote from '@/components/PausedPriceNote';
import ProductVisual from '@/components/ProductVisual';
import RetailerLogo from '@/components/RetailerLogo';
import {
  newestStaleOffer,
  type GroupRow,
  type GroupSummary,
  type TripPlan as TripPlanData,
  type TripSingleShop
} from '@/lib/basket';
import { formatLastSeen } from '@/lib/format';
import { isLinkPaused } from '@/lib/pausedShops';
import { productThumb } from '@/lib/productImage';

function countLabel(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

function SingleShopLine({ singleShop }: { singleShop: TripSingleShop }) {
  const { shop, extra, missing } = singleShop;
  return (
    <p className="trip-single">
      <span className="trip-single-shop">
        <RetailerLogo retailer={shop.name} url={shop.url} />
        <span>All at {shop.name}:</span>
      </span>{' '}
      {extra > 0 ? (
        <>
          <b>
            <DisplayMoney value={extra} /> more
          </b>
          {missing > 0 ? <>, {countLabel(missing, 'item', 'items')} not there</> : null}
        </>
      ) : extra < 0 ? (
        <>
          <b>
            <DisplayMoney value={Math.abs(extra)} /> less
          </b>{' '}
          (smaller packs)
          {missing > 0 ? <>, {countLabel(missing, 'item', 'items')} not there</> : null}
        </>
      ) : missing > 0 ? (
        <>same price, {countLabel(missing, 'item', 'items')} not there</>
      ) : (
        <>already cheapest</>
      )}
    </p>
  );
}

function UnpricedState({ row, summary }: { row: GroupRow; summary: GroupSummary }) {
  const stale = newestStaleOffer(row, summary.group.shops);
  if (stale) {
    const paused = isLinkPaused({ url: stale.shop.url, retailer: stale.shop.key });
    const seen = formatLastSeen(stale.at);
    return (
      <span className="trip-unpriced-state">
        <span className="trip-unpriced-price">
          <DisplayMoney value={stale.price} />
        </span>
        <small className="trip-unpriced-meta">
          {stale.shop.name}
          {paused ? (
            <>
              {' · '}
              <PausedPriceNote retailerOrUrl={stale.shop.url} retailer={stale.shop.key} />
            </>
          ) : seen && stale.at ? (
            <>
              {' · Last seen '}
              <time dateTime={stale.at}>{seen}</time>
            </>
          ) : null}
        </small>
      </span>
    );
  }

  const outOfStock = summary.group.shops.some(
    ({ key, url }) => !isLinkPaused({ url, retailer: key }) && row.cells[key]?.kind === 'unavailable'
  );
  return (
    <span className="trip-unpriced-state">
      <small className="trip-unpriced-meta">{outOfStock ? 'Out of stock' : 'No price yet'}</small>
    </span>
  );
}

export default function TripStops({
  summary,
  plan,
  itemHrefBase = '/#p-',
  checkedByProduct,
  directImages = false
}: {
  summary: GroupSummary;
  plan: TripPlanData;
  itemHrefBase?: string;
  checkedByProduct?: Record<string, { checkedAt: string; checkedByLabel: string | null }>;
  directImages?: boolean;
}) {
  const smallByShop = new Map(plan.smallStops.map((stop) => [stop.shop.key, stop]));
  const totalItems = plan.stops.reduce((sum, stop) => sum + stop.items.length, 0);
  const stopCols = Math.min(plan.stops.length, 3);

  return (
    <>
      {plan.stops.length > 0 ? (
        <>
          <section className="trip-overview glass-surface" aria-label="Trip total">
            <p className="trip-total-line">
              <span className="trip-total-label">Total</span>
              <b className="trip-total-amount">
                <DisplayMoney value={plan.total} />
              </b>
              <span className="trip-total-meta">
                {countLabel(totalItems, 'item', 'items')} · {countLabel(plan.stops.length, 'shop', 'shops')}
              </span>
            </p>
            {plan.singleShop ? <SingleShopLine singleShop={plan.singleShop} /> : null}
          </section>

          <div className={`trip-stops is-${stopCols}`}>
            {plan.stops.map((stop) => {
              const small = smallByShop.get(stop.shop.key);
              const stopPaused = isLinkPaused({ url: stop.shop.url, retailer: stop.shop.key });
              return (
                <article key={stop.shop.key} className="trip-stop glass-surface">
                  <header className="trip-stop-head">
                    <div className="trip-stop-shop">
                      <RetailerLogo retailer={stop.shop.name} url={stop.shop.url} />
                      <div className="trip-stop-title">
                        <h2>{stop.shop.name}</h2>
                        <span className="trip-stop-count">{countLabel(stop.items.length, 'item', 'items')}</span>
                      </div>
                    </div>
                    <span className="trip-stop-subtotal">
                      <DisplayMoney value={stop.subtotal} />
                    </span>
                  </header>

                  {small ? (
                    <p className="trip-stop-hint">
                      Saves <DisplayMoney value={small.saving} />. Skip?
                    </p>
                  ) : null}

                  <ul className="trip-items">
                    {stop.items.map((item) => {
                      const cell = item.row.cells[stop.shop.key];
                      const showUnit =
                        summary.compareBy === 'unit' &&
                        cell?.kind === 'fresh' &&
                        (cell.packSize || cell.unitPrice);
                      const checked = checkedByProduct?.[item.row.product.id];
                      return (
                        <li
                          key={item.row.product.id}
                          className={`trip-item${checked ? ' is-checked' : ''}`}
                        >
                          <Link className="compare-item" href={`${itemHrefBase}${item.row.product.id}`}>
                            <ProductVisual
                              source={productThumb(item.row.product, null, { direct: directImages })}
                              name={item.row.product.name}
                              category={item.row.product.categoryName}
                            />
                            <span className="trip-item-name">
                              <span>{item.row.product.name}</span>
                              {checked ? <span className="trip-tag is-done">Got it</span> : null}
                            </span>
                          </Link>
                          <span className="trip-item-price-wrap">
                            <span className="trip-item-price">
                              <DisplayMoney value={item.price} />
                            </span>
                            {showUnit && cell.kind === 'fresh' ? (
                              <small className="trip-item-unit">
                                {cell.packSize ? `${cell.packSize}` : null}
                                {cell.packSize && cell.unitPrice ? ' · ' : null}
                                {cell.unitPrice ? <DisplayUnitPrice unit={cell.unitPrice} /> : null}
                              </small>
                            ) : null}
                            {stopPaused ? (
                              <PausedPriceNote retailerOrUrl={stop.shop.url} retailer={stop.shop.key} />
                            ) : null}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </article>
              );
            })}
          </div>
        </>
      ) : (
        <section className="trip-empty glass-surface">
          <p>No fresh prices in this group yet.</p>
        </section>
      )}

      {plan.unpriced.length > 0 ? (
        <section className="trip-unpriced glass-surface" aria-labelledby={`trip-unpriced-title-${summary.group.key}`}>
          <h2 id={`trip-unpriced-title-${summary.group.key}`}>Unpriced</h2>
          <ul className="trip-unpriced-list">
            {plan.unpriced.map((row) => (
              <li key={row.product.id} className="trip-unpriced-row">
                <Link className="compare-item" href={`${itemHrefBase}${row.product.id}`}>
                  <ProductVisual
                    source={productThumb(row.product, null, { direct: directImages })}
                    name={row.product.name}
                    category={row.product.categoryName}
                  />
                  <span>{row.product.name}</span>
                </Link>
                <UnpricedState row={row} summary={summary} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
