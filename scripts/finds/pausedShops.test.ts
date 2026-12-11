import { afterEach, describe, expect, it, vi } from 'vitest';

import { searchShop } from '../catalogue/build.mjs';
import { isPausedShop, loadPausedShops } from '../paused-shops.mjs';
import { filterActiveShops } from './plan.mjs';
import { FAST_SHOPS, searchOneShop } from './run.mjs';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('paused-shops handling in finds and catalogue scripts', () => {
  it('reads woolworths and bigw from paused-shops.json and matches case/spacing/URLs', () => {
    expect(loadPausedShops()).toEqual(['woolworths', 'bigw']);
    expect(isPausedShop('woolworths')).toBe(true);
    expect(isPausedShop('Woolworths')).toBe(true);
    expect(isPausedShop('bigw')).toBe(true);
    expect(isPausedShop('Big W')).toBe(true);
    expect(isPausedShop('BigW')).toBe(true);
    expect(isPausedShop('https://www.woolworths.com.au/apis/ui/Search/products')).toBe(true);
    expect(isPausedShop('https://cdn0.woolworths.media/content/wowproductimages/medium/1.jpg')).toBe(true);
    expect(isPausedShop('https://www.bigw.com.au/product/car/p/123')).toBe(true);
    expect(isPausedShop('coles')).toBe(false);
    expect(isPausedShop('target')).toBe(false);
    expect(isPausedShop('woolworths', [])).toBe(false);
  });

  it('filterActiveShops splits paused shops from active shops cleanly', () => {
    const { active, paused } = filterActiveShops([...FAST_SHOPS, 'Big W'], ['woolworths', 'bigw']);
    expect(paused).toEqual(['woolworths', 'Big W']);
    expect(active).toEqual(['toyworld', 'target', 'bunnings', 'supercheapauto']);
  });

  it('searchOneShop skips paused shops with zero network calls and no errors', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('should not fetch'));
    const searchFn = vi.fn(async () => [{ name: 'Hot Wheels', url: 'https://www.toyworld.com.au/p/1', price: 3 }]);

    const pausedRes = await searchOneShop('woolworths', 'hot wheels', {
      pausedShops: ['woolworths', 'bigw'],
      searchFn
    });
    expect(pausedRes).toMatchObject({
      shopKey: 'woolworths',
      items: [],
      skipped: true,
      paused: true,
      challenged: false,
      error: null
    });
    expect(searchFn).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();

    const activeRes = await searchOneShop('toyworld', 'hot wheels', {
      pausedShops: ['woolworths', 'bigw'],
      searchFn
    });
    expect(activeRes.skipped).toBe(false);
    expect(activeRes.paused).toBe(false);
    expect(activeRes.error).toBeNull();
    expect(activeRes.items).toHaveLength(1);
    expect(searchFn).toHaveBeenCalledTimes(1);
  });

  it('catalogue searchShop returns [] for paused shops without calling fetch', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('should not fetch'));

    const wwResults = await searchShop('woolworths', 'milk');
    const bigwResults = await searchShop('Big W', 'hot wheels');

    expect(wwResults).toEqual([]);
    expect(bigwResults).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
