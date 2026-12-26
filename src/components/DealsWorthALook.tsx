'use client';

import { ArrowRight, Clock, ExternalLink, Heart, Star, Tag, ThumbsUp } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';

import DisplayMoney from '@/components/DisplayMoney';
import InfoTip from '@/components/InfoTip';
import PipArt from '@/components/PipArt';
import RetailerLogo from '@/components/RetailerLogo';
import type {
  DealsWorthALookResult,
  WorthDealItem,
  WorthReason
} from '@/lib/dealsWorthALook';

import styles from './DealsWorthALook.module.css';

type Scope = 'shops' | 'all' | 'online';

function DealThumb({ src }: { src: string | null }) {
  const [failed, setFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth === 0) setFailed(true);
  }, []);

  return (
    <span className={styles.thumb} aria-hidden="true">
      {src && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element -- saved deal thumbnail, fixed box, lazy
        <img
          ref={imgRef}
          src={src}
          alt=""
          width={48}
          height={48}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      ) : (
        <Tag size={18} aria-hidden="true" />
      )}
    </span>
  );
}

function reasonClass(kind: WorthReason['kind']): string {
  switch (kind) {
    case 'below_goal':
    case 'below_usual':
    case 'saving':
      return styles.pillSuccess;
    case 'list_item':
    case 'brand':
      return styles.pillBrand;
    case 'ends_soon':
      return styles.pillWarn;
    case 'popular':
      return styles.pillInfo;
    default:
      return styles.pillMuted;
  }
}

function DealRowItem({ item }: { item: WorthDealItem }) {
  const timing = item.endsSoon && item.timeLeft ? item.timeLeft : item.posted;
  const compareText = item.saving?.was
    ? `was ${item.saving.was}`
    : null;

  return (
    <li className={styles.row}>
      <DealThumb src={item.image} />

      <div className={styles.rowMain}>
        <a
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          className={styles.rowTitle}
        >
          <span>{item.title}</span>
          <ExternalLink size={12} className={styles.extIcon} aria-hidden="true" />
          <span className="sr-only"> (opens saved deal in new tab)</span>
        </a>

        <div className={styles.metaRow}>
          <span className={styles.shopBadge}>
            <RetailerLogo retailer={item.shopName} url={`https://www.${item.shopDomain}`} />
            <span>{item.shopName}</span>
          </span>
          {timing ? (
            <>
              <span className={styles.sep} aria-hidden="true">
                ·
              </span>
              <span>{timing}</span>
            </>
          ) : null}
        </div>

        {item.reasons.length > 0 ? (
          <div className={styles.reasons}>
            {item.reasons.map((reason, index) => (
              <span
                key={`${reason.kind}-${index}`}
                className={`${styles.pill} ${reasonClass(reason.kind)}`}
              >
                {reason.label}
              </span>
            ))}
          </div>
        ) : null}

        {item.match?.kind === 'item' || item.elsewhere || item.usualPrice !== null ? (
          <div className={styles.extraLine}>
            {item.usualPrice !== null ? (
              <span>
                Your usual <DisplayMoney value={item.usualPrice} />
              </span>
            ) : null}
            {item.elsewhere ? (
              <span>
                Also tracked at {item.elsewhere.shop} (<DisplayMoney value={item.elsewhere.price} />)
              </span>
            ) : null}
            {item.match?.kind === 'item' ? (
              <Link href={`/#p-${item.match.productId}`} className={styles.chartLink}>
                <span>Check chart</span>
                <ArrowRight size={12} aria-hidden="true" />
              </Link>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className={styles.rowEnd}>
        {item.price ? <span className={styles.price}>{item.price}</span> : null}
        {compareText ? <span className={styles.was}>{compareText}</span> : null}
        {item.savingPct !== null && item.savingPct > 0 ? (
          <span className={styles.saveBadge}>−{item.savingPct}%</span>
        ) : null}
        {item.votes > 0 ? (
          <span className={styles.votes} aria-label={`${item.votes} community votes`}>
            <ThumbsUp size={11} aria-hidden="true" />
            <span>{item.votes}</span>
          </span>
        ) : null}
      </div>
    </li>
  );
}

function matchesScope(item: WorthDealItem, scope: Scope): boolean {
  if (scope === 'all') return true;
  return item.tab === scope;
}

export default function DealsWorthALook({
  view,
  updated
}: {
  view: DealsWorthALookResult;
  updated: { at: string; label: string; exact: string } | null;
}) {
  const defaultScope: Scope =
    view.forYourList.some((item) => item.tab === 'shops') ||
    view.standoutShops.length > 0 ||
    view.endingSoon.some((item) => item.tab === 'shops')
      ? 'shops'
      : 'all';

  const [scope, setScope] = useState<Scope>(defaultScope);
  const [selectedShop, setSelectedShop] = useState<string | null>(null);

  const scopedForList = useMemo(
    () => view.forYourList.filter((item) => matchesScope(item, scope)),
    [view.forYourList, scope]
  );

  const scopedStandout = useMemo(() => {
    if (scope === 'shops') return view.standoutShops;
    if (scope === 'online') return view.standoutOnline;
    return [...view.standoutShops, ...view.standoutOnline];
  }, [view.standoutShops, view.standoutOnline, scope]);

  const scopedEndingSoon = useMemo(
    () => view.endingSoon.filter((item) => matchesScope(item, scope)),
    [view.endingSoon, scope]
  );

  const availableShops = useMemo(() => {
    const map = new Map<string, { key: string; name: string; domain: string; count: number }>();
    for (const item of [...scopedForList, ...scopedStandout, ...scopedEndingSoon]) {
      const existing = map.get(item.shop);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(item.shop, {
          key: item.shop,
          name: item.shopName,
          domain: item.shopDomain,
          count: 1
        });
      }
    }
    return [...map.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [scopedForList, scopedStandout, scopedEndingSoon]);

  const activeShopFilter =
    selectedShop && availableShops.some((shop) => shop.key === selectedShop)
      ? selectedShop
      : null;

  const filterByShop = (items: readonly WorthDealItem[]) =>
    activeShopFilter ? items.filter((item) => item.shop === activeShopFilter) : items;

  const forYourList = filterByShop(scopedForList);
  const standout = filterByShop(scopedStandout);
  const endingSoon = filterByShop(scopedEndingSoon);

  const shownCount = forYourList.length + standout.length + endingSoon.length;
  const hasAnyOnline =
    view.standoutOnline.length > 0 ||
    view.forYourList.some((item) => item.tab === 'online') ||
    view.endingSoon.some((item) => item.tab === 'online');

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <div className={styles.titleRow}>
          <span className={styles.titleIcon} aria-hidden="true">
            <Star size={20} strokeWidth={1.9} />
          </span>
          <h1 className={styles.title}>
            Deals worth a look
            <InfoTip label="About Deals worth a look">
              A quiet shortlist from saved deals: matches for your list, verified savings at active
              shops, and high-signal deals ending within 48 hours. Paused shops and muted brands are
              left out.
            </InfoTip>
          </h1>
        </div>
        {updated ? (
          <span className={styles.updated} title={updated.exact}>
            Saved deals updated {updated.label}
          </span>
        ) : null}
      </header>

      <div className={styles.controls}>
        <div className={styles.scopeRow}>
          <div className={styles.segmented} role="group" aria-label="Shop scope">
            <button
              type="button"
              className={`${styles.segBtn}${scope === 'shops' ? ` ${styles.segBtnActive}` : ''}`}
              aria-pressed={scope === 'shops'}
              onClick={() => {
                setScope('shops');
                setSelectedShop(null);
              }}
            >
              Shops we check
            </button>
            <button
              type="button"
              className={`${styles.segBtn}${scope === 'all' ? ` ${styles.segBtnActive}` : ''}`}
              aria-pressed={scope === 'all'}
              onClick={() => {
                setScope('all');
                setSelectedShop(null);
              }}
            >
              All active
            </button>
            {hasAnyOnline ? (
              <button
                type="button"
                className={`${styles.segBtn}${scope === 'online' ? ` ${styles.segBtnActive}` : ''}`}
                aria-pressed={scope === 'online'}
                onClick={() => {
                  setScope('online');
                  setSelectedShop(null);
                }}
              >
                Online
              </button>
            ) : null}
          </div>

          <span className={styles.summaryCount}>
            {shownCount} {shownCount === 1 ? 'deal' : 'deals'} shortlisted
          </span>
        </div>

        {availableShops.length > 1 ? (
          <div className={styles.shopChips} aria-label="Filter by shop">
            <button
              type="button"
              className={`${styles.shopChip}${activeShopFilter === null ? ` ${styles.shopChipActive}` : ''}`}
              aria-pressed={activeShopFilter === null}
              onClick={() => setSelectedShop(null)}
            >
              All shops
            </button>
            {availableShops.map((shop) => {
              const active = activeShopFilter === shop.key;
              return (
                <button
                  key={shop.key}
                  type="button"
                  className={`${styles.shopChip}${active ? ` ${styles.shopChipActive}` : ''}`}
                  aria-pressed={active}
                  onClick={() => setSelectedShop(active ? null : shop.key)}
                >
                  <RetailerLogo retailer={shop.name} url={`https://www.${shop.domain}`} />
                  <span>{shop.name}</span>
                </button>
              );
            })}
          </div>
        ) : null}
      </div>

      {shownCount === 0 ? (
        <section className={styles.empty}>
          {/* Kip sits on the left and naturally faces right toward the copy. */}
          <PipArt scene="kip-deals-scout" height={116} eager />
          <div className={styles.emptyCopy}>
            <h2 className={styles.emptyTitle}>Nothing cleared the shortlist right now</h2>
            <p className={styles.emptyText}>
              Quiet week for active shops matching your list or strong verified savings. You can
              still browse every saved deal on the full Deals board.
            </p>
            <Link href="/deals" className="button secondary">
              Open Deals board
            </Link>
          </div>
        </section>
      ) : (
        <>
          {forYourList.length > 0 ? (
            <section className={styles.section} aria-labelledby="worth-list-heading">
              <div className={styles.sectionHead}>
                <div className={styles.sectionTitleGroup}>
                  <span className={`${styles.sectionIcon} ${styles.toneSuccess}`} aria-hidden="true">
                    <Heart size={15} />
                  </span>
                  <h2 id="worth-list-heading" className={styles.sectionTitle}>
                    For your list
                  </h2>
                </div>
                <span className={styles.sectionCount}>{forYourList.length}</span>
              </div>
              <ul className={styles.list}>
                {forYourList.map((item) => (
                  <DealRowItem key={item.id} item={item} />
                ))}
              </ul>
            </section>
          ) : null}

          {standout.length > 0 ? (
            <section className={styles.section} aria-labelledby="worth-standout-heading">
              <div className={styles.sectionHead}>
                <div className={styles.sectionTitleGroup}>
                  <span className={`${styles.sectionIcon} ${styles.toneBrand}`} aria-hidden="true">
                    <Star size={15} />
                  </span>
                  <h2 id="worth-standout-heading" className={styles.sectionTitle}>
                    Strong specials at active shops
                  </h2>
                </div>
                <span className={styles.sectionCount}>{standout.length}</span>
              </div>
              <ul className={styles.list}>
                {standout.map((item) => (
                  <DealRowItem key={item.id} item={item} />
                ))}
              </ul>
            </section>
          ) : null}

          {endingSoon.length > 0 ? (
            <section className={styles.section} aria-labelledby="worth-ending-heading">
              <div className={styles.sectionHead}>
                <div className={styles.sectionTitleGroup}>
                  <span className={`${styles.sectionIcon} ${styles.toneWarn}`} aria-hidden="true">
                    <Clock size={15} />
                  </span>
                  <h2 id="worth-ending-heading" className={styles.sectionTitle}>
                    Ending soon
                  </h2>
                </div>
                <span className={styles.sectionCount}>{endingSoon.length}</span>
              </div>
              <ul className={styles.list}>
                {endingSoon.map((item) => (
                  <DealRowItem key={item.id} item={item} />
                ))}
              </ul>
            </section>
          ) : null}
        </>
      )}

      <footer className={styles.footer}>
        {view.pausedSkippedCount > 0 ? (
          <p className={styles.pausedNote}>
            Skipped {view.pausedSkippedCount}{' '}
            {view.pausedSkippedCount === 1 ? 'deal' : 'deals'} at paused shops (
            {view.pausedShopNames.join(', ')}) while their price checks are paused.
          </p>
        ) : (
          <span />
        )}
        <Link href="/deals" className={styles.footLink}>
          <span>Browse full Deals board</span>
          <ArrowRight size={14} aria-hidden="true" />
        </Link>
      </footer>
    </div>
  );
}
