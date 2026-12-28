'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef } from 'react';

import {
  PAGE_TRANSITION_MS,
  prefersReducedMotion,
  shouldAnimateRouteChange
} from '@/lib/motion';

import styles from './PageTransition.module.css';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

/**
 * Toggles a short, calm rise-and-fade entrance (260ms, transform + opacity only)
 * on `#main-content` during client-side App Router navigations while keeping
 * `#main-content` a pure Server Component wrapper so streaming hydration never
 * races `usePathname()` updates.
 */
export default function PageTransition({
  targetId = 'main-content'
}: {
  targetId?: string;
}) {
  const pathname = usePathname() || '/';
  const prevPathRef = useRef<string | null>(pathname);
  const waveRef = useRef<1 | 2>(1);

  useIsomorphicLayoutEffect(() => {
    const previous = prevPathRef.current;
    prevPathRef.current = pathname;
    if (!shouldAnimateRouteChange(previous, pathname, prefersReducedMotion())) {
      return;
    }
    const el = document.getElementById(targetId);
    if (!el) return;

    const nextWave: 1 | 2 = waveRef.current === 1 ? 2 : 1;
    waveRef.current = nextWave;
    const cls = nextWave === 1 ? styles.pageEnterA : styles.pageEnterB;

    el.classList.remove(styles.pageEnterA, styles.pageEnterB);
    el.classList.add(cls);

    const clear = () => {
      el.classList.remove(styles.pageEnterA, styles.pageEnterB);
    };
    const onEnd = (event: AnimationEvent) => {
      if (event.target !== el) return;
      clear();
    };

    el.addEventListener('animationend', onEnd);
    const timer = window.setTimeout(clear, PAGE_TRANSITION_MS + 30);
    return () => {
      el.removeEventListener('animationend', onEnd);
      window.clearTimeout(timer);
      clear();
    };
  }, [pathname, targetId]);

  return null;
}
