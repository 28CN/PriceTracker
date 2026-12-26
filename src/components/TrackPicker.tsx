'use client';

import {
  AlertTriangle,
  Check,
  ExternalLink,
  LoaderCircle,
  Package,
  Plus,
  Search
} from 'lucide-react';
import Link from 'next/link';
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent
} from 'react';

import styles from '@/app/(app)/track/Track.module.css';
import InfoTip from '@/components/InfoTip';
import RetailerLogo from '@/components/RetailerLogo';
import { formatMoney } from '@/lib/format';
import { browserCanLoadImage } from '@/lib/productImage';
import { cleanHttpUrl, looksLikeProductPage } from '@/lib/productUrl';
import { detectRetailer, retailerKey } from '@/lib/retailerMeta';
import {
  findExisting,
  rankProductsForLink,
  sameShopLink,
  type TrackCandidate
} from '@/lib/trackLink';
import type { CategoryView } from '@/lib/types';

type Mode = 'new' | 'existing';

type DoneState = {
  kind: 'created' | 'attached';
  productId: string;
  productName: string;
};

function urlVersion(url: string): string {
  let hash = 0;
  for (let i = 0; i < url.length; i += 1) {
    hash = (hash * 31 + url.charCodeAt(i)) >>> 0;
  }
  return hash.toString(36);
}

function hostFor(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '');
  } catch {
    return rawUrl;
  }
}

function PreviewImage({
  imageUrl,
  retailer,
  pageUrl
}: {
  imageUrl: string | null;
  retailer: string;
  pageUrl: string;
}) {
  const [broken, setBroken] = useState(false);
  const canShow = Boolean(imageUrl && !broken && browserCanLoadImage(imageUrl));

  if (canShow && imageUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- external shop preview image from query param
      <img
        src={imageUrl}
        alt=""
        width={60}
        height={60}
        className={styles.previewThumb}
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
      />
    );
  }

  return (
    <span className={styles.previewThumbFallback} aria-hidden="true">
      {retailer ? <RetailerLogo retailer={retailer} url={pageUrl} /> : <Package size={24} />}
    </span>
  );
}

function CandidateThumb({ candidate }: { candidate: TrackCandidate }) {
  const firstLink = candidate.links[0];
  const linkWithImage = candidate.links.find((l) => l.id && l.imageUrl);
  const source = useMemo(() => {
    if (candidate.imageUrl) {
      return {
        proxied: `/api/thumb?product=${encodeURIComponent(candidate.id)}&v=${urlVersion(candidate.imageUrl)}`,
        raw: candidate.imageUrl
      };
    }
    if (linkWithImage?.id && linkWithImage.imageUrl) {
      return {
        proxied: `/api/thumb?link=${encodeURIComponent(linkWithImage.id)}&v=${urlVersion(linkWithImage.imageUrl)}`,
        raw: linkWithImage.imageUrl
      };
    }
    return null;
  }, [candidate.id, candidate.imageUrl, linkWithImage]);

  const [src, setSrc] = useState<string | null>(source?.proxied ?? null);
  const [gone, setGone] = useState(false);

  if (!source || !src || gone || !browserCanLoadImage(source.raw)) {
    return (
      <span className={styles.candThumbFallback} aria-hidden="true">
        {firstLink ? (
          <RetailerLogo retailer={firstLink.retailer || detectRetailer(firstLink.url)} url={firstLink.url} />
        ) : (
          <Package size={18} strokeWidth={1.7} />
        )}
      </span>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element -- proxied product thumbnail via /api/thumb
    <img
      src={src}
      alt=""
      width={40}
      height={40}
      className={styles.candThumb}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => {
        if (src !== source.raw) {
          setSrc(source.raw);
        } else {
          setGone(true);
        }
      }}
    />
  );
}

function uniqueShopLinks(links: TrackCandidate['links']): TrackCandidate['links'] {
  const seen = new Set<string>();
  const out: TrackCandidate['links'] = [];
  for (const link of links) {
    const key =
      retailerKey(link.url) ||
      retailerKey(link.retailer) ||
      (link.retailer || hostFor(link.url)).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(link);
  }
  return out;
}

export default function TrackPicker({
  url,
  initialName,
  imageUrl,
  price,
  candidates,
  categories,
  readOnly = false,
  popupMode = false
}: {
  url: string;
  initialName: string;
  imageUrl: string | null;
  price: number | null;
  candidates: TrackCandidate[];
  categories: CategoryView[];
  readOnly?: boolean;
  popupMode?: boolean;
}) {
  const nameId = useId();
  const categorySelectId = useId();
  const goalId = useId();
  const searchId = useId();
  const newTabId = useId();
  const existingTabId = useId();
  const newPanelId = useId();
  const existingPanelId = useId();

  const retailer = detectRetailer(url) || hostFor(url);
  const host = hostFor(url);
  const isProductPage = looksLikeProductPage(url);
  const existing = useMemo(() => findExisting(candidates, url), [candidates, url]);

  const [mode, setMode] = useState<Mode>('new');
  const [name, setName] = useState(initialName);
  const [categoryId, setCategoryId] = useState('');
  const [goalPrice, setGoalPrice] = useState('');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<DoneState | null>(null);
  const [canClosePopup, setCanClosePopup] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const isPopup =
      popupMode || Boolean(window.opener) || window.name === 'pt-track' || window.history.length <= 1;
    setCanClosePopup(isPopup);
  }, [popupMode]);

  useEffect(() => {
    if (!popupMode) return;
    document.documentElement.dataset.trackPopup = 'ext';
    return () => {
      delete document.documentElement.dataset.trackPopup;
    };
  }, [popupMode]);

  // Autofocus search box only on desktop pointers when switching to "Add to existing".
  useEffect(() => {
    if (mode !== 'existing') return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(pointer: fine) and (min-width: 720px)').matches
    ) {
      searchInputRef.current?.focus();
    }
  }, [mode]);

  const ranked = useMemo(
    () => rankProductsForLink(candidates, { query, url, name: initialName }),
    [candidates, query, url, initialName]
  );

  const suggestedCount = useMemo(
    () =>
      rankProductsForLink(candidates, { query: '', url, name: initialName }).filter(
        (entry) => entry.suggested
      ).length,
    [candidates, url, initialName]
  );

  const selectedCandidate = useMemo(
    () => candidates.find((item) => item.id === selectedId) ?? null,
    [candidates, selectedId]
  );

  const selectedSameShop = useMemo(
    () => (selectedCandidate ? sameShopLink(selectedCandidate, url) : null),
    [selectedCandidate, url]
  );

  function handleTabKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      setError(null);
      setMode((current) => (current === 'new' ? 'existing' : 'new'));
    }
  }

  async function handleCreateNew(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (readOnly || isSaving) return;
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Enter a product name.');
      return;
    }

    setIsSaving(true);
    setError(null);
    try {
      const payload: Record<string, unknown> = {
        name: trimmedName,
        categoryId: categoryId || null,
        targetPrice: goalPrice.trim() ? Number(goalPrice) : null,
        links: [{ url, retailer: detectRetailer(url) }]
      };
      if (imageUrl) {
        payload.imageUrl = imageUrl;
      }

      const response = await fetch('/api/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const body = (await response.json().catch(() => null)) as
        | { ok?: boolean; productId?: string; error?: string }
        | null;

      if (!response.ok || !body?.productId) {
        setError(body?.error || 'Could not save this product.');
        return;
      }

      setDone({ kind: 'created', productId: body.productId, productName: trimmedName });
    } catch {
      setError('Could not reach the server. Try again.');
    } finally {
      setIsSaving(false);
    }
  }

  async function handleAttachExisting() {
    if (readOnly || isSaving || !selectedCandidate) return;

    setIsSaving(true);
    setError(null);
    try {
      const response = await fetch('/api/links', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: selectedCandidate.id,
          links: [{ url, retailer: detectRetailer(url) }]
        })
      });
      const body = (await response.json().catch(() => null)) as
        | { ok?: boolean; error?: string }
        | null;

      if (!response.ok || !body?.ok) {
        setError(body?.error || 'Could not add this link.');
        return;
      }

      setDone({
        kind: 'attached',
        productId: selectedCandidate.id,
        productName: selectedCandidate.name
      });
    } catch {
      setError('Could not reach the server. Try again.');
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className={`${styles.shell}${popupMode ? ` ${styles.shellPopup}` : ''}`}>
      <header className={styles.header}>
        <div className={styles.titleRow}>
          <h1 className={styles.title}>Track in PriceTracker</h1>
          <InfoTip label="How quick tracking works">
            Save this shop page as a new item on your list, or add it as another shop on a product
            you already track.
          </InfoTip>
        </div>
      </header>

      <section className={styles.previewCard} aria-label="Shop page">
        <PreviewImage imageUrl={imageUrl} retailer={retailer} pageUrl={url} />
        <div className={styles.previewInfo}>
          <div className={styles.previewShopRow}>
            <RetailerLogo retailer={retailer} url={url} />
            <span className={styles.previewShopName}>{retailer}</span>
            <span aria-hidden="true">·</span>
            <span className={styles.previewHost}>{host}</span>
          </div>
          <p className={styles.previewTitle}>{initialName || host}</p>
          {price !== null ? <p className={styles.previewPrice}>{formatMoney(price)}</p> : null}
        </div>
      </section>

      {!isProductPage ? (
        <div className={`${styles.notice} ${styles.noticeWarn}`} role="status">
          <AlertTriangle size={16} className={styles.noticeIcon} aria-hidden="true" />
          <span>This looks like a list page. Open one product first.</span>
        </div>
      ) : null}

      {readOnly ? (
        <div className={`${styles.notice} ${styles.noticeInfo}`} role="status">
          <span>This is the example list. Sign in with your account to save items.</span>
        </div>
      ) : null}

      {existing ? (
        <section className={styles.statusCard} role="status" aria-live="polite">
          <div className={styles.statusHead}>
            <span className={styles.statusIconDone} aria-hidden="true">
              <Check size={18} strokeWidth={2.4} />
            </span>
            <h2 className={styles.statusTitle}>Already tracked</h2>
          </div>
          <p className={styles.statusBody}>
            <strong>{existing.name}</strong> already has this link on your list.
          </p>
          {popupMode ? (
            <div className={styles.actionRow}>
              <button
                type="button"
                className={styles.primaryBtn}
                onClick={() => window.close()}
              >
                Close
              </button>
              <a
                href={`/#p-${existing.id}`}
                target="_blank"
                rel="noopener"
                className={styles.secondaryBtn}
              >
                Open on my list
                <ExternalLink size={15} aria-hidden="true" />
              </a>
            </div>
          ) : (
            <div className={`${styles.actionRow}${canClosePopup ? ` ${styles.actionRowTwo}` : ''}`}>
              <Link href={`/#p-${existing.id}`} className={styles.primaryBtn}>
                Open on my list
                <ExternalLink size={15} aria-hidden="true" />
              </Link>
              {canClosePopup ? (
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  onClick={() => window.close()}
                >
                  Close
                </button>
              ) : null}
            </div>
          )}
        </section>
      ) : done ? (
        <section
          className={`${styles.statusCard} ${styles.statusCardDone}`}
          role="status"
          aria-live="polite"
        >
          <div className={styles.statusHead}>
            <span className={styles.statusIconDone} aria-hidden="true">
              <Check size={18} strokeWidth={2.4} />
            </span>
            <h2 className={styles.statusTitle}>
              {done.kind === 'created' ? 'Saved to your list' : 'Shop link added'}
            </h2>
          </div>
          <p className={styles.statusBody}>
            {done.kind === 'created'
              ? `${done.productName} (${retailer}) is now on your list.`
              : `Added ${retailer} to ${done.productName}.`}
          </p>
          {popupMode ? (
            <div className={styles.actionRow}>
              <button
                type="button"
                className={styles.primaryBtn}
                onClick={() => window.close()}
              >
                Close
              </button>
              <a
                href="/"
                target="_blank"
                rel="noopener"
                className={styles.secondaryBtn}
              >
                Open my list
                <ExternalLink size={15} aria-hidden="true" />
              </a>
            </div>
          ) : (
            <div className={`${styles.actionRow}${canClosePopup ? ` ${styles.actionRowTwo}` : ''}`}>
              <Link href="/" className={styles.primaryBtn}>
                Open my list
              </Link>
              {canClosePopup ? (
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  onClick={() => window.close()}
                >
                  Close
                </button>
              ) : null}
            </div>
          )}
        </section>
      ) : (
        <>
          <div
            className={styles.segmented}
            role="tablist"
            aria-label="How to track this link"
            onKeyDown={handleTabKeyDown}
          >
            <button
              id={newTabId}
              type="button"
              role="tab"
              aria-selected={mode === 'new'}
              aria-controls={newPanelId}
              className={`${styles.segmentBtn}${mode === 'new' ? ` ${styles.segmentBtnActive}` : ''}`}
              onClick={() => {
                setError(null);
                setMode('new');
              }}
            >
              <Plus size={16} aria-hidden="true" />
              <span>New product</span>
            </button>
            <button
              id={existingTabId}
              type="button"
              role="tab"
              aria-selected={mode === 'existing'}
              aria-controls={existingPanelId}
              className={`${styles.segmentBtn}${mode === 'existing' ? ` ${styles.segmentBtnActive}` : ''}`}
              onClick={() => {
                setError(null);
                setMode('existing');
              }}
            >
              <span>Add to existing</span>
              {suggestedCount > 0 ? (
                <span className={styles.segmentBadge}>{suggestedCount}</span>
              ) : null}
            </button>
          </div>

          {error ? (
            <div className={`${styles.notice} ${styles.noticeError}`} role="alert">
              <span>{error}</span>
            </div>
          ) : null}

          {mode === 'new' ? (
            <form
              id={newPanelId}
              role="tabpanel"
              aria-labelledby={newTabId}
              className={styles.panel}
              onSubmit={handleCreateNew}
            >
              <div className={styles.field}>
                <label htmlFor={nameId} className={styles.labelRow}>
                  Product name
                </label>
                <input
                  id={nameId}
                  type="text"
                  required
                  maxLength={200}
                  className={styles.input}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  disabled={readOnly || isSaving}
                />
              </div>

              {categories.length > 0 ? (
                <div className={styles.field}>
                  <label htmlFor={categorySelectId} className={styles.labelRow}>
                    Category (optional)
                  </label>
                  <select
                    id={categorySelectId}
                    className={styles.select}
                    value={categoryId}
                    onChange={(event) => setCategoryId(event.target.value)}
                    disabled={readOnly || isSaving}
                  >
                    <option value="">None</option>
                    {categories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              <div className={styles.field}>
                <label htmlFor={goalId} className={styles.labelRow}>
                  <span>Goal price (optional)</span>
                  <InfoTip label="About Goal price">
                    The price you hope to pay in AUD. PriceTracker highlights the item when it drops
                    to or below your Goal.
                  </InfoTip>
                </label>
                <input
                  id={goalId}
                  type="number"
                  step="0.01"
                  min="0"
                  inputMode="decimal"
                  placeholder="0.00"
                  className={styles.input}
                  value={goalPrice}
                  onChange={(event) => setGoalPrice(event.target.value)}
                  disabled={readOnly || isSaving}
                />
              </div>

              <button
                type="submit"
                className={styles.primaryBtn}
                disabled={readOnly || isSaving || !name.trim()}
              >
                {isSaving ? (
                  <>
                    <LoaderCircle size={16} className={styles.spin} aria-hidden="true" />
                    <span>Saving…</span>
                  </>
                ) : (
                  <span>Save product</span>
                )}
              </button>
            </form>
          ) : (
            <div
              id={existingPanelId}
              role="tabpanel"
              aria-labelledby={existingTabId}
              className={`${styles.panel} ${styles.panelCompact}`}
            >
              {candidates.length === 0 ? (
                <div className={styles.emptyList}>
                  <p className={styles.emptyText}>No products on your list yet.</p>
                  <button
                    type="button"
                    className={styles.secondaryBtn}
                    onClick={() => setMode('new')}
                  >
                    Create a new product instead
                  </button>
                </div>
              ) : (
                <>
                  <div className={styles.field}>
                    <label htmlFor={searchId} className={styles.labelRow}>
                      Search your list
                    </label>
                    <div className={styles.searchWrap}>
                      <Search size={16} className={styles.searchIcon} aria-hidden="true" />
                      <input
                        ref={searchInputRef}
                        id={searchId}
                        type="search"
                        className={styles.searchInput}
                        placeholder="Product name or shop"
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                      />
                    </div>
                  </div>

                  {ranked.length === 0 ? (
                    <div className={styles.emptyList}>
                      <p className={styles.emptyText}>No matching products.</p>
                    </div>
                  ) : (
                    <ul className={styles.candidateList} aria-label="Your products">
                      {ranked.map(({ product, suggested }) => {
                        const exactAlready = product.links.some(
                          (link) => cleanHttpUrl(link.url) === url
                        );
                        const shopConflict = exactAlready ? null : sameShopLink(product, url);
                        const isSelected = selectedId === product.id;
                        const shops = uniqueShopLinks(product.links);
                        const visibleShops = shops.slice(0, 5);
                        const extraShops = shops.length - visibleShops.length;

                        return (
                          <li key={product.id}>
                            <button
                              type="button"
                              className={`${styles.candidateBtn}${
                                isSelected ? ` ${styles.candidateBtnSelected}` : ''
                              }${exactAlready ? ` ${styles.candidateBtnDisabled}` : ''}`}
                              aria-pressed={isSelected}
                              disabled={exactAlready}
                              onClick={() => {
                                setError(null);
                                setSelectedId(product.id);
                              }}
                            >
                              <CandidateThumb candidate={product} />
                              <span className={styles.candInfo}>
                                <span className={styles.candTop}>
                                  <span className={styles.candName}>{product.name}</span>
                                  {suggested ? (
                                    <span className={styles.tagSuggested}>Suggested</span>
                                  ) : null}
                                  {exactAlready ? (
                                    <span className={styles.tagTracked}>Already tracked</span>
                                  ) : null}
                                </span>
                                <span className={styles.candMeta}>
                                  {visibleShops.length > 0 ? (
                                    <span className={styles.candShops}>
                                      {visibleShops.map((link, idx) => (
                                        <RetailerLogo
                                          key={`${link.url}-${idx}`}
                                          retailer={link.retailer || detectRetailer(link.url)}
                                          url={link.url}
                                        />
                                      ))}
                                      {extraShops > 0 ? (
                                        <span className={styles.candShopMore}>+{extraShops}</span>
                                      ) : null}
                                    </span>
                                  ) : null}
                                  {shopConflict ? (
                                    <span className={styles.candSameShop}>
                                      Already has a {shopConflict.retailer || retailer} link
                                    </span>
                                  ) : null}
                                </span>
                              </span>
                              {isSelected ? (
                                <span className={styles.candCheck} aria-hidden="true">
                                  <Check size={14} strokeWidth={2.6} />
                                </span>
                              ) : null}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}

                  <div className={styles.stickyBar}>
                    {selectedSameShop ? (
                      <div className={`${styles.notice} ${styles.noticeWarn}`} role="status">
                        <AlertTriangle size={15} className={styles.noticeIcon} aria-hidden="true" />
                        <span>
                          Already has a {selectedSameShop.retailer || retailer} link. You can still
                          add this one.
                        </span>
                      </div>
                    ) : null}
                    <button
                      type="button"
                      className={styles.primaryBtn}
                      disabled={readOnly || isSaving || !selectedCandidate}
                      onClick={handleAttachExisting}
                    >
                      {isSaving ? (
                        <>
                          <LoaderCircle size={16} className={styles.spin} aria-hidden="true" />
                          <span>Adding…</span>
                        </>
                      ) : selectedCandidate ? (
                        <span>Add to {selectedCandidate.name}</span>
                      ) : (
                        <span>Select a product</span>
                      )}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
