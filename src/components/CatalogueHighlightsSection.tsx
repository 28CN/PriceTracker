'use client';

import { ArrowRight, ExternalLink, Newspaper, Tag } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

import { useCurrency } from '@/components/CurrencyProvider';
import InfoTip from '@/components/InfoTip';
import RetailerLogo from '@/components/RetailerLogo';
import type { CatalogueHighlight, CatalogueHighlightsResult } from '@/lib/catalogueHighlights';

function HighlightThumb({ src }: { src: string | null }) {
  const [failed, setFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth === 0) setFailed(true);
  }, []);

  return (
    <span className="watch-thumb catalogue-highlight-thumb" aria-hidden="true">
      {src && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element -- OzBargain-hosted thumbnail, fixed size, lazy
        <img
          ref={imgRef}
          src={src}
          alt=""
          width={36}
          height={36}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      ) : (
        <Tag size={16} aria-hidden="true" />
      )}
    </span>
  );
}

function HighlightRow({ item }: { item: CatalogueHighlight }) {
  const { formatPrice } = useCurrency();
  const timing = item.startsLabel ?? item.timeLeft ?? item.posted;
  const compare = item.saving?.was
    ? `was ${item.saving.was}`
    : item.usualPrice !== null
      ? `usual ${formatPrice(item.usualPrice)}`
      : null;

  return (
    <li className="watch-row catalogue-highlight-row">
      <HighlightThumb src={item.image} />

      <div className="watch-row-main">
        <a
          className="watch-item-name catalogue-highlight-title"
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
        >
          <span>{item.title}</span>
          <ExternalLink className="catalogue-highlight-ext" size={12} aria-hidden="true" />
          <span className="sr-only"> (opens OzBargain)</span>
        </a>

        <div className="watch-meta catalogue-highlight-meta">
          <span className={`watch-tag ${item.match.kind === 'item' ? 'is-success' : 'is-brand'}`}>
            {item.match.label}
          </span>
          {item.belowGoal ? <span className="watch-tag is-success">Below goal</span> : null}
          {timing ? (
            <span className={`catalogue-highlight-time${item.endsSoon ? ' is-soon' : ''}`}>{timing}</span>
          ) : null}
          {compare ? (
            <>
              <span className="watch-meta-sep" aria-hidden="true">
                ·
              </span>
              <span className="catalogue-highlight-compare">{compare}</span>
            </>
          ) : null}
        </div>
      </div>

      {item.price || item.savingPct ? (
        <div className="watch-row-end">
          {item.price ? <span className="watch-price">{item.price}</span> : null}
          {item.savingPct ? <span className="watch-pct is-down">−{item.savingPct}%</span> : null}
        </div>
      ) : null}
    </li>
  );
}

export default function CatalogueHighlightsSection({
  highlights
}: {
  highlights: CatalogueHighlightsResult;
}) {
  if (highlights.shownCount === 0) return null;

  return (
    <section className="watch-section glass-surface" id="catalogue" aria-labelledby="watch-heading-catalogue">
      <header className="watch-section-head">
        <div className="watch-section-heading">
          <h2 id="watch-heading-catalogue" className="watch-section-title">
            <span className="watch-section-icon is-brand" aria-hidden="true">
              <Newspaper size={16} />
            </span>
            <span>Catalogue highlights</span>
          </h2>
          <InfoTip label="About Catalogue highlights">
            This week&apos;s specials at Woolworths, Kmart, Target and Big W matching items or brands you track, from
            saved deals.
          </InfoTip>
        </div>
        <span className="watch-count">{highlights.shownCount}</span>
      </header>

      <div className="watch-calendar">
        {highlights.groups.map((group) => (
          <div key={group.shop} className="watch-calendar-week">
            <h3 className="watch-calendar-week-label catalogue-highlight-shop">
              <RetailerLogo retailer={group.shopName} url={`https://${group.shopDomain}`} />
              <span>{group.shopName}</span>
            </h3>
            <ul className="watch-list">
              {group.items.map((item) => (
                <HighlightRow key={item.id} item={item} />
              ))}
            </ul>
          </div>
        ))}
      </div>

      <footer className="catalogue-highlights-foot">
        <Link href="/deals?mine=1" className="catalogue-highlights-more">
          {highlights.hiddenCount > 0 ? `See all ${highlights.totalMatched} on Deals` : 'See all on Deals'}
          <ArrowRight size={14} aria-hidden="true" />
        </Link>
      </footer>
    </section>
  );
}
