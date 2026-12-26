'use client';

import { useEffect } from 'react';

/**
 * A later client navigation can lose to an earlier one when the earlier RSC
 * response arrives late. The URL stays on the later page, but the earlier
 * page is painted (Deals over Hunt). A full navigation cancels the earlier
 * request, so a rapid second tap wins.
 */
const RAPID_MS = 1500;

let lastNavAt = 0;
let lastNavPath = '';
let installed = false;

function internalPath(anchor: HTMLAnchorElement): string | null {
  if (anchor.target && anchor.target !== '_self') return null;
  if (anchor.hasAttribute('download')) return null;
  const href = anchor.getAttribute('href');
  if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:')) return null;
  let url: URL;
  try {
    url = new URL(anchor.href, window.location.href);
  } catch {
    return null;
  }
  if (url.origin !== window.location.origin) return null;
  return url.pathname + url.search;
}

function onClick(event: MouseEvent) {
  if (event.defaultPrevented || event.button !== 0) return;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const target = event.target;
  if (!(target instanceof Element)) return;
  const anchor = target.closest('a');
  if (!(anchor instanceof HTMLAnchorElement)) return;
  const next = internalPath(anchor);
  if (!next) return;
  const current = window.location.pathname + window.location.search;
  if (next === current) return;

  const now = Date.now();
  const rapid = lastNavAt > 0 && now - lastNavAt < RAPID_MS && lastNavPath !== next;
  lastNavAt = now;
  lastNavPath = next;
  if (!rapid) return;

  event.preventDefault();
  event.stopPropagation();
  window.location.assign(next);
}

export default function NavRaceGuard() {
  useEffect(() => {
    if (installed) return;
    installed = true;
    document.addEventListener('click', onClick, true);
    return () => {
      document.removeEventListener('click', onClick, true);
      installed = false;
    };
  }, []);
  return null;
}
