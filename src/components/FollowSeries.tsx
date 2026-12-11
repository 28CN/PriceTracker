'use client';

import { ArrowRight, LoaderCircle, Package, Plus, Sparkles, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useCallback, useEffect, useId, useMemo, useState } from 'react';

import InfoTip from '@/components/InfoTip';
import RetailerLogo from '@/components/RetailerLogo';
import {
  availableSuggestions,
  groupFindsByFollow,
  isNewFind,
  resolveFindThumb,
  selectHomeDigestFinds,
  type FollowPref,
  type FollowsResponse,
  type SeriesFindView
} from '@/lib/follows';
import { formatMoney } from '@/lib/format';
import { cleanHttpUrl } from '@/lib/productUrl';

import styles from './FollowSeries.module.css';

function FindThumb({ find }: { find: SeriesFindView }) {
  const [broken, setBroken] = useState(false);
  const display = resolveFindThumb(find, broken);

  if (display.kind === 'image') {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- external retailer product thumbnail
      <img
        src={display.src}
        alt=""
        width={44}
        height={44}
        className={styles.thumb}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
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
  find,
  readOnly,
  tracking,
  onTrack,
  compact = false
}: {
  find: SeriesFindView;
  readOnly: boolean;
  tracking: boolean;
  onTrack: (find: SeriesFindView) => void;
  compact?: boolean;
}) {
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
          {fresh ? <span className={styles.newTag}>New</span> : null}
        </div>
      </div>
      {find.tracked ? (
        <span className={styles.trackedBadge}>On your list</span>
      ) : (
        <button
          type="button"
          className={styles.trackButton}
          disabled={readOnly || tracking}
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

export default function FollowSeries({ readOnly = false }: { readOnly?: boolean }) {
  const router = useRouter();
  const inputId = useId();
  const [follows, setFollows] = useState<FollowPref[]>([]);
  const [finds, setFinds] = useState<SeriesFindView[]>([]);
  const [loading, setLoading] = useState(true);
  const [input, setInput] = useState('');
  const [savingLabel, setSavingLabel] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [trackingId, setTrackingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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
  const groupedFinds = useMemo(() => groupFindsByFollow(follows, finds), [follows, finds]);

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

  async function handleTrack(find: SeriesFindView) {
    if (readOnly || trackingId) return;
    setTrackingId(find.id);
    setError(null);

    try {
      const response = await fetch('/api/follows/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ findId: find.id })
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        throw new Error(data.error || 'Could not track product.');
      }
      const targetUrl = cleanHttpUrl(find.url) || find.url;
      setFinds((prev) =>
        prev.map((entry) =>
          entry.id === find.id || (cleanHttpUrl(entry.url) || entry.url) === targetUrl
            ? { ...entry, tracked: true }
            : entry
        )
      );
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not track product.');
    } finally {
      setTrackingId(null);
    }
  }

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
            {groupedFinds.length === 0 ? (
              <p className={styles.emptyLine}>
                Nothing new yet. Shops are checked once a day.
              </p>
            ) : (
              groupedFinds.map(({ follow, finds: groupFinds }) => (
                <div key={follow.key} className={styles.group}>
                  <h4 className={styles.groupTitle}>{follow.label}</h4>
                  <ul className={styles.findsGrid}>
                    {groupFinds.map((find) => (
                      <FindRow
                        key={find.id}
                        find={find}
                        readOnly={readOnly}
                        tracking={trackingId === find.id}
                        onTrack={(target) => void handleTrack(target)}
                      />
                    ))}
                  </ul>
                </div>
              ))
            )}
          </div>
        ) : null}
      </div>
    </section>
  );
}

/**
 * Compact home-page card showing up to 3 newest untracked finds from the last 14 days.
 * Hidden when the user has no follows or no recent untracked finds.
 */
export function NewInShopsDigest({ readOnly = false }: { readOnly?: boolean }) {
  const router = useRouter();
  const [data, setData] = useState<FollowsResponse | null>(null);
  const [trackingId, setTrackingId] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/follows', { cache: 'no-store', signal: controller.signal })
      .then((res) => (res.ok ? (res.json() as Promise<FollowsResponse>) : null))
      .then((payload) => {
        if (payload) setData(payload);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const digest = useMemo(
    () => (data && data.follows.length > 0 ? selectHomeDigestFinds(data.finds) : null),
    [data]
  );

  if (!digest || digest.total === 0) return null;

  async function handleTrack(find: SeriesFindView) {
    if (readOnly || trackingId) return;
    setTrackingId(find.id);
    try {
      const response = await fetch('/api/follows/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ findId: find.id })
      });
      if (!response.ok) return;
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
      <ul className={styles.homeList}>
        {digest.items.map((find) => (
          <FindRow
            key={find.id}
            find={find}
            readOnly={readOnly}
            tracking={trackingId === find.id}
            onTrack={(target) => void handleTrack(target)}
            compact
          />
        ))}
      </ul>
    </section>
  );
}
