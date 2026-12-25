'use client';

import { CheckCircle2, LoaderCircle, Puzzle } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { connectReturnPath } from '@/lib/extensionReturn';

type ConnectState = 'waiting' | 'connected' | 'missing' | 'error';

export default function ExtensionConnectClient({
  username,
  next = ''
}: {
  username: string;
  /** Same-site path to continue to once connected (already checked on the server). */
  next?: string;
}) {
  const router = useRouter();
  const safeReturn = connectReturnPath(next);
  const [state, setState] = useState<ConnectState>('waiting');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const origin = window.location.origin;
    let settled = false;

    const timer = window.setTimeout(() => {
      if (!settled) setState('missing');
    }, 4000);

    function onMessage(event: MessageEvent) {
      if (event.origin !== origin) return;
      const data = event.data as { type?: string; error?: string } | null;
      if (!data || typeof data !== 'object') return;

      if (data.type === 'pt-ext-connected') {
        settled = true;
        window.clearTimeout(timer);
        setState('connected');
      } else if (data.type === 'pt-ext-connect-error') {
        settled = true;
        window.clearTimeout(timer);
        setErrorMessage(
          typeof data.error === 'string' && data.error ? data.error : 'Could not connect.'
        );
        setState('error');
      }
    }

    window.addEventListener('message', onMessage);
    // Notify an already-loaded extension or userscript bridge on this origin.
    window.postMessage({ type: 'pt-ext-connect-request' }, origin);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('message', onMessage);
    };
  }, []);

  // Came here from a shop page: go on to the product picker instead of stopping here.
  useEffect(() => {
    if (state !== 'connected' || !safeReturn) return;
    const timer = window.setTimeout(() => router.replace(safeReturn), 700);
    return () => window.clearTimeout(timer);
  }, [state, safeReturn, router]);

  function retry() {
    setErrorMessage(null);
    setState('waiting');
    window.postMessage({ type: 'pt-ext-connect-request' }, window.location.origin);
    window.setTimeout(() => {
      setState((prev) => (prev === 'waiting' ? 'missing' : prev));
    }, 4000);
  }

  return (
    <section
      className="about-section glass-surface"
      data-pt-extension-connect="ready"
      data-pt-extension-state={state}
      aria-live="polite"
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', marginBottom: 'var(--space-3)' }}>
        <Puzzle size={20} aria-hidden="true" style={{ color: 'var(--brand)' }} />
        <h1 style={{ margin: 0, fontSize: 'var(--fs-lg)' }}>Connect extension</h1>
      </div>

      {state === 'waiting' ? (
        <p role="status" style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
          <LoaderCircle size={16} aria-hidden="true" className="spin" />
          <span>Connecting the extension to <strong>{username}</strong>…</span>
        </p>
      ) : null}

      {state === 'connected' ? (
        <div role="status">
          <p style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', color: 'var(--success)', fontWeight: 600 }}>
            <CheckCircle2 size={18} aria-hidden="true" />
            <span>{safeReturn ? 'Connected ✓ — taking you back…' : 'Connected ✓ — you can close this tab.'}</span>
          </p>
          <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap', marginTop: 'var(--space-3)' }}>
            {safeReturn ? (
              <Link className="button primary" href={safeReturn}>
                Continue
              </Link>
            ) : null}
            <Link className={safeReturn ? 'button secondary' : 'button primary'} href="/">
              My list
            </Link>
          </div>
        </div>
      ) : null}

      {state === 'missing' ? (
        <div>
          <p role="status">
            Extension not detected on this browser yet. Install the Chrome extension or userscript first, then try again.
          </p>
          <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap', marginTop: 'var(--space-3)' }}>
            <Link className="button primary" href="/install#track-any-shop">
              Install extension
            </Link>
            <button type="button" className="button secondary" onClick={retry}>
              Try again
            </button>
            {safeReturn ? (
              <Link className="button secondary" href={safeReturn}>
                Continue without it
              </Link>
            ) : null}
          </div>
        </div>
      ) : null}

      {state === 'error' ? (
        <div>
          <p className="form-error" role="alert">
            {errorMessage || 'Could not connect the extension.'}
          </p>
          <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap', marginTop: 'var(--space-3)' }}>
            <button type="button" className="button primary" onClick={retry}>
              Try again
            </button>
            <Link className="button secondary" href={safeReturn || '/'}>
              {safeReturn ? 'Continue' : 'My list'}
            </Link>
          </div>
        </div>
      ) : null}
    </section>
  );
}
