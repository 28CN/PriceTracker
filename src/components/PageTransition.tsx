'use client';

import { usePathname } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type AnimationEvent,
  type ReactNode
} from 'react';

import {
  PAGE_TRANSITION_MS,
  prefersReducedMotion,
  shouldAnimateRouteChange
} from '@/lib/motion';

import styles from './PageTransition.module.css';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

/**
 * Wraps `#main-content` so client-side App Router navigations get a short,
 * calm rise-and-fade entrance (260ms, transform + opacity only) without
 * delaying initial SSR/hydration LCP or leaving a resting transform on the page.
 */
export default function PageTransition({ children }: { children: ReactNode }) {
  const pathname = usePathname() || '/';
  const prevPathRef = useRef<string | null>(pathname);
  const [wave, setWave] = useState<0 | 1 | 2>(0);

  useIsomorphicLayoutEffect(() => {
    const previous = prevPathRef.current;
    prevPathRef.current = pathname;
    if (!shouldAnimateRouteChange(previous, pathname, prefersReducedMotion())) {
      return;
    }
    setWave((current) => (current === 1 ? 2 : 1));
  }, [pathname]);

  useEffect(() => {
    if (wave === 0) return;
    const id = window.setTimeout(() => setWave(0), PAGE_TRANSITION_MS + 30);
    return () => window.clearTimeout(id);
  }, [wave]);

  const handleAnimationEnd = useCallback((event: AnimationEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    setWave(0);
  }, []);

  const enterClass =
    wave === 1 ? ` ${styles.pageEnterA}` : wave === 2 ? ` ${styles.pageEnterB}` : '';

  return (
    <div
      id="main-content"
      className={`page${enterClass}`}
      tabIndex={-1}
      onAnimationEnd={wave !== 0 ? handleAnimationEnd : undefined}
    >
      {children}
    </div>
  );
}
