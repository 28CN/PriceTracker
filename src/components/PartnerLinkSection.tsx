'use client';

import { Check, Copy, Link2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { formatLastSeen } from '@/lib/format';
import InfoTip from './InfoTip';

export type ShareLinkStatus = {
  active: boolean;
  createdAt: string | null;
  lastViewedAt: string | null;
};

const EMPTY_STATUS: ShareLinkStatus = {
  active: false,
  createdAt: null,
  lastViewedAt: null
};

export default function PartnerLinkSection({
  initial,
  isDemo = false
}: {
  initial?: ShareLinkStatus;
  isDemo?: boolean;
}) {
  const [status, setStatus] = useState<ShareLinkStatus>(initial ?? EMPTY_STATUS);
  const [loading, setLoading] = useState(!initial && !isDemo);
  const [freshUrl, setFreshUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState<'create' | 'revoke' | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const urlInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (isDemo || initial !== undefined) return;
    let active = true;
    void (async () => {
      try {
        const response = await fetch('/api/account/share-link');
        if (!response.ok) return;
        const data = (await response.json()) as Partial<ShareLinkStatus>;
        if (!active) return;
        setStatus({
          active: data.active === true,
          createdAt: typeof data.createdAt === 'string' ? data.createdAt : null,
          lastViewedAt: typeof data.lastViewedAt === 'string' ? data.lastViewedAt : null
        });
      } catch {
        // Leave default inactive state; user can still retry by creating a link.
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [initial, isDemo]);

  if (isDemo) return null;

  async function createLink() {
    setBusy('create');
    setError(null);
    setCopied(false);
    try {
      const response = await fetch('/api/account/share-link', { method: 'POST' });
      const result = (await response.json().catch(() => null)) as
        | { url?: string; error?: string }
        | null;
      if (!response.ok || !result?.url) {
        setError(result?.error || 'Could not create link.');
        return;
      }
      setFreshUrl(result.url);
      setStatus({
        active: true,
        createdAt: new Date().toISOString(),
        lastViewedAt: null
      });
    } catch {
      setError('Could not connect. Try again.');
    } finally {
      setBusy(null);
    }
  }

  async function turnOff() {
    if (!window.confirm('Turn off this link? Anyone using it will lose access.')) return;
    setBusy('revoke');
    setError(null);
    setCopied(false);
    try {
      const response = await fetch('/api/account/share-link', { method: 'DELETE' });
      const result = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setError(result?.error || 'Could not turn off link.');
        return;
      }
      setFreshUrl(null);
      setStatus(EMPTY_STATUS);
    } catch {
      setError('Could not connect. Try again.');
    } finally {
      setBusy(null);
    }
  }

  async function copyUrl() {
    if (!freshUrl) return;
    setError(null);
    try {
      await navigator.clipboard.writeText(freshUrl);
      setCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopied(false);
      }, 2000);
    } catch {
      urlInputRef.current?.focus();
      urlInputRef.current?.select();
      setError('Could not copy automatically. Copy the selected link.');
    }
  }

  const createdLabel = formatLastSeen(status.createdAt);
  const viewedLabel = formatLastSeen(status.lastViewedAt);

  return (
    <section className="settings-section partner-link-section" id="partner-link">
      <div className="partner-link-heading">
        <h2 className="section-heading-icon">
          <Link2 size={18} aria-hidden="true" />
          Partner link
        </h2>
        <InfoTip label="About partner link">
          Anyone with this link can see your list, saved trip, and wanted items, but cannot change anything.
        </InfoTip>
      </div>

      {loading ? (
        <p className="partner-link-meta" role="status">Checking link…</p>
      ) : freshUrl ? (
        <>
          <div className="partner-link-url-row">
            <input
              ref={urlInputRef}
              type="text"
              value={freshUrl}
              readOnly
              aria-label="Partner link"
              onFocus={(event) => event.currentTarget.select()}
            />
            <button
              type="button"
              className="button secondary"
              onClick={copyUrl}
              disabled={busy !== null}
            >
              {copied ? (
                <><Check size={15} aria-hidden="true" /> Copied</>
              ) : (
                <><Copy size={15} aria-hidden="true" /> Copy</>
              )}
            </button>
          </div>
          <div className="partner-link-actions">
            <button
              type="button"
              className="button secondary"
              onClick={turnOff}
              disabled={busy !== null}
            >
              {busy === 'revoke' ? 'Turning off…' : 'Turn off'}
            </button>
          </div>
        </>
      ) : status.active ? (
        <>
          <p className="partner-link-status">
            <strong>Link is on</strong>
            {createdLabel || viewedLabel ? (
              <span className="partner-link-meta">
                {createdLabel ? (
                  <>
                    Created{' '}
                    <time dateTime={status.createdAt ?? undefined} suppressHydrationWarning>
                      {createdLabel}
                    </time>
                  </>
                ) : null}
                {createdLabel && viewedLabel ? ' · ' : null}
                {viewedLabel ? (
                  <>
                    Last viewed{' '}
                    <time dateTime={status.lastViewedAt ?? undefined} suppressHydrationWarning>
                      {viewedLabel}
                    </time>
                  </>
                ) : null}
              </span>
            ) : null}
          </p>
          <div className="partner-link-actions">
            <button
              type="button"
              className="button secondary"
              onClick={createLink}
              disabled={busy !== null}
            >
              {busy === 'create' ? 'Creating…' : 'New link'}
            </button>
            <button
              type="button"
              className="button secondary"
              onClick={turnOff}
              disabled={busy !== null}
            >
              {busy === 'revoke' ? 'Turning off…' : 'Turn off'}
            </button>
          </div>
        </>
      ) : (
        <div className="partner-link-actions">
          <button
            type="button"
            className="button secondary"
            onClick={createLink}
            disabled={busy !== null}
          >
            {busy === 'create' ? 'Creating…' : 'Create link'}
          </button>
        </div>
      )}

      {error ? (
        <div className="form-error" role="alert">
          {error}
        </div>
      ) : null}
    </section>
  );
}
