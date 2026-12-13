import { describe, expect, it } from 'vitest';

import { activeSpecialsLinks, bookmarkletFor, SPECIALS_LINKS } from './addTools';
import { looksLikeProductPage } from './productUrl';

describe('bookmarkletFor', () => {
  it('only sends the browser to /track with the link and title', () => {
    const code = bookmarkletFor('https://pricetracker-au.vercel.app/');
    expect(code.startsWith('javascript:')).toBe(true);
    expect(code).toContain('"https://pricetracker-au.vercel.app/track?url="');
    expect(code).not.toMatch(/fetch|XMLHttpRequest|cookie|localStorage|sendBeacon|innerHTML/);

    let href = '';
    const location = { href: 'https://www.kmart.com.au/product/lamp-1/?a=1&b=2' };
    new Function('location', 'document', code.slice('javascript:'.length))(location, { title: 'Lamp & Shade | Kmart' });
    href = location.href;
    const url = new URL(href);
    expect(url.pathname).toBe('/track');
    expect(url.searchParams.get('url')).toBe('https://www.kmart.com.au/product/lamp-1/?a=1&b=2');
    expect(url.searchParams.get('title')).toBe('Lamp & Shade | Kmart');
  });
});

describe('SPECIALS_LINKS', () => {
  it('are https sale pages, never product pages', () => {
    for (const link of SPECIALS_LINKS) {
      expect(link.href.startsWith('https://')).toBe(true);
      expect(looksLikeProductPage(link.href)).toBe(false);
    }
  });

  it('excludes paused shops from activeSpecialsLinks', () => {
    const active = activeSpecialsLinks();
    const shops = active.map((link) => link.shop);
    expect(shops).not.toContain('Woolworths');
    expect(shops).not.toContain('Big W');
    expect(shops).toContain('Coles');
    expect(shops).toContain('Kmart');
    expect(shops).toContain('Target');
    expect(shops).toContain('Chemist Warehouse');
    expect(activeSpecialsLinks([]).length).toBe(SPECIALS_LINKS.length);
  });
});
