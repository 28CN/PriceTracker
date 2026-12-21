import { Bookmark, CheckCircle2 } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';

import DisplayMoney from '@/components/DisplayMoney';
import InfoTip from '@/components/InfoTip';
import PausedPriceNote from '@/components/PausedPriceNote';
import ProductVisual from '@/components/ProductVisual';
import RetailerLogo from '@/components/RetailerLogo';
import { requireViewer } from '@/lib/auth';
import { headlineText, resolveCardPrice, type CardPriceDecision } from '@/lib/cardState';
import {
  extraCaseWaveTags,
  groupByCase,
  parseCaseWave,
  resolveCaseGroup,
  type CaseGroupKey
} from '@/lib/caseWave';
import {
  brandOf,
  COLLECTION_BRANDS,
  loadCollectionMarks,
  parseCarCount,
  pricePerCar,
  summariseCollection,
  type CollectionBrand,
  type CollectionMark
} from '@/lib/collection';
import { formatLastSeen, formatMoney } from '@/lib/format';
import PipArt from '@/components/PipArt';
import { isLinkPaused } from '@/lib/pausedShops';
import { productThumb } from '@/lib/productImage';
import { fetchProducts } from '@/lib/queries';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { LinkView, ProductView } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

export const metadata: Metadata = {
  title: 'Collection · PriceTracker',
  robots: { index: false, follow: false }
};

type CollectionEntry = {
  mark: CollectionMark;
  product: ProductView;
  brand: CollectionBrand;
  caseGroup: CaseGroupKey | null;
  extraTags: string[];
  decision: CardPriceDecision<LinkView>;
  freshPrice: number | null;
  displayPrice: number | null;
  isStale: boolean;
  staleAt: string | null;
  shop: string | null;
  shopUrl: string | null;
  perCar: number | null;
  belowGoal: boolean;
};

function groupByBrand(entries: CollectionEntry[]): Array<{ brand: CollectionBrand; items: CollectionEntry[] }> {
  const byBrand = new Map<CollectionBrand, CollectionEntry[]>();
  for (const entry of entries) {
    const list = byBrand.get(entry.brand);
    if (list) list.push(entry);
    else byBrand.set(entry.brand, [entry]);
  }
  const result: Array<{ brand: CollectionBrand; items: CollectionEntry[] }> = [];
  for (const brand of COLLECTION_BRANDS) {
    const items = byBrand.get(brand);
    if (!items || items.length === 0) continue;
    items.sort((a, b) => a.product.name.localeCompare(b.product.name));
    result.push({ brand, items });
  }
  return result;
}

function CollectionRow({ entry }: { entry: CollectionEntry }) {
  const {
    mark,
    product,
    extraTags,
    decision,
    freshPrice,
    displayPrice,
    isStale,
    staleAt,
    shop,
    shopUrl,
    perCar,
    belowGoal
  } = entry;
  const staleLabel = isStale ? formatLastSeen(staleAt) : '';
  const pausedShop = isLinkPaused({ url: shopUrl, retailer: shop });

  return (
    <li className="watch-row">
      <div className="watch-thumb" aria-hidden="true">
        <ProductVisual
          source={productThumb(product)}
          name={product.name}
          category={product.categoryName}
        />
      </div>

      <div className="watch-row-main">
        <Link className="watch-item-name" href={`/#p-${product.id}`}>
          {product.name}
        </Link>

        <div className="watch-meta collection-meta">
          {shop ? (
            <span className="watch-shop">
              <RetailerLogo retailer={shop} url={shopUrl ?? undefined} />
              <span className="watch-shop-name">{shop}</span>
            </span>
          ) : null}
          {belowGoal ? <span className="watch-tag is-success">Below goal</span> : null}
          {mark.status === 'owned' ? <span className="watch-tag is-neutral">Qty {mark.quantity}</span> : null}
          {extraTags.map((tag) => (
            <span key={tag} className="watch-tag is-neutral">
              {tag}
            </span>
          ))}
          {mark.note ? (
            <>
              {shop || belowGoal || mark.status === 'owned' || extraTags.length > 0 ? (
                <span className="watch-meta-sep" aria-hidden="true">
                  ·
                </span>
              ) : null}
              <span className="watch-meta-text">{mark.note}</span>
            </>
          ) : null}
        </div>
      </div>

      <div className="watch-row-end">
        {freshPrice !== null ? (
          <>
            <span className="watch-price"><DisplayMoney value={freshPrice} /></span>
            {pausedShop ? <PausedPriceNote retailerOrUrl={shopUrl} retailer={shop} /> : null}
          </>
        ) : isStale && displayPrice !== null ? (
          <>
            <span className="watch-price collection-price-stale"><DisplayMoney value={displayPrice} /></span>
            {pausedShop ? (
              <PausedPriceNote retailerOrUrl={shopUrl} retailer={shop} />
            ) : staleLabel ? (
              <span className="collection-last-seen">
                Last seen <time dateTime={staleAt ?? undefined}>{staleLabel}</time>
              </span>
            ) : null}
          </>
        ) : (
          <span className="watch-price collection-price-muted">{headlineText(decision.headline, formatMoney)}</span>
        )}
        {perCar !== null ? <span className="collection-per-car"><DisplayMoney value={perCar} /> per car</span> : null}
      </div>
    </li>
  );
}

function CollectionSection({
  id,
  title,
  count,
  icon,
  tone,
  entries
}: {
  id: string;
  title: string;
  count: number;
  icon: ReactNode;
  tone: 'brand' | 'success';
  entries: CollectionEntry[];
}) {
  const headingId = `collection-heading-${id}`;
  const groups = groupByBrand(entries);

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
        </div>
        <span className="watch-count">{count}</span>
      </header>
      <div className="watch-calendar">
        {groups.map((group) => {
          const caseSubgroups = groupByCase(group.items, (entry) => entry.caseGroup);
          return (
            <div key={group.brand} className="watch-calendar-week">
              <h3 className="watch-calendar-week-label">{group.brand}</h3>
              {caseSubgroups ? (
                <div className="collection-case-groups">
                  {caseSubgroups.map((subgroup) => (
                    <div key={subgroup.key} className="collection-case-group">
                      <h4 className="collection-case-label">
                        <span className={subgroup.isDetected ? 'watch-tag is-brand' : 'watch-tag is-neutral'}>
                          {subgroup.label}
                        </span>
                        <span
                          className="collection-case-count"
                          aria-label={`${subgroup.items.length} ${subgroup.items.length === 1 ? 'item' : 'items'}`}
                        >
                          {subgroup.items.length}
                        </span>
                      </h4>
                      <ul className="watch-list">
                        {subgroup.items.map((entry) => (
                          <CollectionRow key={entry.product.id} entry={entry} />
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              ) : (
                <ul className="watch-list">
                  {group.items.map((entry) => (
                    <CollectionRow key={entry.product.id} entry={entry} />
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default async function CollectionPage() {
  const viewer = await requireViewer('/collection');

  if (viewer.isDemo) {
    return (
      <main className="watch-page">
        <header className="watch-head">
          <h1 className="watch-title">
            Collection
            <InfoTip label="About Collection">
              Mark items you own or want, group them by brand and case or wave, and see price per car.
            </InfoTip>
          </h1>
        </header>

        <section className="watch-empty glass-surface empty-with-art spot-collection">
          <PipArt scene="pip-collector-car" height={184} className="pip-art-spot" />
          <div className="empty-art-copy">
            <p>The example list cannot be changed. Create your own list to mark items Owned or Wanted.</p>
            <div className="collection-empty-actions">
              <Link className="button primary" href="/register">
                Make my own list
              </Link>
            </div>
          </div>
        </section>
      </main>
    );
  }

  const supabase = await createServerSupabaseClient();
  let products: ProductView[] = [];
  let marks: CollectionMark[] = [];
  let loadError = false;

  try {
    [products, marks] = await Promise.all([
      fetchProducts(supabase, viewer.id),
      loadCollectionMarks(supabase, viewer.id)
    ]);
  } catch {
    loadError = true;
  }

  const productsById = new Map(products.map((product) => [product.id, product]));
  const entries: CollectionEntry[] = [];

  for (const mark of marks) {
    const product = productsById.get(mark.productId);
    if (!product) continue;

    const decision = resolveCardPrice({
      links: product.links,
      checkState: product.checkState
    });
    const freshPrice = decision.cheapestFreshLink?.latestPrice ?? null;
    const isStale = freshPrice === null && decision.headline.kind === 'stale';
    const displayPrice =
      freshPrice !== null ? freshPrice : decision.headline.kind === 'stale' ? decision.headline.price : null;
    const staleAt = decision.headline.kind === 'stale' ? decision.headline.lastSeenAt : null;
    const shop = decision.cheapestFreshLink?.retailer ?? decision.headlineLink?.retailer ?? null;
    const shopUrl = decision.cheapestFreshLink?.url ?? decision.headlineLink?.url ?? null;
    const detected = parseCaseWave(product.name);
    const caseGroup = resolveCaseGroup(product.name, mark.note);
    const extraTags = extraCaseWaveTags(detected, caseGroup, mark.note);
    const carCount = detected.packCount ?? parseCarCount(product.name);
    const perCar =
      pricePerCar(displayPrice, product.name) ??
      (carCount !== null &&
      carCount > 1 &&
      displayPrice !== null &&
      Number.isFinite(displayPrice) &&
      displayPrice >= 0
        ? Math.round((displayPrice / carCount) * 100) / 100
        : null);
    const belowGoal =
      freshPrice !== null && product.targetPrice !== null && freshPrice <= product.targetPrice;

    entries.push({
      mark,
      product,
      brand: brandOf(product.name),
      caseGroup,
      extraTags,
      decision,
      freshPrice,
      displayPrice,
      isStale,
      staleAt,
      shop,
      shopUrl,
      perCar,
      belowGoal
    });
  }

  const wanted = entries.filter((entry) => entry.mark.status === 'wanted');
  const owned = entries.filter((entry) => entry.mark.status === 'owned');
  const summary = summariseCollection(
    entries.map((entry) => ({
      status: entry.mark.status,
      quantity: entry.mark.quantity,
      bestPrice: entry.freshPrice
    }))
  );

  return (
    <main className="watch-page">
      <header className="watch-head">
        <h1 className="watch-title">
          Collection
          <InfoTip label="About Collection">
            Mark items you own or want, group them by brand and case or wave, and see price per car.
          </InfoTip>
        </h1>
      </header>

      {loadError ? (
        <div className="alert" role="alert">
          Could not load your collection. Try again.
        </div>
      ) : entries.length === 0 ? (
        <section className="watch-empty glass-surface empty-with-art spot-collection">
          <PipArt scene="pip-collector-car" height={184} className="pip-art-spot" />
          <div className="empty-art-copy">
            <p>Nothing marked yet. Open any item on your list and choose Owned or Wanted.</p>
            <div className="collection-empty-actions">
              <Link className="button primary" href="/">
                Go to your list
              </Link>
            </div>
          </div>
        </section>
      ) : (
        <div className="watch-body">
          <dl className="collection-summary glass-surface" aria-label="Collection summary">
            <div>
              <dt>Owned</dt>
              <dd>
                {summary.owned} {summary.owned === 1 ? 'car' : 'cars'}
              </dd>
            </div>
            <div>
              <dt>Wanted</dt>
              <dd>
                {summary.wanted} {summary.wanted === 1 ? 'item' : 'items'}
              </dd>
            </div>
            <div>
              <dt>Cost to complete</dt>
              <dd><DisplayMoney value={summary.costToComplete} /></dd>
            </div>
          </dl>

          {wanted.length > 0 && owned.length > 0 ? (
            <nav className="watch-chips" aria-label="Jump to section">
              <a href="#wanted" className="watch-chip is-brand">
                <span className="watch-chip-icon" aria-hidden="true">
                  <Bookmark size={14} />
                </span>
                <span>Wanted</span>
                <span className="watch-chip-count">{wanted.length}</span>
              </a>
              <a href="#owned" className="watch-chip is-success">
                <span className="watch-chip-icon" aria-hidden="true">
                  <CheckCircle2 size={14} />
                </span>
                <span>Owned</span>
                <span className="watch-chip-count">{owned.length}</span>
              </a>
            </nav>
          ) : null}

          {wanted.length > 0 ? (
            <CollectionSection
              id="wanted"
              title="Wanted"
              count={wanted.length}
              icon={<Bookmark size={16} />}
              tone="brand"
              entries={wanted}
            />
          ) : null}

          {owned.length > 0 ? (
            <CollectionSection
              id="owned"
              title="Owned"
              count={owned.length}
              icon={<CheckCircle2 size={16} />}
              tone="success"
              entries={owned}
            />
          ) : null}
        </div>
      )}
    </main>
  );
}
