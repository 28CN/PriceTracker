import { Bookmark } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { after } from 'next/server';
import { cache } from 'react';

import CategoryList from '@/components/CategoryList';
import DashboardHero from '@/components/DashboardHero';
import DisplayMoney from '@/components/DisplayMoney';
import InfoTip from '@/components/InfoTip';
import PausedPriceNote from '@/components/PausedPriceNote';
import ProductVisual from '@/components/ProductVisual';
import RetailerLogo from '@/components/RetailerLogo';
import TripStops from '@/components/TripStops';
import { headlineText } from '@/lib/cardState';
import { loadCollectionMarks, type CollectionMark } from '@/lib/collection';
import { formatLastSeen, formatMoney } from '@/lib/format';
import { isLinkPaused } from '@/lib/pausedShops';
import { productThumb } from '@/lib/productImage';
import { groupProductsByCategory } from '@/lib/productSort';
import { fetchProducts } from '@/lib/queries';
import { hashShareToken, isShareTokenShape, shouldTouchLastViewed } from '@/lib/shareLink';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import {
  buildSharedTrips,
  buildWantedCollection,
  parsePartnerTab,
  type PartnerTab,
  type WantedEntry
} from '@/lib/tripRun';
import { loadActiveTripRuns } from '@/lib/tripRunData';
import type { ProductView } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

type PageProps = {
  params: Promise<{ token: string }>;
  searchParams?: Promise<{ tab?: string | string[] }>;
};

type ShareLinkRow = {
  id: string;
  owner_id: string;
  last_viewed_at: string | null;
};

type OwnerProfile = {
  display_name: string | null;
  username: string;
  bio: string | null;
};

const findLiveShareLink = cache(async (token: string): Promise<ShareLinkRow | null> => {
  if (!isShareTokenShape(token)) return null;
  const admin = createAdminSupabaseClient();
  const { data, error } = await admin
    .from('share_links')
    .select('id, owner_id, last_viewed_at')
    .eq('token_hash', hashShareToken(token))
    .is('revoked_at', null)
    .maybeSingle();
  if (error) {
    console.error('[share link] could not look up link:', error.message);
    return null;
  }
  const row = data as ShareLinkRow | null;
  return row?.owner_id ? row : null;
});

function tabHref(token: string, tab: PartnerTab): string {
  return tab === 'list' ? `/s/${token}` : `/s/${token}?tab=${tab}`;
}

function WantedRow({ entry, token }: { entry: WantedEntry; token: string }) {
  const { mark, product, decision, freshPrice, displayPrice, isStale, staleAt, shop, shopUrl, perCar, belowGoal } =
    entry;
  const staleLabel = isStale ? formatLastSeen(staleAt) : '';
  const pausedShop = isLinkPaused({ url: shopUrl, retailer: shop });

  return (
    <li className="watch-row">
      <div className="watch-thumb" aria-hidden="true">
        <ProductVisual
          source={productThumb(product, null, { direct: true })}
          name={product.name}
          category={product.categoryName}
        />
      </div>

      <div className="watch-row-main">
        <Link className="watch-item-name" href={`/s/${token}#p-${product.id}`}>
          {product.name}
        </Link>

        <div className="watch-meta">
          {shop ? (
            <span className="watch-shop">
              <RetailerLogo retailer={shop} url={shopUrl ?? undefined} />
              <span className="watch-shop-name">{shop}</span>
            </span>
          ) : null}
          {belowGoal ? <span className="watch-tag is-success">Below goal</span> : null}
          {mark.note ? (
            <>
              {shop || belowGoal ? (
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
            <span className="watch-price">
              <DisplayMoney value={freshPrice} />
            </span>
            {pausedShop ? <PausedPriceNote retailerOrUrl={shopUrl} retailer={shop} /> : null}
          </>
        ) : isStale && displayPrice !== null ? (
          <>
            <span className="watch-price collection-price-stale">
              <DisplayMoney value={displayPrice} />
            </span>
            {pausedShop ? (
              <PausedPriceNote retailerOrUrl={shopUrl} retailer={shop} />
            ) : staleLabel ? (
              <span className="collection-last-seen">
                Last seen <time dateTime={staleAt ?? undefined}>{staleLabel}</time>
              </span>
            ) : null}
          </>
        ) : (
          <span className="watch-price collection-price-muted">
            {headlineText(decision.headline, formatMoney)}
          </span>
        )}
        {perCar !== null ? (
          <span className="collection-per-car">
            <DisplayMoney value={perCar} /> per car
          </span>
        ) : null}
      </div>
    </li>
  );
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { token } = await params;
  const shareLink = await findLiveShareLink(token);
  if (!shareLink) notFound();
  return {
    title: 'Shared list · PriceTracker',
    robots: { index: false, follow: false }
  };
}

export default async function SharedListPage({ params, searchParams }: PageProps) {
  const { token } = await params;
  const shareLink = await findLiveShareLink(token);
  if (!shareLink) notFound();

  const resolvedSearch = searchParams ? await searchParams : undefined;
  const tab = parsePartnerTab(resolvedSearch?.tab);

  const admin = createAdminSupabaseClient();
  if (shouldTouchLastViewed(shareLink.last_viewed_at)) {
    after(async () => {
      try {
        await admin
          .from('share_links')
          .update({ last_viewed_at: new Date().toISOString() })
          .eq('id', shareLink.id)
          .is('revoked_at', null);
      } catch {
        // Best-effort timestamp update; ignore errors.
      }
    });
  }

  const [profileResult, products, activeRuns, collectionMarks] = await Promise.all([
    admin
      .from('profiles')
      .select('display_name, username, bio')
      .eq('id', shareLink.owner_id)
      .maybeSingle(),
    fetchProducts(admin, shareLink.owner_id).catch(() => {
      console.error('[share link] could not load products');
      return [] as ProductView[];
    }),
    loadActiveTripRuns(admin, shareLink.owner_id),
    loadCollectionMarks(admin, shareLink.owner_id).catch(() => [] as CollectionMark[])
  ]);

  const profile = profileResult.data as OwnerProfile | null;
  const name = profile?.display_name || profile?.username || '';
  const groups = groupProductsByCategory(products);
  const sharedTrips = buildSharedTrips(activeRuns, products);
  const tripItemCount = sharedTrips.reduce((sum, entry) => sum + entry.summary.rows.length, 0);
  const wanted = buildWantedCollection(products, collectionMarks);
  const wantedCount = wanted.entries.length;

  return (
    <main className="partner-page">
      <DashboardHero
        products={products}
        accountHref={null}
        title={name ? `${name}'s tracked prices` : 'Tracked prices'}
        directImages
      />
      {profile?.bio ? <p className="public-profile-bio">{profile.bio}</p> : null}

      <div className="partner-tabs-bar">
        <nav className="compare-views" aria-label="Shared views">
          <Link
            href={tabHref(token, 'list')}
            className={`compare-view${tab === 'list' ? ' is-active' : ''}`}
            aria-current={tab === 'list' ? 'page' : undefined}
          >
            List
          </Link>
          <Link
            href={tabHref(token, 'trip')}
            className={`compare-view${tab === 'trip' ? ' is-active' : ''}`}
            aria-current={tab === 'trip' ? 'page' : undefined}
          >
            This trip{tripItemCount > 0 ? ` (${tripItemCount})` : ''}
          </Link>
          <Link
            href={tabHref(token, 'wanted')}
            className={`compare-view${tab === 'wanted' ? ' is-active' : ''}`}
            aria-current={tab === 'wanted' ? 'page' : undefined}
          >
            Wanted{wantedCount > 0 ? ` (${wantedCount})` : ''}
          </Link>
        </nav>
        <InfoTip label="About this shared view">
          Shared by the list owner. You can look, not make changes.
        </InfoTip>
      </div>

      {tab === 'trip' ? (
        sharedTrips.length > 0 ? (
          <div className="partner-trips">
            {sharedTrips.map((section) => {
              const updatedLabel = formatLastSeen(section.run.updatedAt);
              return (
                <section
                  key={section.run.id}
                  className="partner-trip-group"
                  aria-labelledby={`partner-trip-${section.group.key}`}
                >
                  <header className="partner-trip-head">
                    <h2 id={`partner-trip-${section.group.key}`}>{section.group.name}</h2>
                    {updatedLabel ? (
                      <span className="partner-trip-updated">
                        Updated{' '}
                        <time dateTime={section.run.updatedAt}>{updatedLabel}</time>
                      </span>
                    ) : null}
                  </header>
                  <div className="trip-plan">
                    <TripStops
                      summary={section.summary}
                      plan={section.plan}
                      itemHrefBase={`/s/${token}#p-`}
                      checkedByProduct={section.checkedByProduct}
                      directImages
                    />
                  </div>
                </section>
              );
            })}
          </div>
        ) : (
          <div className="card empty">
            <h2>No weekend trip saved</h2>
            <p className="hint">Items picked in Plan my trip will show up here.</p>
          </div>
        )
      ) : tab === 'wanted' ? (
        wanted.entries.length > 0 ? (
          <div className="watch-body">
            <dl className="collection-summary glass-surface" aria-label="Wanted summary">
              <div>
                <dt>Wanted</dt>
                <dd>
                  {wanted.summary.wanted} {wanted.summary.wanted === 1 ? 'item' : 'items'}
                </dd>
              </div>
              {wanted.summary.costToComplete > 0 ? (
                <div>
                  <dt>Cost to complete</dt>
                  <dd>
                    <DisplayMoney value={wanted.summary.costToComplete} />
                  </dd>
                </div>
              ) : null}
            </dl>

            <section
              className="watch-section glass-surface"
              id="wanted"
              aria-labelledby="partner-wanted-heading"
            >
              <header className="watch-section-head">
                <div className="watch-section-heading">
                  <h2 id="partner-wanted-heading" className="watch-section-title">
                    <span className="watch-section-icon is-brand" aria-hidden="true">
                      <Bookmark size={16} />
                    </span>
                    <span>Wanted</span>
                  </h2>
                </div>
                <span className="watch-count">{wanted.entries.length}</span>
              </header>
              <div className="watch-calendar">
                {wanted.groups.map((group) => (
                  <div key={group.brand} className="watch-calendar-week">
                    <h3 className="watch-calendar-week-label">{group.brand}</h3>
                    <ul className="watch-list">
                      {group.items.map((entry) => (
                        <WantedRow key={entry.product.id} entry={entry} token={token} />
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </section>
          </div>
        ) : (
          <div className="card empty">
            <h2>No wanted items yet</h2>
            <p className="hint">Items marked Wanted in Collection will show up here.</p>
          </div>
        )
      ) : products.length > 0 ? (
        <CategoryList groups={groups} savedLayout={null} readOnly directImages />
      ) : (
        <div className="card empty">
          <h2>No tracked products yet</h2>
          <p className="hint">Nothing on this list yet.</p>
        </div>
      )}
    </main>
  );
}
