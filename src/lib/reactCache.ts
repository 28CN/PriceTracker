import * as React from 'react';

type CacheFactory = <A extends unknown[], R>(fn: (...args: A) => R) => (...args: A) => R;

/**
 * Per-request memoisation using Next.js 15's bundled React.cache() inside
 * Server Components, falling back to pass-through under React 18 (e.g. Vitest).
 */
export function requestCache<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const cacheFn = (React as unknown as { cache?: CacheFactory }).cache;
  return typeof cacheFn === 'function' ? cacheFn(fn) : fn;
}
