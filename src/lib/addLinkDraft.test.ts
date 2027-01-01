import { describe, expect, it } from 'vitest';

import { addLinkFromUrl, emptyAddLink, patchAddLink } from './addLinkDraft';

const COLES = 'https://www.coles.com.au/product/morning-fresh-summer-berries-dishwashing-liquid-900ml-6318192';
const KMART = 'https://www.kmart.com.au/product/hot-wheels-5-pack-cars-123456';

describe('patchAddLink', () => {
  it('fills the shop name from a pasted URL', () => {
    expect(addLinkFromUrl(COLES)).toEqual({
      url: COLES,
      retailer: 'Coles',
      retailerManual: false
    });
  });

  it('updates an auto shop name when the link changes to another shop', () => {
    const start = addLinkFromUrl(COLES);
    expect(patchAddLink(start, { url: KMART })).toEqual({
      url: KMART,
      retailer: 'Kmart',
      retailerManual: false
    });
  });

  it('keeps a shop name the user typed', () => {
    const named = patchAddLink(addLinkFromUrl(COLES), { retailer: 'Corner shop' });
    expect(patchAddLink(named, { url: KMART })).toEqual({
      url: KMART,
      retailer: 'Corner shop',
      retailerManual: true
    });
  });

  it('refills the shop name after the user clears it', () => {
    const cleared = patchAddLink(addLinkFromUrl(COLES), { retailer: '' });
    expect(patchAddLink(cleared, { url: KMART }).retailer).toBe('Kmart');
  });

  it('does not leave a partial host fragment after the URL is typed out', () => {
    let link = emptyAddLink();
    for (const url of ['h', 'https://w', 'https://www.', 'https://www.kmart.com.au/product/hot-wheels-5-pack-cars-123456']) {
      link = patchAddLink(link, { url });
      if (url !== 'https://www.kmart.com.au/product/hot-wheels-5-pack-cars-123456') {
        expect(link.retailer).toBe('');
      }
    }
    expect(link.retailer).toBe('Kmart');
    expect(link.retailerManual).toBe(false);
  });
});
