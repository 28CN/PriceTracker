import {
  BadgeDollarSign,
  Clock,
  PackageCheck,
  Sparkles,
  TrendingDown
} from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import DisplayMoney from '@/components/DisplayMoney';
import PipArt from '@/components/PipArt';
import ProductVisual from '@/components/ProductVisual';
import RetailerLogo from '@/components/RetailerLogo';
import {
  countActivityByKind,
  filterActivity,
  groupActivityByDay,
  shouldShowFindSeries,
  type ActivityEntry,
  type ActivityFilter,
  type ActivityKind
} from '@/lib/activity';
import { productThumb } from '@/lib/productImage';
import type { ProductView } from '@/lib/types';

const KIND_TAG: Record<ActivityKind, { label: string; tone: string }> = {
  drop: { label: 'Price drop', tone: 'is-success' },
  goal: { label: 'Goal reached', tone: 'is-brand' },
  find: { label: 'New find', tone: 'is-brand' },
  restock: { label: 'Back in stock', tone: 'is-info' }
};

function dropPctBadge(entry: ActivityEntry): ReactNode {
  if (entry.kind !== 'drop' || entry.price === undefined || entry.was === undefined || entry.was <= 0) {
    return null;
  }
  const pct = Math.round(((entry.was - entry.price) / entry.was) * 100);
  if (pct <= 0) return null;
  return <span className="watch-pct is-down">{`−${pct}%`}</span>;
}

function ActivityRow({
  entry,
  product
}: {
  entry: ActivityEntry;
  product?: ProductView;
}) {
  const tag = KIND_TAG[entry.kind];
  const shopName = entry.shop ?? product?.lowestRetailer ?? null;
  const detailText = entry.detail.trim();
  const showDetail =
    entry.kind === 'drop' || entry.kind === 'goal'
      ? Boolean(detailText)
      : entry.kind === 'find'
        ? shouldShowFindSeries(entry.title, detailText, shopName)
        : false;

  return (
    <li className="watch-row">
      <div className="watch-thumb" aria-hidden="true">
        <ProductVisual
          source={product ? productThumb(product) : null}
          name={product?.name ?? entry.title}
          category={product?.categoryName}
          shop={shopName}
          shopUrl={entry.url}
        />
      </div>

      <div className="watch-row-main">
        {entry.productId ? (
          <Link className="watch-item-name" href={`/#p-${entry.productId}`} title={entry.title}>
            {entry.title}
          </Link>
        ) : entry.url ? (
          <a
            className="watch-item-name"
            href={entry.url}
            target="_blank"
            rel="noopener noreferrer"
            title={entry.title}
          >
            {entry.title}
          </a>
        ) : (
          <span className="watch-item-name" title={entry.title}>
            {entry.title}
          </span>
        )}

        <div className="watch-meta">
          <span className={`watch-tag ${tag.tone}`}>{tag.label}</span>
          {shopName ? (
            <span className="watch-shop">
              <RetailerLogo retailer={shopName} url={entry.url} />
              <span className="watch-shop-name">{shopName}</span>
            </span>
          ) : null}
          {showDetail ? (
            <>
              {shopName ? (
                <span className="watch-meta-sep" aria-hidden="true">
                  ·
                </span>
              ) : null}
              <span className="watch-meta-text">
                {entry.kind === 'drop' && entry.was !== undefined && entry.price !== undefined ? (
                  <>
                    <DisplayMoney value={entry.was} /> → <DisplayMoney value={entry.price} />
                  </>
                ) : (
                  detailText
                )}
              </span>
            </>
          ) : null}
        </div>
      </div>

      {entry.price !== undefined ? (
        <div className="watch-row-end">
          <span className="watch-price">
            <DisplayMoney value={entry.price} />
          </span>
          {dropPctBadge(entry)}
        </div>
      ) : (
        <div className="watch-row-end" aria-hidden="true" />
      )}
    </li>
  );
}

export default function ActivityFeed({
  entries,
  products,
  activeKind,
  now = new Date()
}: {
  entries: readonly ActivityEntry[];
  products: readonly ProductView[];
  activeKind: ActivityFilter;
  now?: Date;
}) {
  const counts = countActivityByKind(entries);
  const visible = filterActivity(entries, activeKind);
  const groups = groupActivityByDay(visible, now);
  const productsById = new Map(products.map((product) => [product.id, product]));

  const chips: Array<{
    kind: ActivityFilter;
    href: string;
    label: string;
    count: number;
    tone: 'neutral' | 'success' | 'brand' | 'info';
    icon: ReactNode;
  }> = [
    {
      kind: 'all',
      href: '/activity',
      label: 'All',
      count: counts.all,
      tone: 'neutral',
      icon: <Clock size={14} aria-hidden="true" />
    },
    {
      kind: 'drop',
      href: '/activity?kind=drop',
      label: 'Drops',
      count: counts.drop,
      tone: 'success',
      icon: <TrendingDown size={14} aria-hidden="true" />
    },
    {
      kind: 'goal',
      href: '/activity?kind=goal',
      label: 'Goals',
      count: counts.goal,
      tone: 'brand',
      icon: <BadgeDollarSign size={14} aria-hidden="true" />
    },
    {
      kind: 'find',
      href: '/activity?kind=find',
      label: 'Finds',
      count: counts.find,
      tone: 'brand',
      icon: <Sparkles size={14} aria-hidden="true" />
    },
    {
      kind: 'restock',
      href: '/activity?kind=restock',
      label: 'Back in stock',
      count: counts.restock,
      tone: 'info',
      icon: <PackageCheck size={14} aria-hidden="true" />
    }
  ];

  return (
    <div className="watch-body activity-feed">
      <nav className="watch-chips" aria-label="Filter activity">
        {chips.map((chip) => {
          const selected = activeKind === chip.kind;
          const toneClass = chip.tone === 'neutral' ? '' : ` is-${chip.tone}`;
          return (
            <Link
              key={chip.kind}
              href={chip.href}
              className={`watch-chip${toneClass}${selected ? ' is-active' : ''}`}
              aria-current={selected ? 'page' : undefined}
            >
              <span className="watch-chip-icon" aria-hidden="true">
                {chip.icon}
              </span>
              <span>{chip.label}</span>
              <span className="watch-chip-count">{chip.count}</span>
            </Link>
          );
        })}
      </nav>

      {groups.length === 0 ? (
        <section className="watch-empty glass-surface empty-with-art spot-activity">
          <div className="empty-art-copy">
            <p>Nothing new in the last 30 days.</p>
          </div>
          <PipArt scene="pip-activity-caught-up" height={164} className="pip-art-spot" />
        </section>
      ) : (
        groups.map((group) => {
          const headingId = `activity-day-${group.day}`;
          return (
            <section
              key={group.day}
              className="watch-section glass-surface"
              aria-labelledby={headingId}
            >
              <header className="watch-section-head">
                <div className="watch-section-heading">
                  <h2 id={headingId} className="watch-section-title">
                    <time dateTime={group.day}>{group.label}</time>
                  </h2>
                </div>
                <span className="watch-count">{group.entries.length}</span>
              </header>

              <ul className="watch-list">
                {group.entries.map((entry) => (
                  <ActivityRow
                    key={entry.id}
                    entry={entry}
                    product={entry.productId ? productsById.get(entry.productId) : undefined}
                  />
                ))}
              </ul>
            </section>
          );
        })
      )}
    </div>
  );
}
