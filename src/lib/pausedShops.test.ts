import { describe, expect, it } from 'vitest';

import {
  PAUSED_PRICE_LABEL,
  PAUSED_SHOPS,
  isLinkPaused,
  isShopPaused,
  pausedShopEntry,
  pausedShopKey,
  pausedShopTip
} from '@/lib/pausedShops';

describe('pausedShops', () => {
  it('loads Woolworths and Big W from paused-shops.json', () => {
    expect(PAUSED_SHOPS.map((entry) => entry.shop)).toEqual(['woolworths', 'bigw']);
  });

  it('matches paused shops by key, display name, spacing, case, and URL', () => {
    expect(isShopPaused('woolworths')).toBe(true);
    expect(isShopPaused('Woolworths')).toBe(true);
    expect(isShopPaused('WOOLWORTHS')).toBe(true);
    expect(isShopPaused('https://www.woolworths.com.au/shop/productdetails/36066')).toBe(true);

    expect(isShopPaused('bigw')).toBe(true);
    expect(isShopPaused('Big W')).toBe(true);
    expect(isShopPaused('BigW')).toBe(true);
    expect(isShopPaused('BIG W')).toBe(true);
    expect(isShopPaused('https://www.bigw.com.au/product/hot-wheels/p/723746')).toBe(true);
  });

  it('returns false for active shops and empty values', () => {
    expect(isShopPaused('coles')).toBe(false);
    expect(isShopPaused('Coles')).toBe(false);
    expect(isShopPaused('Kmart')).toBe(false);
    expect(isShopPaused('Target')).toBe(false);
    expect(isShopPaused('https://www.coles.com.au/product/vegemite-5998852')).toBe(false);
    expect(isShopPaused('')).toBe(false);
    expect(isShopPaused(null)).toBe(false);
    expect(isShopPaused(undefined)).toBe(false);
  });

  it('re-enables shops when the paused list is empty or an entry is removed', () => {
    expect(isShopPaused('Woolworths', [])).toBe(false);
    expect(isShopPaused('Big W', [])).toBe(false);
    expect(isShopPaused('Woolworths', [{ shop: 'bigw', since: '2026-12-08' }])).toBe(false);
    expect(isShopPaused('Big W', [{ shop: 'bigw', since: '2026-12-08' }])).toBe(true);
  });

  it('normalises custom keys and formats the outage InfoTip copy', () => {
    expect(pausedShopKey('Big W')).toBe('bigw');
    expect(pausedShopKey('https://www.bigw.com.au/p/1')).toBe('bigw');
    expect(pausedShopEntry('Big W')?.since).toBe('2026-12-08');
    expect(PAUSED_PRICE_LABEL).toBe('Last price before the outage');
    expect(pausedShopTip('Woolworths')).toBe(
      "This shop's site has been offline since 8 Dec. We keep the last price we saw and will check again when it is back."
    );
    expect(pausedShopTip('Big W')).toBe(
      "This shop's site has been offline since 8 Dec. We keep the last price we saw and will check again when it is back."
    );
    expect(pausedShopTip('Woolworths', [{ shop: 'woolworths' }])).toBe(
      "This shop's site is currently offline. We keep the last price we saw and will check again when it is back."
    );
  });

  it('isLinkPaused checks both URL and retailer label', () => {
    expect(isLinkPaused({ url: 'https://example.com/item', retailer: 'Big W' })).toBe(true);
    expect(isLinkPaused({ url: 'https://www.woolworths.com.au/p/1', retailer: 'Shop' })).toBe(true);
    expect(isLinkPaused({ url: 'https://www.coles.com.au/p/1', retailer: 'Coles' })).toBe(false);
    expect(isLinkPaused(null)).toBe(false);
  });
});
