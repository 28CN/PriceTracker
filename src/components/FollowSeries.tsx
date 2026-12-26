'use client';

import { ArrowRight, ChevronRight, LoaderCircle, Package, Plus, Sparkles, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  type FormEvent,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState
} from 'react';

import InfoTip from '@/components/InfoTip';
import RetailerLogo from '@/components/RetailerLogo';
import {
  availableSuggestions,
  isNewFind,
  resolveFindThumb,
  shopifyThumbUrl,
  type FollowPref,
  type FollowsResponse,
  type SeriesFindView
} from '@/lib/follows';
import { formatMoney } from '@/lib/format';
import { cleanHttpUrl } from '@/lib/productUrl';
import {
  defaultOpenGroupKey,
  formatGroupCounts,
  groupFindsBySeriesLine,
  runSequentialTrack,
  selectHomeDigestGroups,
  selectTrackAllBatch,
  trackAllButtonLabel,
  type SeriesFindEntry,
  type SeriesGroup,
  type TrackedProductRef,
  type TrackFindResult
} from '@/lib/seriesGroups';

import styles from './FollowSeries.module.css';

function FindThumb({ find }: { find: SeriesFindView }) {
  const [stage, setStage] = useState<'thumb' | 'original' | 'broken'>('thumb');
  const imgRef = useRef<HTMLImageElement | null>(null);
  const display = resolveFindThumb(find, stage === 'broken');

  const isImage = display.kind === 'image';
  const resizedSrc = isImage ? shopifyThumbUrl(display.src) : '';
  const hasResized = isImage && resizedSrc !== display.src;
  const src = isImage ? (stage === 'thumb' && hasResized ? resizedSrc : display.src) : '';

  const advance = useCallback(() => {
    setStage(stage === 'thumb' && hasResized ? 'original' : 'broken');
  }, [stage, hasResized]);

  // If the image fails before React attaches onError (for example during the
  // initial load), the error event is missed. Check the element after each src.
  useEffect(() => {
    if (!isImage) return;
    const img = imgRef.current;
    if (!img || !img.complete || img.naturalWidth > 0) return;
    advance();
  }, [isImage, src, advance]);

  if (display.kind === 'image') {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- external retailer product thumbnail
      <img
        ref={imgRef}
        src={src}
        alt=""
        width={44}
        height={44}
        className={styles.thumb}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={advance}
      />
    );
  }

  if (display.kind === 'shop') {
    return (
      <span
        className={`${styles.thumbFallback} ${styles.thumbFallbackShop}`}
        data-shop={display.slug ?? undefined}
        aria-hidden="true"
      >
        <RetailerLogo retailer={display.retailer} url={display.url} />
      </span>
    );
  }

  return (
    <span className={styles.thumbFallback} aria-hidden="true">
      <Package size={18} strokeWidth={1.7} />
    </span>
  );
}

function FindRow({
  entry,
  readOnly,
  tracking,
  disabled,
  rowError,
  onTrack,
  compact = false
}: {
  entry: SeriesFindEntry;
  readOnly: boolean;
  tracking: boolean;
  disabled: boolean;
  rowError?: string | null;
  onTrack: (find: SeriesFindView) => void;
  compact?: boolean;
}) {
  const { find, caseWaveLabel, isTracked } = entry;
  const fresh = !compact && isNewFind(find.firstSeenAt);

  return (
    <li className={compact ? styles.homeItem : styles.findRow}>
      <FindThumb find={find} />
      <div className={styles.findBody}>
        <a
          href={find.url}
          target="_blank"
          rel="noopener noreferrer"
          className={styles.findName}
        >
          {find.name}
        </a>
        <div className={styles.findMeta}>
          <span className={styles.shopBadge} title={find.retailer}>
            <RetailerLogo retailer={find.retailer} url={find.url} />
            <span>{find.retailer}</span>
          </span>
          {find.price !== null ? (
            <span className={styles.price}>{formatMoney(find.price)}</span>
          ) : null}
          {caseWaveLabel ? <span className={styles.caseTag}>{caseWaveLabel}</span> : null}
          {fresh ? <span className={styles.newTag}>New</span> : null}
        </div>
        {rowError ? (
          <p className={styles.rowError} role="alert">
            {rowError}
          </p>
        ) : null}
      </div>
      {isTracked ? (
        <span className={styles.trackedBadge}>On your list</span>
      ) : (
        <button
          type="button"
          className={styles.trackButton}
          disabled={readOnly || disabled || tracking}
          onClick={() => onTrack(find)}
          aria-label={`Track ${find.name}`}
        >
          {tracking ? <LoaderCircle className="spin" size={14} aria-hidden="true" /> : null}
          {tracking ? 'Adding...' : 'Track'}
        </button>
      )}
    </li>
  );
}

export default function FollowSeries({
  readOnly = false,
  trackedProducts
}: {
  readOnly?: boolean;
  trackedProducts?: readonly TrackedProductRef[];
}) {
  const router = useRouter();
  const inputId = useId();
  const groupIdPrefix = useId();
  const mountedRef = useRef(true);
  const initializedOpenRef = useRef(false);

  const [follows, setFollows] = useState<FollowPref[]>([]);
  const [finds, setFinds] = useState<SeriesFindView[]>([]);
  const [loading, setLoading] = useState(true);
  const [input, setInput] = useState('');
  const [savingLabel, setSavingLabel] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [trackingId, setTrackingId] = useState<string | null>(null);
  const [confirmGroupKey, setConfirmGroupKey] = useState<string | null>(null);
  const [bulkTracking, setBulkTracking] = useState<{
    groupKey: string;
    done: number;
    total: number;
  } | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch('/api/follows', { cache: 'no-store', signal });
      if (!response.ok) return;
      const data = (await response.json()) as FollowsResponse;
      setFollows(data.follows || []);
      setFinds(data.finds || []);
    } catch {
      // Ignore abort or transient fetch failures on initial load.
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const suggestions = useMemo(() => availableSuggestions(follows), [follows]);
  const seriesGroups = useMemo(
    () => groupFindsBySeriesLine(follows, finds, trackedProducts),
    [follows, finds, trackedProducts]
  );

  // Default open state: first group with new finds open, others collapsed.
  useEffect(() => {
    if (seriesGroups.length === 0) {
      initializedOpenRef.current = false;
      return;
    }
    if (!initializedOpenRef.current) {
      initializedOpenRef.current = true;
      const initialKey = defaultOpenGroupKey(seriesGroups);
      setOpenGroups(initialKey ? { [initialKey]: true } : {});
    }
  }, [seriesGroups]);

  const toggleGroup = useCallback((groupKey: string) => {
    setOpenGroups((prev) => {
      const nextOpen = !prev[groupKey];
      if (!nextOpen) {
        setConfirmGroupKey((current) => (current === groupKey ? null : current));
      }
      return { ...prev, [groupKey]: nextOpen };
    });
  }, []);

  async function addFollow(rawLabel: string) {
    const label = rawLabel.trim();
    if (!label || readOnly || savingLabel) return;
    setSavingLabel(label);
    setError(null);

    try {
      const response = await fetch('/api/follows', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label })
      });
      const data = (await response.json().catch(() => ({}))) as {
        follow?: FollowPref;
        error?: string;
      };
      if (!response.ok || !data.follow) {
        throw new Error(data.error || 'Could not follow series.');
      }
      setInput('');
      setFollows((prev) => {
        const rest = prev.filter((item) => item.key !== data.follow!.key);
        return [data.follow!, ...rest];
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not follow series.');
    } finally {
      setSavingLabel(null);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void addFollow(input);
  }

  async function handleToggleAutoAdd(follow: FollowPref) {
    if (readOnly || busyKey) return;
    const nextValue = !follow.autoAdd;
    setBusyKey(follow.key);
    setError(null);
    setFollows((prev) =>
      prev.map((item) => (item.key === follow.key ? { ...item, autoAdd: nextValue } : item))
    );

    try {
      const response = await fetch('/api/follows', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: follow.key, autoAdd: nextValue })
      });
      const data = (await response.json().catch(() => ({}))) as {
        follow?: FollowPref;
        error?: string;
      };
      if (!response.ok || !data.follow) {
        throw new Error(data.error || 'Could not update Auto-add.');
      }
      setFollows((prev) =>
        prev.map((item) => (item.key === follow.key ? data.follow! : item))
      );
    } catch (err) {
      setFollows((prev) =>
        prev.map((item) => (item.key === follow.key ? { ...item, autoAdd: follow.autoAdd } : item))
      );
      setError(err instanceof Error ? err.message : 'Could not update Auto-add.');
    } finally {
      setBusyKey(null);
    }
  }

  async function handleRemove(follow: FollowPref) {
    if (readOnly || busyKey) return;
    setBusyKey(follow.key);
    setError(null);

    try {
      const response = await fetch(`/api/follows?key=${encodeURIComponent(follow.key)}`, {
        method: 'DELETE'
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        throw new Error(data.error || 'Could not remove series.');
      }
      setFollows((prev) => prev.filter((item) => item.key !== follow.key));
      setFinds((prev) => prev.filter((find) => find.followKey !== follow.key));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove series.');
    } finally {
      setBusyKey(null);
    }
  }

  const markFindTracked = useCallback((find: SeriesFindView) => {
    const targetUrl = cleanHttpUrl(find.url) || find.url;
    setFinds((prev) =>
      prev.map((entry) =>
        entry.id === find.id || (cleanHttpUrl(entry.url) || entry.url) === targetUrl
          ? { ...entry, tracked: true }
          : entry
      )
    );
    setRowErrors((prev) => {
      if (!(find.id in prev)) return prev;
      const next = { ...prev };
      delete next[find.id];
      return next;
    });
  }, []);

  const trackSingleFind = useCallback(
    async (find: SeriesFindView): Promise<TrackFindResult> => {
      try {
        const response = await fetch('/api/follows/track', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ findId: find.id })
        });
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        if (!response.ok) {
          return {
            ok: false,
            error: data.error || 'Could not track product.',
            rateLimited: response.status === 429
          };
        }
        if (mountedRef.current) {
          markFindTracked(find);
        }
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Could not track product.'
        };
      }
    },
    [markFindTracked]
  );

  async function handleTrack(find: SeriesFindView) {
    if (readOnly || trackingId || bulkTracking) return;
    setTrackingId(find.id);
    setConfirmGroupKey(null);
    setRowErrors((prev) => {
      if (!(find.id in prev)) return prev;
      const next = { ...prev };
      delete next[find.id];
      return next;
    });

    const result = await trackSingleFind(find);
    if (!mountedRef.current) return;

    if (result.ok) {
      router.refresh();
    } else {
      setRowErrors((prev) => ({ ...prev, [find.id]: result.error }));
    }
    setTrackingId(null);
  }

  async function handleTrackAll(group: SeriesGroup) {
    if (readOnly || trackingId || bulkTracking) return;
    const batch = selectTrackAllBatch(group.finds);
    if (batch.length === 0) {
      setConfirmGroupKey(null);
      return;
    }

    setConfirmGroupKey(null);
    setBulkTracking({ groupKey: group.key, done: 0, total: batch.length });

    const summary = await runSequentialTrack(batch, trackSingleFind, {
      shouldStop: () => !mountedRef.current,
      onStart: (find) => {
        if (!mountedRef.current) return;
        setTrackingId(find.id);
        setRowErrors((prev) => {
          if (!(find.id in prev)) return prev;
          const next = { ...prev };
          delete next[find.id];
          return next;
        });
      },
      onError: (find, message) => {
        if (!mountedRef.current) return;
        setRowErrors((prev) => ({ ...prev, [find.id]: message }));
      },
      onProgress: (done, total) => {
        if (!mountedRef.current) return;
        setBulkTracking({ groupKey: group.key, done, total });
      }
    });

    if (!mountedRef.current) return;
    setTrackingId(null);
    setBulkTracking(null);
    if (summary.succeeded > 0) {
      router.refresh();
    }
  }

  const isTrackingAny = Boolean(trackingId || bulkTracking);

  return (
    <section id="follow-series" className={styles.section} aria-labelledby="follow-series-title">
      <div className={styles.head}>
        <h2 id="follow-series-title" className={styles.title}>
          Follow a series
          <InfoTip label="About following a series">
            New products that match appear here after the daily shop check. Turn on Auto-add to
            put them on your list.
          </InfoTip>
        </h2>
      </div>

      <div className={styles.panel}>
        <form className={styles.form} onSubmit={handleSubmit}>
          <label htmlFor={inputId} className="sr-only">
            Series or keyword
          </label>
          <input
            id={inputId}
            type="text"
            maxLength={40}
            className={styles.input}
            placeholder="Hot Wheels Premium, Makita 18V..."
            value={input}
            onChange={(event) => setInput(event.target.value)}
            disabled={readOnly || Boolean(savingLabel)}
          />
          <button
            type="submit"
            className={styles.followButton}
            disabled={readOnly || Boolean(savingLabel) || !input.trim()}
          >
            {savingLabel === input.trim() && input.trim() ? (
              <LoaderCircle className="spin" size={16} aria-hidden="true" />
            ) : (
              <Plus size={16} aria-hidden="true" />
            )}
            Follow
          </button>
        </form>

        {suggestions.length > 0 ? (
          <div className={styles.suggestions} aria-label="Suggested series">
            {suggestions.map((label) => (
              <button
                key={label}
                type="button"
                className={styles.suggestionChip}
                disabled={readOnly || Boolean(savingLabel)}
                onClick={() => void addFollow(label)}
              >
                <Plus size={14} aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        ) : null}

        {error ? (
          <p className={styles.errorBanner} role="alert">
            {error}
          </p>
        ) : null}

        {follows.length > 0 ? (
          <ul className={styles.followedList} aria-label="Followed series">
            {follows.map((follow) => {
              const busy = busyKey === follow.key;
              return (
                <li key={follow.key} className={styles.followChip}>
                  <span className={styles.followLabel}>{follow.label}</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={follow.autoAdd}
                    aria-label={`Auto-add ${follow.label}`}
                    className={styles.switchButton}
                    disabled={readOnly || busy}
                    onClick={() => void handleToggleAutoAdd(follow)}
                  >
                    <span>Auto-add</span>
                    <span className={styles.switchTrack} aria-hidden="true">
                      <span className={styles.switchThumb} />
                    </span>
                  </button>
                  <button
                    type="button"
                    className={styles.removeButton}
                    aria-label={`Unfollow ${follow.label}`}
                    disabled={readOnly || busy}
                    onClick={() => void handleRemove(follow)}
                  >
                    <X size={15} aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        ) : null}

        {!loading && follows.length > 0 ? (
          <div className={styles.findsBlock}>
            <h3 className={styles.subhead}>New in shops</h3>
            {seriesGroups.length === 0 ? (
              <p className={styles.emptyLine}>
                Nothing new yet. Shops are checked once a day.
              </p>
            ) : (
              <div className={styles.groupsList}>
                {seriesGroups.map((group) => {
                  const isOpen = Boolean(openGroups[group.key]);
                  const buttonId = `${groupIdPrefix}-btn-${group.key}`;
                  const panelId = `${groupIdPrefix}-panel-${group.key}`;
                  const counts = formatGroupCounts(group);
                  const isConfirming = confirmGroupKey === group.key;
                  const isRunningThis = bulkTracking?.groupKey === group.key;

                  return (
                    <div key={group.key} className={styles.group}>
                      <h4 className={styles.groupHeading}>
                        <button
                          id={buttonId}
                          type="button"
                          className={styles.groupToggle}
                          aria-expanded={isOpen}
                          aria-controls={panelId}
                          onClick={() => toggleGroup(group.key)}
                        >
                          <ChevronRight
                            size={16}
                            className={`${styles.groupChevron} ${isOpen ? styles.groupChevronOpen : ''}`}
                            aria-hidden="true"
                          />
                          <span className={styles.groupName}>{group.line}</span>
                          {counts ? (
                            <>
                              <span className={styles.groupDot} aria-hidden="true">
                                ·
                              </span>
                              <span className={styles.groupCounts}>{counts}</span>
                            </>
                          ) : null}
                        </button>
                      </h4>

                      <div
                        id={panelId}
                        role="region"
                        aria-labelledby={buttonId}
                        className={styles.groupBody}
                        hidden={!isOpen}
                      >
                        {isOpen ? (
                          <>
                            <ul className={styles.findsGrid}>
                              {group.finds.map((entry) => (
                                <FindRow
                                  key={entry.find.id}
                                  entry={entry}
                                  readOnly={readOnly}
                                  tracking={trackingId === entry.find.id}
                                  disabled={isTrackingAny}
                                  rowError={rowErrors[entry.find.id] ?? null}
                                  onTrack={(target) => void handleTrack(target)}
                                />
                              ))}
                            </ul>

                            {group.newCount > 0 || isRunningThis ? (
                              <div className={styles.groupFooter}>
                                {isRunningThis && bulkTracking ? (
                                  <span
                                    className={styles.trackAllProgress}
                                    role="status"
                                    aria-live="polite"
                                  >
                                    <LoaderCircle className="spin" size={14} aria-hidden="true" />
                                    Tracking {Math.min(bulkTracking.done + 1, bulkTracking.total)}{' '}
                                    of {bulkTracking.total}...
                                  </span>
                                ) : isConfirming ? (
                                  <>
                                    <button
                                      type="button"
                                      className={styles.trackAllConfirm}
                                      disabled={readOnly || isTrackingAny}
                                      onClick={() => void handleTrackAll(group)}
                                    >
                                      {trackAllButtonLabel(group.newCount, true)}
                                    </button>
                                    <button
                                      type="button"
                                      className={styles.trackAllCancel}
                                      disabled={isTrackingAny}
                                      onClick={() => setConfirmGroupKey(null)}
                                    >
                                      Cancel
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    className={styles.trackAllButton}
                                    disabled={readOnly || isTrackingAny}
                                    onClick={() => setConfirmGroupKey(group.key)}
                                  >
                                    {trackAllButtonLabel(group.newCount, false)}
                                  </button>
                                )}
                              </div>
                            ) : null}
                          </>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : null}
      </div>
    </section>
  );
}

/**
 * Compact home-page card showing up to 3 series group summaries and up to 3 newest
 * untracked finds from the last 14 days. Hidden when the user has no follows or recent finds.
 */
export function NewInShopsDigest({
  readOnly = false,
  trackedProducts,
  initialFollows
}: {
  readOnly?: boolean;
  trackedProducts?: readonly TrackedProductRef[];
  initialFollows?: FollowsResponse;
}) {
  const router = useRouter();
  const hasInitialFollows = initialFollows !== undefined;
  const [data, setData] = useState<FollowsResponse | null>(initialFollows ?? null);
  const [trackingId, setTrackingId] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (hasInitialFollows) return;
    const controller = new AbortController();
    fetch('/api/follows', { cache: 'no-store', signal: controller.signal })
      .then((res) => (res.ok ? (res.json() as Promise<FollowsResponse>) : null))
      .then((payload) => {
        if (payload) setData(payload);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [hasInitialFollows]);

  const digest = useMemo(
    () =>
      data && data.follows.length > 0
        ? selectHomeDigestGroups(data.follows, data.finds, { trackedProducts })
        : null,
    [data, trackedProducts]
  );

  if (!digest || digest.total === 0) return null;

  async function handleTrack(find: SeriesFindView) {
    if (readOnly || trackingId) return;
    setTrackingId(find.id);
    setRowErrors((prev) => {
      if (!(find.id in prev)) return prev;
      const next = { ...prev };
      delete next[find.id];
      return next;
    });
    try {
      const response = await fetch('/api/follows/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ findId: find.id })
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setRowErrors((prev) => ({
          ...prev,
          [find.id]: payload.error || 'Could not track product.'
        }));
        return;
      }
      const targetUrl = cleanHttpUrl(find.url) || find.url;
      setData((prev) =>
        prev
          ? {
              ...prev,
              finds: prev.finds.map((entry) =>
                entry.id === find.id || (cleanHttpUrl(entry.url) || entry.url) === targetUrl
                  ? { ...entry, tracked: true }
                  : entry
              )
            }
          : prev
      );
      router.refresh();
    } catch {
      setRowErrors((prev) => ({ ...prev, [find.id]: 'Could not track product.' }));
    } finally {
      setTrackingId(null);
    }
  }

  return (
    <section className={`${styles.homeCard} glass-surface`} aria-labelledby="new-in-shops-title">
      <header className={styles.homeHead}>
        <h2 id="new-in-shops-title" className={styles.homeTitle}>
          <Sparkles size={16} aria-hidden="true" />
          New in shops ({digest.total})
        </h2>
        <Link href="/add#follow-series" className={styles.homeLink}>
          See all
          <ArrowRight size={14} aria-hidden="true" />
        </Link>
      </header>
      {digest.groups.length > 0 ? (
        <ul className={styles.homeGroups} aria-label="Series with new finds">
          {digest.groups.map((group) => (
            <li key={group.key} className={styles.homeGroupChip}>
              <span className={styles.homeGroupLine}>{group.line}</span>
              <span className={styles.homeGroupDot} aria-hidden="true">
                ·
              </span>
              <span className={styles.homeGroupCount}>{group.newCount} new</span>
            </li>
          ))}
        </ul>
      ) : null}
      <ul className={styles.homeList}>
        {digest.items.map((entry) => (
          <FindRow
            key={entry.find.id}
            entry={entry}
            readOnly={readOnly}
            tracking={trackingId === entry.find.id}
            disabled={Boolean(trackingId)}
            rowError={rowErrors[entry.find.id] ?? null}
            onTrack={(target) => void handleTrack(target)}
            compact
          />
        ))}
      </ul>
    </section>
  );
}
