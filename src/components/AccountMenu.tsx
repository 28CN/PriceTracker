'use client';

import {
  Bookmark,
  BookOpen,
  CarFront,
  ChevronDown,
  Clock,
  Columns2,
  Download,
  FlaskConical,
  Fuel,
  LogOut,
  ScanBarcode,
  Settings,
  Star,
  Store,
  TrendingDown,
  UserRound,
  type LucideIcon
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

import { EXPERIMENTAL_FEATURE_META, type ExperimentalFeatureKey } from '@/lib/experimental';

import CurrencyToggle from './CurrencyToggle';
import { useExperimental } from './ExperimentalProvider';

const EXPERIMENTAL_ICONS: Record<ExperimentalFeatureKey, LucideIcon> = {
  diecastBoard: CarFront,
  collection: Bookmark,
  atAShop: Store,
  perthFuel: Fuel,
  scanLookup: ScanBarcode,
  savedCompare: Columns2,
  dealsWorthALook: Star
};

export default function AccountMenu({
  username,
  displayName,
  publicSlug,
  hideSettings = false
}: {
  username: string;
  displayName: string | null;
  publicSlug: string | null;
  hideSettings?: boolean;
}) {
  const { experimental } = useExperimental();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const enabledExperimental = EXPERIMENTAL_FEATURE_META.filter(
    (item) => experimental[item.key]
  ).map((item) => ({
    ...item,
    Icon: EXPERIMENTAL_ICONS[item.key]
  }));

  useEffect(() => {
    if (!open) return;

    function onPointerDown(event: MouseEvent) {
      const node = wrapRef.current;
      if (node && !node.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }

    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  async function logout() {
    setPending(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
      window.location.assign('/login');
    } catch {
      setPending(false);
    }
  }

  return (
    <div className="account-menu panel-wrap" ref={wrapRef}>
      <button
        ref={triggerRef}
        type="button"
        className={`icon-button account-trigger${open ? ' is-open' : ''}`}
        aria-label="Open account menu"
        aria-expanded={open}
        title="Account"
        onClick={() => setOpen((current) => !current)}
      >
        <UserRound size={18} aria-hidden="true" />
      </button>
      {open ? (
        <div className="panel account-menu-panel">
          <div className="account-menu-identity">
            <div>
              <strong>{displayName || username}</strong>
              <span>@{username}</span>
            </div>
            {/* Decorative Pip; the menu only renders once opened. */}
            {/* eslint-disable-next-line @next/next/no-img-element -- tiny pre-sized local WebP */}
            <img className="pip-peek account-menu-pip" src="/mascot/pip-peek.webp" width={75} height={96} alt="" aria-hidden="true" decoding="async" />
          </div>
          <Link href="/watch" onClick={() => setOpen(false)}>
            <TrendingDown size={15} aria-hidden="true" />
            Price watch
          </Link>
          <Link href="/activity" onClick={() => setOpen(false)}>
            <Clock size={15} aria-hidden="true" />
            Activity
          </Link>
          {enabledExperimental.length > 0 ? (
            <details className="account-menu-experimental">
              <summary className="account-menu-experimental-toggle">
                <span className="account-menu-experimental-label">
                  <FlaskConical size={15} aria-hidden="true" />
                  Experimental
                </span>
                <ChevronDown size={14} className="account-menu-chevron" aria-hidden="true" />
              </summary>
              <div className="account-menu-experimental-list">
                {enabledExperimental.map((item) => (
                  <Link key={item.key} href={item.href} onClick={() => setOpen(false)}>
                    <item.Icon size={15} aria-hidden="true" />
                    {item.menuLabel}
                  </Link>
                ))}
                {hideSettings ? null : (
                  <Link
                    href="/account#experimental-features"
                    className="account-menu-experimental-manage"
                    onClick={() => setOpen(false)}
                  >
                    <Settings size={14} aria-hidden="true" />
                    Manage switches
                  </Link>
                )}
              </div>
            </details>
          ) : null}
          <hr className="account-menu-divider" />
          <CurrencyToggle variant="menu" />
          {hideSettings ? null : (
            <Link href="/account" onClick={() => setOpen(false)}>
              <Settings size={15} aria-hidden="true" />
              Account settings
            </Link>
          )}
          {publicSlug ? (
            <Link href={`/${publicSlug}`} onClick={() => setOpen(false)}>
              <UserRound size={15} aria-hidden="true" />
              Public profile
            </Link>
          ) : null}
          <Link href="/about" className="account-menu-about" onClick={() => setOpen(false)}>
            <BookOpen size={15} aria-hidden="true" />
            Guide
          </Link>
          <Link href="/install" className="account-menu-about" onClick={() => setOpen(false)}>
            <Download size={15} aria-hidden="true" />
            Install app
          </Link>
          <button type="button" onClick={logout} disabled={pending}>
            <LogOut size={15} aria-hidden="true" />
            {pending ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
      ) : null}
    </div>
  );
}
