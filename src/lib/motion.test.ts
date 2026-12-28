import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  canPrepareGoalCelebration,
  claimGoalCelebration,
  clamp01,
  easeOutCubic,
  GOAL_PRICE_MOTION_MS,
  goalCelebrationKey,
  interpolateCount,
  MAX_GOAL_CELEBRATIONS_PER_LOAD,
  minChForCount,
  PAGE_TRANSITION_MS,
  recordBurstClick,
  shouldAnimateRouteChange,
  type GoalCelebrationStorage
} from './motion';

describe('clamp01', () => {
  it('clamps out-of-range and non-finite inputs', () => {
    expect(clamp01(-0.5)).toBe(0);
    expect(clamp01(0)).toBe(0);
    expect(clamp01(0.42)).toBe(0.42);
    expect(clamp01(1)).toBe(1);
    expect(clamp01(2.5)).toBe(1);
    expect(clamp01(Number.NaN)).toBe(0);
    expect(clamp01(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe('easeOutCubic', () => {
  it('starts at 0, ends at 1, and decelerates monotonically', () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(-1)).toBe(0);
    expect(easeOutCubic(2)).toBe(1);

    const quarter = easeOutCubic(0.25);
    const half = easeOutCubic(0.5);
    const threeQuarters = easeOutCubic(0.75);

    expect(quarter).toBeGreaterThan(0.25);
    expect(half).toBeCloseTo(0.875, 6);
    expect(threeQuarters).toBeGreaterThan(half);
    expect(threeQuarters).toBeLessThan(1);
  });
});

describe('interpolateCount', () => {
  it('counts up from 0 with ease-out rounding', () => {
    expect(interpolateCount(0, 20, 0)).toBe(0);
    expect(interpolateCount(0, 20, 0.5)).toBe(18);
    expect(interpolateCount(0, 20, 1)).toBe(20);
  });

  it('supports counting down and between arbitrary values', () => {
    expect(interpolateCount(10, 4, 0)).toBe(10);
    expect(interpolateCount(10, 4, 0.5)).toBe(5);
    expect(interpolateCount(10, 4, 1)).toBe(4);
  });

  it('clamps progress outside 0..1 and avoids -0', () => {
    expect(interpolateCount(0, 10, -0.2)).toBe(0);
    expect(interpolateCount(0, 10, 1.5)).toBe(10);
    expect(Object.is(interpolateCount(-0, 0, 0.5), -0)).toBe(false);
    expect(interpolateCount(Number.NaN, 5, 1)).toBe(5);
  });

  it('accepts a custom easing function', () => {
    const linear = (t: number) => t;
    expect(interpolateCount(0, 100, 0.25, linear)).toBe(25);
    expect(interpolateCount(0, 100, 0.5, linear)).toBe(50);
  });
});

describe('minChForCount', () => {
  it('returns digit width of the rounded target value', () => {
    expect(minChForCount(0)).toBe(1);
    expect(minChForCount(9)).toBe(1);
    expect(minChForCount(10)).toBe(2);
    expect(minChForCount(125)).toBe(3);
    expect(minChForCount(-5)).toBe(2);
    expect(minChForCount(Number.NaN)).toBe(1);
  });
});

describe('recordBurstClick', () => {
  it('triggers on the 3rd click within the time window and resets', () => {
    const first = recordBurstClick([], 1000, 1500, 3);
    expect(first).toEqual({ next: [1000], triggered: false });

    const second = recordBurstClick(first.next, 1400, 1500, 3);
    expect(second).toEqual({ next: [1000, 1400], triggered: false });

    const third = recordBurstClick(second.next, 2200, 1500, 3);
    expect(third).toEqual({ next: [], triggered: true });
  });

  it('drops clicks older than the window', () => {
    const first = recordBurstClick([], 1000, 1500, 3);
    const second = recordBurstClick(first.next, 1500, 1500, 3);
    const third = recordBurstClick(second.next, 2800, 1500, 3);
    expect(third).toEqual({ next: [1500, 2800], triggered: false });

    const fourth = recordBurstClick(third.next, 2900, 1500, 3);
    expect(fourth).toEqual({ next: [], triggered: true });
  });
});

describe('goalCelebrationKey', () => {
  it('produces distinct keys per product id and formatted price', () => {
    expect(goalCelebrationKey('prod-1', 12.5)).toBe('pt:goal-burst:prod-1:12.50');
    expect(goalCelebrationKey('prod-1', 12)).toBe('pt:goal-burst:prod-1:12.00');
    expect(goalCelebrationKey('prod-2', 12.5)).toBe('pt:goal-burst:prod-2:12.50');
  });
});

function createMemoryStorage(): GoalCelebrationStorage & { dump: () => Record<string, string> } {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    dump: () => Object.fromEntries(map.entries())
  };
}

describe('canPrepareGoalCelebration & claimGoalCelebration', () => {
  it('plays once per product price and skips repeat encounters in the same session', () => {
    const storage = createMemoryStorage();

    expect(
      canPrepareGoalCelebration({
        hitsGoal: true,
        productId: 'prod-1',
        price: 8,
        reducedMotion: false,
        claimedThisLoad: 0,
        storage
      })
    ).toBe(true);

    const first = claimGoalCelebration({
      productId: 'prod-1',
      price: 8,
      reducedMotion: false,
      claimedThisLoad: 0,
      storage
    });
    expect(first).toEqual({
      claimed: true,
      nextClaimedThisLoad: 1,
      key: 'pt:goal-burst:prod-1:8.00'
    });
    expect(storage.dump()).toEqual({ 'pt:goal-burst:prod-1:8.00': '1' });

    // Same product and price will not prepare or claim again.
    expect(
      canPrepareGoalCelebration({
        hitsGoal: true,
        productId: 'prod-1',
        price: 8,
        reducedMotion: false,
        claimedThisLoad: first.nextClaimedThisLoad,
        storage
      })
    ).toBe(false);

    const repeat = claimGoalCelebration({
      productId: 'prod-1',
      price: 8,
      reducedMotion: false,
      claimedThisLoad: first.nextClaimedThisLoad,
      storage
    });
    expect(repeat.claimed).toBe(false);
    expect(repeat.nextClaimedThisLoad).toBe(1);

    // A different lower price on the same product is still allowed while under the cap.
    const newerPrice = claimGoalCelebration({
      productId: 'prod-1',
      price: 7.5,
      reducedMotion: false,
      claimedThisLoad: repeat.nextClaimedThisLoad,
      storage
    });
    expect(newerPrice.claimed).toBe(true);
    expect(newerPrice.nextClaimedThisLoad).toBe(2);
  });

  it('caps celebrations at MAX_GOAL_CELEBRATIONS_PER_LOAD (3) per load without burning unshown keys', () => {
    const storage = createMemoryStorage();
    expect(MAX_GOAL_CELEBRATIONS_PER_LOAD).toBe(3);

    let claimedCount = 0;
    for (const id of ['p1', 'p2', 'p3']) {
      const res = claimGoalCelebration({
        productId: id,
        price: 10,
        reducedMotion: false,
        claimedThisLoad: claimedCount,
        storage
      });
      expect(res.claimed).toBe(true);
      claimedCount = res.nextClaimedThisLoad;
    }
    expect(claimedCount).toBe(3);

    expect(
      canPrepareGoalCelebration({
        hitsGoal: true,
        productId: 'p4',
        price: 10,
        reducedMotion: false,
        claimedThisLoad: claimedCount,
        storage
      })
    ).toBe(false);

    const fourth = claimGoalCelebration({
      productId: 'p4',
      price: 10,
      reducedMotion: false,
      claimedThisLoad: claimedCount,
      storage
    });
    expect(fourth.claimed).toBe(false);
    expect(fourth.nextClaimedThisLoad).toBe(3);
    expect(storage.getItem('pt:goal-burst:p4:10.00')).toBeNull();
  });

  it('stays completely off when prefers-reduced-motion is active or card is not below goal', () => {
    const storage = createMemoryStorage();

    expect(
      canPrepareGoalCelebration({
        hitsGoal: false,
        productId: 'p1',
        price: 10,
        reducedMotion: false,
        claimedThisLoad: 0,
        storage
      })
    ).toBe(false);

    expect(
      canPrepareGoalCelebration({
        hitsGoal: true,
        productId: 'p1',
        price: 10,
        reducedMotion: true,
        claimedThisLoad: 0,
        storage
      })
    ).toBe(false);

    const reduced = claimGoalCelebration({
      productId: 'p1',
      price: 10,
      reducedMotion: true,
      claimedThisLoad: 0,
      storage
    });
    expect(reduced.claimed).toBe(false);
    expect(reduced.nextClaimedThisLoad).toBe(0);
    expect(storage.dump()).toEqual({});
  });

  it('handles restricted sessionStorage gracefully while keeping the in-memory cap', () => {
    const throwingStorage: GoalCelebrationStorage = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('SecurityError');
      }
    };

    expect(
      canPrepareGoalCelebration({
        hitsGoal: true,
        productId: 'p1',
        price: 5,
        reducedMotion: false,
        claimedThisLoad: 0,
        storage: throwingStorage
      })
    ).toBe(true);

    const res = claimGoalCelebration({
      productId: 'p1',
      price: 5,
      reducedMotion: false,
      claimedThisLoad: 0,
      storage: throwingStorage
    });
    expect(res.claimed).toBe(true);
    expect(res.nextClaimedThisLoad).toBe(1);
  });
});

describe('shouldAnimateRouteChange', () => {
  it('skips initial load, unchanged paths, and reduced motion; animates real route transitions', () => {
    expect(shouldAnimateRouteChange(null, '/', false)).toBe(false);
    expect(shouldAnimateRouteChange('/', '/', false)).toBe(false);
    expect(shouldAnimateRouteChange('/', '/deals', true)).toBe(false);
    expect(shouldAnimateRouteChange('/', '/deals', false)).toBe(true);
    expect(shouldAnimateRouteChange('/deals', '/about', false)).toBe(true);
  });

  it('keeps transition and goal-price timings short and restrained', () => {
    expect(PAGE_TRANSITION_MS).toBeGreaterThanOrEqual(220);
    expect(PAGE_TRANSITION_MS).toBeLessThanOrEqual(320);
    expect(GOAL_PRICE_MOTION_MS).toBeGreaterThanOrEqual(500);
    expect(GOAL_PRICE_MOTION_MS).toBeLessThanOrEqual(800);
  });
});

describe('motion CSS and component guardrails', () => {
  const readRepoFile = (relPath: string) =>
    readFileSync(path.resolve(process.cwd(), relPath), 'utf8');

  it('ProductMotion.module.css uses theme variables only, avoids layout animations, and honors reduced motion', () => {
    const css = readRepoFile('src/components/ProductMotion.module.css');
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/\b(width|height|top|left|margin|padding)\s*:/);
    expect(css).toMatch(/@keyframes\s+goalPriceBounce/);
    expect(css).toMatch(/scale\(1\.085\)/);
    expect(css).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)/);
  });

  it('ProductList celebrates on the price itself without competing goal-spark particles', () => {
    const tsx = readRepoFile('src/components/ProductList.tsx');
    expect(tsx).not.toContain('goal-spark');
    expect(tsx).toContain('goalPriceCelebrate');
  });

  it('PageTransition.module.css and globals.css animate transform/opacity only and suppress active transforms under reduced motion', () => {
    const moduleCss = readRepoFile('src/components/PageTransition.module.css');
    expect(moduleCss).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(moduleCss).not.toMatch(/\b(width|height|top|left)\s*:/);
    expect(moduleCss).toMatch(/translate3d\(0,\s*6px,\s*0\)/);
    expect(moduleCss).toMatch(/scale\(0\.975\)/);
    expect(moduleCss).toMatch(
      /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*?:global\(\.button:active\)[\s\S]*?transform:\s*none\s*!important/
    );

    const globalsCss = readRepoFile('src/app/globals.css');
    expect(globalsCss).toMatch(
      /@media\s*\(prefers-reduced-motion:\s*no-preference\)\s*\{\s*@view-transition\s*\{\s*navigation:\s*auto;\s*\}/
    );
    expect(globalsCss).toMatch(
      /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*?\.button:active[\s\S]*?transform:\s*none\s*!important/
    );
  });

  it('keeps #main-content as a Server Component wrapper with PageTransition as a sibling', () => {
    const layoutTsx = readRepoFile('src/app/layout.tsx');
    expect(layoutTsx).toContain('<PageTransition targetId="main-content" />');
    expect(layoutTsx).toContain('<div id="main-content" className="page" tabIndex={-1}>');
    expect(layoutTsx).toContain('<Suspense>{children}</Suspense>');
    expect(layoutTsx).not.toMatch(/<PageTransition[^>]*>\s*\{children\}/);
  });
});
