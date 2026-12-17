'use client';

import {
  Bookmark,
  BookOpen,
  Clock,
  Download,
  Fuel,
  LogOut,
  Settings,
  Store,
  TrendingDown,
  UserRound
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

import CurrencyToggle from './CurrencyToggle';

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
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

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
          <Link href="/collection" onClick={() => setOpen(false)}>
            <Bookmark size={15} aria-hidden="true" />
            Collection
          </Link>
          <Link href="/today" onClick={() => setOpen(false)}>
            <Store size={15} aria-hidden="true" />
            At a shop
          </Link>
          <Link href="/fuel" onClick={() => setOpen(false)}>
            <Fuel size={15} aria-hidden="true" />
            Perth fuel
          </Link>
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
