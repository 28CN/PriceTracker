'use client';

import {
  CalendarDays,
  ChevronDown,
  Clock,
  Newspaper,
  PackageCheck,
  PackageMinus,
  ShoppingBag,
  ShoppingBasket,
  Tag,
  TrendingDown,
  TrendingUp,
  TriangleAlert
} from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { useCurrency } from '@/components/CurrencyProvider';
import InfoTip from '@/components/InfoTip';
import PausedPriceNote from '@/components/PausedPriceNote';
import PipArt from '@/components/PipArt';
import ProductVisual from '@/components/ProductVisual';
import RetailerLogo from '@/components/RetailerLogo';
import type { CatalogueHighlightsResult } from '@/lib/catalogueHighlights';
import { formatSmallerPackTip } from '@/lib/packSize';
import { isLinkPaused } from '@/lib/pausedShops';
import { productThumb } from '@/lib/productImage';
import type { Purchase } from '@/lib/purchases';
import type { Suggestion } from '@/lib/restock';
import { shopDisplayName } from '@/lib/retailerMeta';
import type { ProductView } from '@/lib/types';
import type { PricePosition, SaleCycle, WatchItem } from '@/lib/watch';
import type { WatchView } from '@/lib/watchData';
import {
  formatWoolworthsCycleHint,
  isWoolworthsLink,
  type WoolworthsHalfPriceCycle
} from '@/lib/woolworthsCycle';

const EMPTY_CATALOGUE_HIGHLIGHTS: CatalogueHighlightsResult = {
  groups: [],
  shownCount: 0,
  totalMatched: 0,
  hiddenCount: 0
};

const BoughtSection = dynamic(() => import('@/components/BoughtSection'), {
  loading: () => (
    <section className="watch-section glass-surface" id="bought" role="status" aria-busy="true" aria-label="Loading bought items">
      <div className="watch-section-head">
        <span className="watch-section-title">Bought</span>
      </div>
    </section>
  )
});

const CatalogueHighlightsSection = dynamic(() => import('@/components/CatalogueHighlightsSection'), {
  loading: () => (
    <section className="watch-section glass-surface" id="catalogue" role="status" aria-busy="true" aria-label="Loading catalogue highlights">
      <div className="watch-section-head">
        <span className="watch-section-title">Catalogue highlights</span>
      </div>
    </section>
  )
});

const perthShortDateFormatter = new Intl.DateTimeFormat('en-AU', {
  day: 'numeric',
  month: 'short',
  timeZone: 'Australia/Perth'
});

function formatShortDate(iso: string): string {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T00:00:00Z`) : new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return perthShortDateFormatter.format(date);
}

function formatWatchPrice(
  value: number | null,
  formatDisplay: (amount: number | null | undefined) => string
): string {
  return value === null ? '—' : formatDisplay(value);
}

function formatSavingPct(saving: number): string {
  return `−${Math.round(Math.abs(saving) * 100)}%`;
}

function formatMovePct(pct: number): string {
  const amount = Math.round(Math.abs(pct) * 100);
  return pct < 0 ? `−${amount}%` : `+${amount}%`;
}

function CycleMeta({
  cycle,
  datePrefix = 'next ~'
}: {
  cycle: Pick<SaleCycle, 'everyDays' | 'next' | 'depth'> & { early?: boolean; sales?: number };
  datePrefix?: string;
}) {
  if (cycle.early) {
    const nextLabel = formatShortDate(cycle.next);
    return (
      <>
        Maybe {datePrefix.trim() || 'around'} {nextLabel ? <time dateTime={cycle.next}>{nextLabel}</time> : null}
        {` · from ${cycle.sales ?? 2} past sales`}
      </>
    );
  }
  const depth = cycle.depth >= 0.45 ? 'half price' : `−${Math.round(cycle.depth * 100)}%`;
  const cadence =
    cycle.everyDays < 14
      ? `~${cycle.everyDays} ${cycle.everyDays === 1 ? 'day' : 'days'}`
      : (() => {
          const weeks = Math.round(cycle.everyDays / 7);
          return `~${weeks} ${weeks === 1 ? 'week' : 'weeks'}`;
        })();
  const nextLabel = formatShortDate(cycle.next);

  return (
    <>
      Usually {depth} every {cadence}
      {nextLabel ? (
        <>
          {` · ${datePrefix}`}
          <time dateTime={cycle.next}>{nextLabel}</time>
        </>
      ) : null}
    </>
  );
}

const POSITION_META: Record<PricePosition['level'], { label: string; tone: string }> = {
  low: { label: 'Low', tone: 'is-success' },
  middle: { label: 'Typical', tone: 'is-neutral' },
  high: { label: 'High', tone: 'is-warn' }
};

function PositionTag({ position }: { position: PricePosition }) {
  const { label, tone } = POSITION_META[position.level];
  return (
    <span className={`watch-tag ${tone}`}>
      <span className="watch-tag-dot" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

function RestockMeta({ suggestion }: { suggestion: Suggestion }) {
  const lastLabel = formatShortDate(suggestion.lastBoughtOn);
  return (
    <>
      Usually every ~{suggestion.everyDays} days
      {lastLabel ? (
        <>
          {' · last bought '}
          <time dateTime={suggestion.lastBoughtOn}>{lastLabel}</time>
        </>
      ) : null}
    </>
  );
}

function RestockTag({ suggestion }: { suggestion: Suggestion }) {
  if (suggestion.daysOverdue > 0) {
    const label = suggestion.daysOverdue === 1 ? '1 day over' : `${suggestion.daysOverdue} days over`;
    return <span className="watch-tag is-warn">{label}</span>;
  }
  const dueLabel = formatShortDate(suggestion.dueOn);
  return (
    <span className="watch-tag is-info">
      Due {dueLabel ? <time dateTime={suggestion.dueOn}>{dueLabel}</time> : suggestion.dueOn}
    </span>
  );
}

function WoolworthsHalfPriceHint({ cycle }: { cycle: WoolworthsHalfPriceCycle }) {
  const copy = formatWoolworthsCycleHint(cycle);
  const tone = cycle.status === 'due' ? 'is-brand' : 'is-info';
  return (
    <div className="watch-ww-hint">
      <span className={`watch-tag ${tone}`}>{copy.label}</span>
      <InfoTip label={copy.tipLabel}>{copy.tipText}</InfoTip>
    </div>
  );
}

function WatchRow({
  item,
  product,
  shopOverride,
  tags,
  meta,
  badge
}: {
  item: WatchItem;
  product?: ProductView;
  shopOverride?: string | null;
  tags?: ReactNode;
  meta?: ReactNode;
  badge?: ReactNode;
}) {
  const { formatPrice: formatDisplay } = useCurrency();
  const rawShop = item.shop ?? shopOverride ?? null;
  const shopName = rawShop ? shopDisplayName(rawShop, item.url) || rawShop : null;
  const pausedPrice =
    item.price !== null && isLinkPaused({ url: item.url, retailer: item.shop });
  const woolworthsCycle =
    item.woolworthsHalfPrice && isWoolworthsLink(shopName, shopOverride ? null : item.url)
      ? item.woolworthsHalfPrice
      : null;

  return (
    <li className="watch-row">
      <div className="watch-thumb" aria-hidden="true">
        <ProductVisual
          source={product ? productThumb(product) : null}
          name={product?.name ?? item.name}
          category={product?.categoryName}
        />
      </div>

      <div className="watch-row-main">
        <Link className="watch-item-name" href={`/#p-${item.id}`}>
          {item.name}
        </Link>

        <div className="watch-meta">
          {shopName ? (
            <span className="watch-shop">
              <RetailerLogo retailer={shopName} url={item.url} />
              <span className="watch-shop-name">{shopName}</span>
            </span>
          ) : null}
          {tags}
          {shopName && !tags && meta ? (
            <span className="watch-meta-sep" aria-hidden="true">
              ·
            </span>
          ) : null}
          {meta ? <span className="watch-meta-text">{meta}</span> : null}
        </div>
        {woolworthsCycle ? <WoolworthsHalfPriceHint cycle={woolworthsCycle} /> : null}
      </div>

      <div className="watch-row-end">
        <span className="watch-price">{formatWatchPrice(item.price, formatDisplay)}</span>
        {pausedPrice ? <PausedPriceNote retailerOrUrl={item.url} retailer={item.shop} /> : null}
        {badge}
      </div>
    </li>
  );
}

function WatchSection({
  id,
  title,
  tip,
  count,
  icon,
  tone,
  asList = true,
  children
}: {
  id: string;
  title: string;
  tip?: ReactNode;
  count: number;
  icon: ReactNode;
  tone: 'success' | 'brand' | 'danger' | 'info' | 'warn';
  asList?: boolean;
  children: ReactNode;
}) {
  const headingId = `watch-heading-${id}`;
  return (
    <section className="watch-section glass-surface" id={id} aria-labelledby={headingId}>
      <header className="watch-section-head">
        <div className="watch-section-heading">
          <h2 id={headingId} className="watch-section-title">
            <span className={`watch-section-icon is-${tone}`} aria-hidden="true">
              {icon}
            </span>
            <span>{title}</span>
          </h2>
          {tip}
        </div>
        <span className="watch-count">{count}</span>
      </header>
      {asList ? <ul className="watch-list">{children}</ul> : children}
    </section>
  );
}

export default function PriceWatch({
  view,
  purchases = [],
  restock = [],
  catalogueHighlights = EMPTY_CATALOGUE_HIGHLIGHTS
}: {
  view: WatchView;
  purchases?: Purchase[];
  restock?: Suggestion[];
  catalogueHighlights?: CatalogueHighlightsResult;
}) {
  const { formatPrice: formatDisplay } = useCurrency();
  const { products, items, sections, calendar } = view;
  const productsById = new Map(products.map((product) => [product.id, product]));
  const itemsById = new Map(items.map((item) => [item.id, item]));
  const calendarCount = calendar.reduce((sum, week) => sum + week.entries.length, 0);

  const chips = [
    {
      id: 'buy',
      label: 'Buy now',
      count: sections.buyNow.length,
      icon: <Tag size={14} aria-hidden="true" />,
      tone: 'success' as const
    },
    {
      id: 'wait',
      label: 'Wait for sale',
      count: sections.wait.length,
      icon: <Clock size={14} aria-hidden="true" />,
      tone: 'brand' as const
    },
    {
      id: 'calendar',
      label: 'Sale calendar',
      count: calendarCount,
      icon: <CalendarDays size={14} aria-hidden="true" />,
      tone: 'brand' as const
    },
    {
      id: 'catalogue',
      label: 'Catalogue highlights',
      count: catalogueHighlights.shownCount,
      icon: <Newspaper size={14} aria-hidden="true" />,
      tone: 'brand' as const
    },
    {
      id: 'down',
      label: 'Down',
      count: sections.down.length,
      icon: <TrendingDown size={14} aria-hidden="true" />,
      tone: 'success' as const
    },
    {
      id: 'up',
      label: 'Up',
      count: sections.up.length,
      icon: <TrendingUp size={14} aria-hidden="true" />,
      tone: 'danger' as const
    },
    {
      id: 'back',
      label: 'Back in stock',
      count: sections.backInStock.length,
      icon: <PackageCheck size={14} aria-hidden="true" />,
      tone: 'info' as const
    },
    {
      id: 'fake',
      label: 'Not a real sale',
      count: sections.notReal.length,
      icon: <TriangleAlert size={14} aria-hidden="true" />,
      tone: 'warn' as const
    },
    {
      id: 'smaller-pack',
      label: 'Smaller pack',
      count: sections.smallerPack.length,
      icon: <PackageMinus size={14} aria-hidden="true" />,
      tone: 'warn' as const
    }
  ].filter((chip) => chip.count > 0);
  const navChips = [
    ...chips,
    ...(purchases.length > 0
      ? [
          {
            id: 'bought',
            label: 'Bought',
            count: purchases.length,
            icon: <ShoppingBag size={14} aria-hidden="true" />,
            tone: 'info' as const
          }
        ]
      : []),
    ...(restock.length > 0
      ? [
          {
            id: 'restock',
            label: 'Restock',
            count: restock.length,
            icon: <ShoppingBasket size={14} aria-hidden="true" />,
            tone: 'info' as const
          }
        ]
      : [])
  ];

  const hasMoves = sections.down.length > 0 || sections.up.length > 0;
  const hasBothMoves = sections.down.length > 0 && sections.up.length > 0;

  return (
    <div className="watch-body">
      {navChips.length > 0 ? (
        <nav className="watch-chips" aria-label="Jump to section">
          {navChips.map((chip) => (
            <a key={chip.id} href={`#${chip.id}`} className={`watch-chip is-${chip.tone}`}>
              <span className="watch-chip-icon" aria-hidden="true">
                {chip.icon}
              </span>
              <span>{chip.label}</span>
              <span className="watch-chip-count">{chip.count}</span>
            </a>
          ))}
        </nav>
      ) : null}

      {chips.length === 0 ? (
        <section className="watch-empty glass-surface empty-with-art spot-watch">
          <PipArt scene="bob-wait-for-sale" height={150} className="pip-art-spot is-wide" />
          <div className="empty-art-copy">
            <p>Nothing to act on this week.</p>
          </div>
        </section>
      ) : (
        <>
          {sections.buyNow.length > 0 ? (
            <WatchSection
              id="buy"
              title="Buy now"
              count={sections.buyNow.length}
              icon={<Tag size={16} />}
              tone="success"
            >
              {sections.buyNow.map((item) => {
                const isRealSale = item.verdict === 'real_discount';
                return (
                  <WatchRow
                    key={item.id}
                    item={item}
                    product={productsById.get(item.id)}
                    tags={
                      <>
                        {isRealSale ? <span className="watch-tag is-success">Real sale</span> : null}
                        {item.isLow ? <span className="watch-tag is-brand">Lowest ever</span> : null}
                      </>
                    }
                    meta={isRealSale && item.usual !== null ? `usual ${formatDisplay(item.usual)}` : null}
                    badge={
                      isRealSale && item.saving !== null && item.saving > 0 ? (
                        <span className="watch-pct is-down">{formatSavingPct(item.saving)}</span>
                      ) : null
                    }
                  />
                );
              })}
            </WatchSection>
          ) : null}

          {sections.wait.length > 0 ? (
            <WatchSection
              id="wait"
              title="Wait for sale"
              count={sections.wait.length}
              icon={<Clock size={16} />}
              tone="brand"
            >
              {sections.wait.map((item) => (
                <WatchRow
                  key={item.id}
                  item={item}
                  product={productsById.get(item.id)}
                  meta={item.cycle ? <CycleMeta cycle={item.cycle} /> : null}
                />
              ))}
            </WatchSection>
          ) : null}

          {calendarCount > 0 ? (
            <WatchSection
              id="calendar"
              title="Sale calendar"
              tip={
                <InfoTip label="About Sale calendar">
                  Expected sale weeks from each item&apos;s past sales. Items with only two past sales are marked Maybe.
                </InfoTip>
              }
              count={calendarCount}
              icon={<CalendarDays size={16} />}
              tone="brand"
              asList={false}
            >
              <div className="watch-calendar">
                {calendar.map((week) => (
                  <div key={week.start} className="watch-calendar-week">
                    <h3 className="watch-calendar-week-label">{week.label}</h3>
                    <ul className="watch-list">
                      {week.entries.map((entry) => {
                        const item = itemsById.get(entry.id);
                        if (!item) return null;
                        return (
                          <WatchRow
                            key={entry.id}
                            item={item}
                            product={productsById.get(entry.id)}
                            shopOverride={entry.shop}
                            meta={<CycleMeta cycle={entry} datePrefix="around " />}
                          />
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            </WatchSection>
          ) : null}

          {catalogueHighlights.shownCount > 0 ? (
            <CatalogueHighlightsSection highlights={catalogueHighlights} />
          ) : null}

          {hasMoves ? (
            <div className={`watch-moves${hasBothMoves ? ' has-both' : ''}`}>
              {sections.down.length > 0 ? (
                <WatchSection
                  id="down"
                  title="Down this week"
                  count={sections.down.length}
                  icon={<TrendingDown size={16} />}
                  tone="success"
                >
                  {sections.down.map((item) => (
                    <WatchRow
                      key={item.id}
                      item={item}
                      product={productsById.get(item.id)}
                      meta={item.week ? `${formatDisplay(item.week.from)} → ${formatDisplay(item.week.to)}` : null}
                      badge={
                        item.week ? <span className="watch-pct is-down">{formatMovePct(item.week.pct)}</span> : null
                      }
                    />
                  ))}
                </WatchSection>
              ) : null}

              {sections.up.length > 0 ? (
                <WatchSection
                  id="up"
                  title="Up this week"
                  count={sections.up.length}
                  icon={<TrendingUp size={16} />}
                  tone="danger"
                >
                  {sections.up.map((item) => (
                    <WatchRow
                      key={item.id}
                      item={item}
                      product={productsById.get(item.id)}
                      meta={item.week ? `${formatDisplay(item.week.from)} → ${formatDisplay(item.week.to)}` : null}
                      badge={item.week ? <span className="watch-pct is-up">{formatMovePct(item.week.pct)}</span> : null}
                    />
                  ))}
                </WatchSection>
              ) : null}
            </div>
          ) : null}

          {sections.backInStock.length > 0 ? (
            <WatchSection
              id="back"
              title="Back in stock"
              count={sections.backInStock.length}
              icon={<PackageCheck size={16} />}
              tone="info"
            >
              {sections.backInStock.map((item) => {
                const restockedShop = item.backInStock?.shop ?? item.shop;
                return (
                  <WatchRow
                    key={item.id}
                    item={item}
                    product={productsById.get(item.id)}
                    shopOverride={restockedShop}
                    meta={restockedShop ? `${restockedShop} has it again` : 'Back in stock'}
                  />
                );
              })}
            </WatchSection>
          ) : null}

          {sections.notReal.length > 0 ? (
            <WatchSection
              id="fake"
              title="Not a real sale"
              count={sections.notReal.length}
              icon={<TriangleAlert size={16} />}
              tone="warn"
            >
              {sections.notReal.map((item) => (
                <WatchRow
                  key={item.id}
                  item={item}
                  product={productsById.get(item.id)}
                  meta={
                    item.raise ? `Raised to ${formatDisplay(item.raise.to)} before the drop` : 'Raised before the drop'
                  }
                />
              ))}
            </WatchSection>
          ) : null}

          {sections.smallerPack.length > 0 ? (
            <WatchSection
              id="smaller-pack"
              title="Smaller pack"
              count={sections.smallerPack.length}
              icon={<PackageMinus size={16} />}
              tone="warn"
            >
              {sections.smallerPack.map((item) => {
                const shrink = item.smallerPack!;
                return (
                  <WatchRow
                    key={item.id}
                    item={item}
                    product={productsById.get(item.id)}
                    shopOverride={shrink.shop}
                    meta={formatSmallerPackTip(shrink)}
                  />
                );
              })}
            </WatchSection>
          ) : null}
        </>
      )}

      {purchases.length > 0 ? <BoughtSection purchases={purchases} /> : null}

      {restock.length > 0 ? (
        <WatchSection
          id="restock"
          title="Restock"
          tip={
            <InfoTip label="About Restock">
              Based on how often you log buying it. Needs three purchases.
            </InfoTip>
          }
          count={restock.length}
          icon={<ShoppingBasket size={16} />}
          tone="info"
        >
          {restock.map((suggestion) => {
            const item = suggestion.productId ? itemsById.get(suggestion.productId) : undefined;
            const meta = <RestockMeta suggestion={suggestion} />;
            const badge = <RestockTag suggestion={suggestion} />;
            if (item) {
              return (
                <WatchRow
                  key={suggestion.key}
                  item={item}
                  product={productsById.get(item.id)}
                  meta={meta}
                  badge={badge}
                />
              );
            }
            return (
              <li key={suggestion.key} className="watch-row">
                <div className="watch-thumb" aria-hidden="true">
                  <ProductVisual source={null} name={suggestion.name} />
                </div>
                <div className="watch-row-main">
                  <span className="watch-item-name">{suggestion.name}</span>
                  <div className="watch-meta">
                    <span className="watch-meta-text">{meta}</span>
                  </div>
                </div>
                <div className="watch-row-end">{badge}</div>
              </li>
            );
          })}
        </WatchSection>
      ) : null}

      <details className="watch-all glass-surface">
        <summary className="watch-all-summary">
          <span>All items ({items.length})</span>
          <ChevronDown className="watch-all-chevron" size={16} aria-hidden="true" />
        </summary>

        {items.length === 0 ? (
          <p className="watch-all-empty">No tracked items yet.</p>
        ) : (
          <div className="watch-all-content">
            <div className="watch-all-table-wrap">
              <table className="watch-all-table" aria-label="All tracked items">
                <thead>
                  <tr>
                    <th scope="col">Item</th>
                    <th scope="col" className="is-num">
                      Now
                    </th>
                    <th scope="col" className="is-num">
                      Usual
                    </th>
                    <th scope="col" className="is-num">
                      Lowest ever
                    </th>
                    <th scope="col" className="is-num watch-col-position">
                      <span className="watch-th-with-tip">
                        <span>Price lately</span>
                        <InfoTip label="About Price lately">
                          Where today&apos;s price sits among the last 90 days of checks for this shop.
                        </InfoTip>
                      </span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => {
                    const product = productsById.get(item.id);
                    const lowDate = item.allTimeLow ? formatShortDate(item.allTimeLow.at) : '';
                    return (
                      <tr key={item.id}>
                        <th scope="row">
                          <div className="watch-table-item">
                            <div className="watch-thumb" aria-hidden="true">
                              <ProductVisual
                                source={product ? productThumb(product) : null}
                                name={product?.name ?? item.name}
                                category={product?.categoryName}
                              />
                            </div>
                            <div className="watch-table-item-text">
                              <Link className="watch-item-name" href={`/#p-${item.id}`}>
                                {item.name}
                              </Link>
                              {item.shop ? (
                                <span className="watch-shop">
                                  <RetailerLogo retailer={item.shop} url={item.url} />
                                  <span className="watch-shop-name">
                                    {shopDisplayName(item.shop, item.url) || item.shop}
                                  </span>
                                </span>
                              ) : null}
                              {item.woolworthsHalfPrice && isWoolworthsLink(item.shop, item.url) ? (
                                <WoolworthsHalfPriceHint cycle={item.woolworthsHalfPrice} />
                              ) : null}
                            </div>
                          </div>
                        </th>
                        <td className="is-num">
                          <span>{formatWatchPrice(item.price, formatDisplay)}</span>
                          {item.price !== null && isLinkPaused({ url: item.url, retailer: item.shop }) ? (
                            <div>
                              <PausedPriceNote retailerOrUrl={item.url} retailer={item.shop} />
                            </div>
                          ) : null}
                        </td>
                        <td className="is-num is-muted">{formatWatchPrice(item.usual, formatDisplay)}</td>
                        <td className="is-num">
                          {item.allTimeLow ? (
                            <span className="watch-low-cell">
                              <span>{formatDisplay(item.allTimeLow.price)}</span>
                              {lowDate ? (
                                <time className="watch-low-date" dateTime={item.allTimeLow.at}>
                                  {lowDate}
                                </time>
                              ) : null}
                            </span>
                          ) : (
                            <span className="is-muted">—</span>
                          )}
                        </td>
                        <td className="is-num watch-col-position">
                          {item.position ? (
                            <PositionTag position={item.position} />
                          ) : (
                            <span className="is-muted">–</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <ul className="watch-all-list">
              {items.map((item) => {
                const product = productsById.get(item.id);
                const lowDate = item.allTimeLow ? formatShortDate(item.allTimeLow.at) : '';
                return (
                  <li key={item.id} className="watch-all-row">
                    <div className="watch-thumb" aria-hidden="true">
                      <ProductVisual
                        source={product ? productThumb(product) : null}
                        name={product?.name ?? item.name}
                        category={product?.categoryName}
                      />
                    </div>
                    <div className="watch-all-row-main">
                      <div className="watch-all-row-top">
                        <Link className="watch-item-name" href={`/#p-${item.id}`}>
                          {item.name}
                        </Link>
                        <span className="watch-price">{formatWatchPrice(item.price, formatDisplay)}</span>
                      </div>
                      {item.price !== null && isLinkPaused({ url: item.url, retailer: item.shop }) ? (
                        <PausedPriceNote retailerOrUrl={item.url} retailer={item.shop} />
                      ) : null}
                      <div className="watch-all-row-meta">
                        <span>Usual {formatWatchPrice(item.usual, formatDisplay)}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          Lowest{' '}
                          {item.allTimeLow ? (
                            <>
                              {formatDisplay(item.allTimeLow.price)}
                              {lowDate ? (
                                <>
                                  {' '}
                                  (<time dateTime={item.allTimeLow.at}>{lowDate}</time>)
                                </>
                              ) : null}
                            </>
                          ) : (
                            '—'
                          )}
                        </span>
                        {item.position ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <PositionTag position={item.position} />
                          </>
                        ) : null}
                      </div>
                      {item.woolworthsHalfPrice && isWoolworthsLink(item.shop, item.url) ? (
                        <WoolworthsHalfPriceHint cycle={item.woolworthsHalfPrice} />
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </details>
    </div>
  );
}
