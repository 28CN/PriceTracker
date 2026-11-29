import rawCatalogue from '@/data/catalogue.json';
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
