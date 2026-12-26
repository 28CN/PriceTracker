import rawCatalogue from '@/data/catalogue.json';
import { isLinkPaused, type PausedShopEntry } from '@/lib/pausedShops';
import { cleanHttpUrl } from '@/lib/productUrl';

export type CatalogueLink = {
  retailer: string;
  url: string;
  price: number | null;
  size: string | null;
};

export type CatalogueItem = {
  id: string;
  name: string;
  packIds: string[];
  image: string | null;
  links: CatalogueLink[];
};

export type CataloguePack = {
  id: string;
  name: string;
  icon: string;
  category: string;
  itemIds: string[];
};

export type CatalogueData = {
  builtAt: string;
  builtAtByShop?: Record<string, string>;
  packs: CataloguePack[];
  items: CatalogueItem[];
};

export type PlannedInsert = {
  item: CatalogueItem;
  links: CatalogueLink[];
};

export type PlannedSkip = {
  itemId: string;
  reason: 'tracked' | 'no_shop';
};

const CATALOGUE = rawCatalogue as CatalogueData;

const PACK_BY_ID = new Map<string, CataloguePack>(
  CATALOGUE.packs.map((pack) => [pack.id, pack])
);

const ITEM_BY_ID = new Map<string, CatalogueItem>(
  CATALOGUE.items.map((item) => [item.id, item])
);

export function getCatalogue(): CatalogueData {
  return CATALOGUE;
}

export function getPacks(): CataloguePack[] {
  return CATALOGUE.packs;
}

export function getPack(id: string): CataloguePack | undefined {
  return PACK_BY_ID.get(id);
}

export function getItems(ids: readonly string[]): CatalogueItem[] {
  const seen = new Set<string>();
  const found: CatalogueItem[] = [];
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    const item = ITEM_BY_ID.get(id);
    if (item) found.push(item);
  }
  return found;
}

export function getPackItems(packId: string): CatalogueItem[] {
  const pack = getPack(packId);
  if (!pack) return [];
  return getItems(pack.itemIds);
}

export function getPackRetailers(packId: string): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const item of getPackItems(packId)) {
    for (const link of item.links) {
      if (!seen.has(link.retailer)) {
        seen.add(link.retailer);
        ordered.push(link.retailer);
      }
    }
  }
  return ordered;
}

/** Return only the non-paused shop links on a catalogue item. */
export function activeCatalogueLinks(
  item: CatalogueItem,
  entries?: readonly PausedShopEntry[]
): CatalogueLink[] {
  return item.links.filter((link) => !isLinkPaused(link, entries));
}

/** True when every shop link on a catalogue item belongs to a paused shop. */
export function isCatalogueItemPausedOnly(
  item: CatalogueItem,
  entries?: readonly PausedShopEntry[]
): boolean {
  return item.links.length > 0 && activeCatalogueLinks(item, entries).length === 0;
}

/**
 * Resolve which items a starter pack should display while some shops are paused.
 * Hides paused-only items when active items exist; if hiding would empty the pack,
 * returns the pack's items marked `allPaused: true` so the UI shows a paused note
 * and leaves them unticked/disabled.
 */
export function getPackDisplayItems(
  packId: string,
  entries?: readonly PausedShopEntry[]
): {
  items: CatalogueItem[];
  retailers: string[];
  allPaused: boolean;
  activeCount: number;
} {
  // Items whose shop links were removed have nothing to track, so leave them out.
  const all = getPackItems(packId).filter((item) => item.links.length > 0);
  const trackable = all.filter((item) => !isCatalogueItemPausedOnly(item, entries));
  const allPaused = all.length > 0 && trackable.length === 0;
  const items = allPaused ? all : trackable;

  const seen = new Set<string>();
  const retailers: string[] = [];
  for (const item of items) {
    for (const link of item.links) {
      if (!seen.has(link.retailer)) {
        seen.add(link.retailer);
        retailers.push(link.retailer);
      }
    }
  }

  return {
    items,
    retailers,
    allPaused,
    activeCount: trackable.length
  };
}

export function urlKey(rawUrl: string): string {
  return cleanHttpUrl(rawUrl) || rawUrl.trim();
}

export function normaliseTrackedUrls(urls: Iterable<string>): Set<string> {
  const set = new Set<string>();
  for (const url of urls) {
    const key = urlKey(url);
    if (key) set.add(key);
  }
  return set;
}

export function isItemTracked(item: CatalogueItem, existingUrlKeys: ReadonlySet<string>): boolean {
  return item.links.some((link) => existingUrlKeys.has(urlKey(link.url)));
}

export function planPackAdd({
  items,
  retailers,
  perItemRetailers,
  existingUrls
}: {
  items: readonly CatalogueItem[];
  retailers?: readonly string[] | null;
  perItemRetailers?: Readonly<Record<string, readonly string[]>> | null;
  existingUrls: Iterable<string>;
}): { toInsert: PlannedInsert[]; skipped: PlannedSkip[] } {
  const seenUrls = normaliseTrackedUrls(existingUrls);
  const retailerSet =
    retailers !== undefined && retailers !== null
      ? new Set(retailers.map((r) => r.trim().toLowerCase()).filter(Boolean))
      : null;

  const toInsert: PlannedInsert[] = [];
  const skipped: PlannedSkip[] = [];

  for (const item of items) {
    if (isItemTracked(item, seenUrls)) {
      skipped.push({ itemId: item.id, reason: 'tracked' });
      continue;
    }

    const itemRetailers =
      perItemRetailers && Object.prototype.hasOwnProperty.call(perItemRetailers, item.id)
        ? perItemRetailers[item.id]
        : null;
    const activeRetailerSet =
      itemRetailers !== null
        ? new Set(itemRetailers.map((r) => r.trim().toLowerCase()).filter(Boolean))
        : retailerSet;

    const chosenLinks = activeRetailerSet
      ? item.links.filter((link) => activeRetailerSet.has(link.retailer.trim().toLowerCase()))
      : item.links;

    if (chosenLinks.length === 0) {
      skipped.push({ itemId: item.id, reason: 'no_shop' });
      continue;
    }

    toInsert.push({ item, links: chosenLinks });
    for (const link of item.links) {
      seenUrls.add(urlKey(link.url));
    }
  }

  return { toInsert, skipped };
}
