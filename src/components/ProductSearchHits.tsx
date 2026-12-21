'use client';

import { Check, ExternalLink, LoaderCircle, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import RetailerLogo from '@/components/RetailerLogo';
import { formatLastSeen, formatMoney } from '@/lib/format';
import { isShopPaused } from '@/lib/pausedShops';
import type { ShopHit, ShopOffer } from '@/lib/productSearch';
import { cleanHttpUrl, isTrackableSearchUrl } from '@/lib/productUrl';

export type SearchLimitReason = 'demo' | 'off' | 'user_day' | 'user_month' | 'site_day' | 'error';

const LIMIT_TEXT: Record<SearchLimitReason, string> = {
  demo: 'Make your own free list to search every shop.',
  off: 'Shop search is resting today.',
  user_day: "You've used today's searches. Try again tomorrow.",
  user_month: "You've used this month's searches.",
  site_day: 'Shop search is resting until tomorrow.',
  error: 'Shops did not answer. Please try again.'
};

const money = (value: number | null) => (value === null ? '' : formatMoney(value));

function urlKey(url: string): string {
  return cleanHttpUrl(url) || url.trim();
}

export default function ProductSearchHits({
  listboxId,
  shops,
  shopStartIndex,
  activeIndex,
  openId,
  doneIds,
  trackedMatchByHitId,
  isDemo,
  trackedUrlSet,
  trimmed,
  onHoverIndex,
  onJumpTracked,
  onToggleHit,
  onDoneHit
}: {
  listboxId: string;
  shops: ShopHit[];
  shopStartIndex: number;
  activeIndex: number;
  openId: string | null;
  doneIds: Map<string, string>;
  trackedMatchByHitId: Map<string, string>;
  isDemo: boolean;
  trackedUrlSet: Set<string>;
  trimmed: string;
  onHoverIndex: (optIndex: number) => void;
  onJumpTracked: (productId: string) => void;
  onToggleHit: (hitId: string, trimmedQuery: string) => void;
  onDoneHit: (hitId: string, productId: string) => void;
}) {
  return (
    <div className="product-search-results">
      {shops.map((hit, idx) => {
        const optIndex = shopStartIndex + idx;
        const isActive = activeIndex === optIndex;
        const trackedId = trackedMatchByHitId.get(hit.id);
        return (
          <SearchHitCard
            key={hit.id}
            optionId={`${listboxId}-opt-${optIndex}`}
            active={isActive}
            hit={hit}
            open={openId === hit.id}
            doneId={doneIds.get(hit.id) ?? null}
            trackedMatchId={trackedId ?? null}
            isAlreadyTracked={trackedId !== undefined}
            isDemo={isDemo}
            tracked={trackedUrlSet}
            onHover={() => onHoverIndex(optIndex)}
            onJumpTracked={onJumpTracked}
            onToggle={() => onToggleHit(hit.id, trimmed)}
            onDone={(productId) => onDoneHit(hit.id, productId)}
          />
        );
      })}
    </div>
  );
}

function SearchHitCard({
  optionId,
  active,
  hit,
  open,
  doneId,
  trackedMatchId,
  isAlreadyTracked,
  isDemo,
  tracked,
  onHover,
  onJumpTracked,
  onToggle,
  onDone
}: {
  optionId: string;
  active: boolean;
  hit: ShopHit;
  open: boolean;
  doneId: string | null;
  trackedMatchId: string | null;
  isAlreadyTracked: boolean;
  isDemo: boolean;
  tracked: Set<string>;
  onHover: () => void;
  onJumpTracked: (productId: string) => void;
  onToggle: () => void;
  onDone: (productId: string) => void;
}) {
  const staleDate = hit.stale && hit.fetchedAt ? formatLastSeen(hit.fetchedAt) : '';
  const shopPaused = isShopPaused(hit.url || hit.shop);

  return (
    <article
      className={`product-search-hit${open ? ' is-open' : ''}${active ? ' is-active' : ''}`}
    >
      <div
        id={optionId}
        role="option"
        aria-selected={active}
        className="product-search-row"
        onMouseEnter={onHover}
      >
        {hit.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- arbitrary retailer image hosts
          <img src={hit.imageUrl} alt="" width={64} height={64} loading="lazy" />
        ) : (
          <span className="product-search-photo" aria-hidden="true" />
        )}
        <div className="product-search-text">
          <strong>{hit.name}</strong>
          <span className="product-search-meta-row">
            <span className="product-search-shop-label">
              <RetailerLogo retailer={hit.shop} />
              {hit.shop}
              {shopPaused ? ' · paused' : ''}
            </span>
            {isAlreadyTracked && !doneId ? (
              trackedMatchId ? (
                <button
                  type="button"
                  className="product-search-onlist-mark"
                  onClick={(event) => {
                    event.stopPropagation();
                    onJumpTracked(trackedMatchId);
                  }}
                >
                  <Check size={12} aria-hidden="true" /> On your list
                </button>
              ) : (
                <span className="product-search-onlist-mark">
                  <Check size={12} aria-hidden="true" /> On your list
                </span>
              )
            ) : null}
          </span>
        </div>
        <b className={`product-search-price${staleDate ? ' is-stale' : ''}`}>
          {hit.price === null ? 'No price yet' : money(hit.price)}
          <small>{staleDate ? `Prices from ${staleDate}` : 'Listed price'}</small>
        </b>
        {doneId ? (
          <span className="product-search-done" role="status">
            <Check size={15} aria-hidden="true" /> Tracked
            <a
              href={`#p-${doneId}`}
              onClick={(event) => {
                event.preventDefault();
                onJumpTracked(doneId);
              }}
            >
              View on my list
            </a>
          </span>
        ) : (
          <button
            className={`button ${hit.supported && !shopPaused ? 'primary' : ''}`}
            type="button"
            aria-expanded={open}
            onClick={onToggle}
          >
            {open ? 'Close' : hit.supported && !shopPaused ? 'Track' : 'View shops'}
            {open ? <X size={15} aria-hidden="true" /> : null}
          </button>
        )}
      </div>
      {open ? (
        <TrackPanel hit={hit} isDemo={isDemo} tracked={tracked} onDone={onDone} />
      ) : null}
    </article>
  );
}

function TrackPanel({
  hit,
  isDemo,
  tracked,
  onDone
}: {
  hit: ShopHit;
  isDemo: boolean;
  tracked: Set<string>;
  onDone: (productId: string) => void;
}) {
  const router = useRouter();
  const [offers, setOffers] = useState<ShopOffer[] | null>(null);
  const [limited, setLimited] = useState<SearchLimitReason | null>(null);
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const [goal, setGoal] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!hit.token && hit.url && isTrackableSearchUrl(hit.url)) {
      const cleanedUrl = cleanHttpUrl(hit.url) ?? hit.url;
      const directOffer: ShopOffer = {
        shop: hit.shop,
        url: cleanedUrl,
        price: hit.price,
        trackable: true
      };
      setOffers([directOffer]);
      setLimited(null);
      setPicked(
        isShopPaused(cleanedUrl || hit.shop) || tracked.has(urlKey(cleanedUrl))
          ? new Set()
          : new Set([cleanedUrl])
      );
      return;
    }

    const controller = new AbortController();
    void (async () => {
      const response = await fetch('/api/search/shops', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: hit.id, token: hit.token }),
        signal: controller.signal
      }).catch(() => null);
      if (controller.signal.aborted) return;
      const data = (await response?.json().catch(() => null)) as
        | { offers?: ShopOffer[]; limited?: SearchLimitReason }
        | null;
      if (controller.signal.aborted) return;
      const list = data?.offers || [];
      setOffers(list);
      setLimited(response?.ok ? data?.limited || null : 'error');
      setPicked(
        new Set(
          list
            .filter(
              (offer) =>
                offer.trackable &&
                !isShopPaused(offer.url || offer.shop) &&
                !tracked.has(urlKey(offer.url))
            )
            .map((offer) => offer.url)
        )
      );
    })();
    return () => {
      controller.abort();
    };
    // Load once per opened card.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hit.id]);

  async function save() {
    if (!offers || picked.size === 0) return;
    setSaving(true);
    setError(null);
    const response = await fetch('/api/products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: hit.name,
        targetPrice: goal || null,
        imageUrl: hit.imageUrl,
        links: offers
          .filter((offer) => picked.has(offer.url))
          .map((offer) => ({ url: offer.url, retailer: offer.shop }))
      })
    }).catch(() => null);
    const data = (await response?.json().catch(() => null)) as {
      error?: string;
      productId?: string;
    } | null;
    setSaving(false);
    if (!response?.ok) {
      setError(data?.error || 'Could not add it. Please try again.');
      return;
    }
    const productId = data?.productId || '';
    onDone(productId);
    if (productId) {
      void fetch('/api/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId })
      }).catch(() => null);
    }
    router.refresh();
  }

  if (!offers) {
    return (
      <div className="track-panel" role="status" aria-label="Loading shops">
        <LoaderCircle className="spin" size={18} aria-hidden="true" />
      </div>
    );
  }

  const trackable = offers.filter((offer) => offer.trackable);

  return (
    <div className="track-panel">
      {limited ? <p className="hint">{LIMIT_TEXT[limited]}</p> : null}
      {offers.length > 0 ? (
        <ul className="track-offers">
          {offers.map((offer) => {
            const already = tracked.has(urlKey(offer.url));
            const offerPaused = isShopPaused(offer.url || offer.shop);
            return (
              <li key={offer.url}>
                {offer.trackable && !offerPaused && !already ? (
                  <label>
                    <input
                      type="checkbox"
                      checked={picked.has(offer.url)}
                      onChange={(event) =>
                        setPicked((current) => {
                          const next = new Set(current);
                          if (event.target.checked) next.add(offer.url);
                          else next.delete(offer.url);
                          return next;
                        })
                      }
                    />
                    <RetailerLogo retailer={offer.shop} url={offer.url} />
                    <span>{offer.shop}</span>
                  </label>
                ) : (
                  <span className="track-offer-name">
                    {already ? (
                      <>
                        <Check size={15} aria-hidden="true" />
                        <span className="sr-only">Already tracking </span>
                      </>
                    ) : null}
                    <RetailerLogo retailer={offer.shop} url={offer.url} />
                    <span>{offerPaused ? `${offer.shop} · paused` : offer.shop}</span>
                  </span>
                )}
                <b>{money(offer.price)}</b>
                {offer.trackable ? null : (
                  <a href={offer.url} target="_blank" rel="noreferrer" className="track-open">
                    Open shop <ExternalLink size={13} aria-hidden="true" />
                  </a>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}

      {isDemo ? (
        <Link className="button primary" href="/register">
          Make my own list
        </Link>
      ) : trackable.length > 0 ? (
        <div className="track-actions">
          <label className="track-goal">
            <span>Goal price</span>
            <input
              type="number"
              step="0.01"
              min="0"
              inputMode="decimal"
              placeholder="Optional"
              value={goal}
              onChange={(event) => setGoal(event.target.value)}
            />
          </label>
          <button
            className="button primary"
            type="button"
            disabled={saving || picked.size === 0}
            onClick={save}
          >
            {saving ? <LoaderCircle className="spin" size={16} aria-hidden="true" /> : null}
            {saving ? 'Adding…' : 'Start tracking'}
          </button>
        </div>
      ) : null}
      {error ? <p className="hint error" role="alert">{error}</p> : null}
    </div>
  );
}
