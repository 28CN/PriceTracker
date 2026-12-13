import { isShopPaused, type PausedShopEntry } from './pausedShops';

/** This week's sale pages. Each was checked to open (HTTP 200) on 24 Nov 2026. */
export const SPECIALS_LINKS = [
  { shop: 'Coles', label: 'On special', href: 'https://www.coles.com.au/on-special' },
  { shop: 'Woolworths', label: 'Half price', href: 'https://www.woolworths.com.au/shop/browse/specials/half-price' },
  { shop: 'Kmart', label: 'Catalogue', href: 'https://www.kmart.com.au/catalogue/' },
  { shop: 'Big W', label: 'Deals', href: 'https://www.bigw.com.au/collection/deals' },
  { shop: 'Target', label: 'Deals', href: 'https://www.target.com.au/deals' },
  { shop: 'Chemist Warehouse', label: 'Catalogue', href: 'https://www.chemistwarehouse.com.au/catalogue' }
] as const;

export type SpecialsLink = (typeof SPECIALS_LINKS)[number];

/** Only this week's sale links for shops whose sites are currently active (not paused). */
export function activeSpecialsLinks(entries?: readonly PausedShopEntry[]): SpecialsLink[] {
  return SPECIALS_LINKS.filter(
    (link) => !isShopPaused(link.href, entries) && !isShopPaused(link.shop, entries)
  );
}

/**
 * A bookmark that only opens {origin}/track with the page's link and title.
 * It reads nothing else from the page and sends nothing anywhere.
 */
export function bookmarkletFor(origin: string): string {
  const base = JSON.stringify(`${origin.replace(/\/$/, '')}/track?url=`);
  return `javascript:(()=>{location.href=${base}+encodeURIComponent(location.href)+'&title='+encodeURIComponent(document.title)})()`;
}
