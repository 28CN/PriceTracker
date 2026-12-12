import { isLinkPaused, type PausedShopEntry } from './pausedShops';
import { cleanHttpUrl } from './productUrl';
import { retailerKey, shopDisplayName } from './retailerMeta';

export type PickLinkInput = {
  retailer: string;
  url: string;
  price?: number | null;
};

export type ExistingProductLinkInput = {
  id: string;
  retailer: string;
  url: string;
  isActive?: boolean;
};

export type ExistingProductInput = {
  id: string;
  name: string;
  links: readonly ExistingProductLinkInput[];
};

export type ShopConflict = {
  shop: string;
  shopKey: string;
  existingLinkId: string;
  existingUrl: string;
  newLink: PickLinkInput;
};

export type AlreadyElsewhereEntry = {
  link: PickLinkInput;
  productId: string;
  productName: string;
};

export type PickAttachAnalysis = {
  activeLinks: PickLinkInput[];
  skippedPaused: PickLinkInput[];
  alreadyOnTarget: PickLinkInput[];
  alreadyElsewhere: AlreadyElsewhereEntry[];
  conflicts: ShopConflict[];
  toAdd: PickLinkInput[];
};

export type ShopConflictAction = 'replace' | 'keep';

export type PlannedAttachOperations = {
  toReplace: Array<{
    existingLinkId: string;
    shopKey: string;
    retailer: string;
    url: string;
  }>;
  toKeep: Array<{ shopKey: string; shop: string }>;
  toAdd: PickLinkInput[];
};

function normaliseFallbackShop(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^the\s+/, '')
    .replace(/[^a-z0-9]+/g, '');
}

/**
 * Comparable normalised shop key across retailer labels and URLs
 * (e.g. "BIG W", "Big W", and a bigw.com.au URL all return "bigw").
 */
export function normaliseShopKey(
  retailer?: string | null,
  url?: string | null
): string {
  const fromUrl = url ? retailerKey(url) : null;
  if (fromUrl) return fromUrl;
  const fromRetailer = retailer ? retailerKey(retailer) : null;
  if (fromRetailer) return fromRetailer;
  const fallback = normaliseFallbackShop(retailer ?? '');
  if (fallback) return fallback;
  if (url) {
    try {
      const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
      const first = host.split('.')[0];
      if (first) return normaliseFallbackShop(first);
    } catch {
      // Ignore malformed URLs.
    }
  }
  return '';
}

function normaliseUrl(raw: string): string {
  return cleanHttpUrl(raw) || raw.trim();
}

export function filterActivePickLinks<T extends { retailer?: string | null; url?: string | null }>(
  links: readonly T[],
  pausedShops?: readonly PausedShopEntry[]
): T[] {
  return links.filter((link) => !isLinkPaused(link, pausedShops));
}

/**
 * Finds any tracked products that already have one of the pick's active links (by cleaned URL).
 */
export function findTrackedLinksForPick(
  pickLinks: readonly PickLinkInput[],
  allProducts: readonly ExistingProductInput[],
  pausedShops?: readonly PausedShopEntry[]
): AlreadyElsewhereEntry[] {
  const byUrl = new Map<string, { productId: string; productName: string }>();
  for (const product of allProducts) {
    for (const link of product.links) {
      const key = normaliseUrl(link.url);
      if (key && !byUrl.has(key)) {
        byUrl.set(key, { productId: product.id, productName: product.name });
      }
    }
  }

  const hits: AlreadyElsewhereEntry[] = [];
  for (const link of filterActivePickLinks(pickLinks, pausedShops)) {
    const match = byUrl.get(normaliseUrl(link.url));
    if (match) {
      hits.push({ link, productId: match.productId, productName: match.productName });
    }
  }
  return hits;
}

/**
 * Analyses attaching a pick's links onto a chosen existing tracked product:
 * - Skips paused shops (Woolworths, Big W).
 * - Flags exact URLs already tracked on the target product or elsewhere.
 * - Flags same-shop conflicts on the target product (by normalised shop key).
 * - Ensures never more than one link per shop is added.
 */
export function analysePickAttach({
  pickLinks,
  targetProduct,
  allProducts = [],
  pausedShops
}: {
  pickLinks: readonly PickLinkInput[];
  targetProduct: ExistingProductInput;
  allProducts?: readonly ExistingProductInput[];
  pausedShops?: readonly PausedShopEntry[];
}): PickAttachAnalysis {
  const activeLinks: PickLinkInput[] = [];
  const skippedPaused: PickLinkInput[] = [];

  for (const link of pickLinks) {
    if (isLinkPaused(link, pausedShops)) {
      skippedPaused.push(link);
    } else {
      activeLinks.push(link);
    }
  }

  const targetUrls = new Set(targetProduct.links.map((l) => normaliseUrl(l.url)).filter(Boolean));
  const elsewhereByUrl = new Map<string, { productId: string; productName: string }>();
  for (const product of allProducts) {
    if (product.id === targetProduct.id) continue;
    for (const link of product.links) {
      const key = normaliseUrl(link.url);
      if (key && !elsewhereByUrl.has(key)) {
        elsewhereByUrl.set(key, { productId: product.id, productName: product.name });
      }
    }
  }

  // Prefer an active existing link if multiple exist for the same shop on the target product.
  const targetByShop = new Map<string, ExistingProductLinkInput>();
  for (const link of targetProduct.links) {
    const key = normaliseShopKey(link.retailer, link.url);
    if (!key) continue;
    const prev = targetByShop.get(key);
    if (!prev || (prev.isActive === false && link.isActive !== false)) {
      targetByShop.set(key, link);
    }
  }

  const alreadyOnTarget: PickLinkInput[] = [];
  const alreadyElsewhere: AlreadyElsewhereEntry[] = [];
  const conflicts: ShopConflict[] = [];
  const toAdd: PickLinkInput[] = [];
  const seenShopKeys = new Set<string>();

  for (const link of activeLinks) {
    const urlKey = normaliseUrl(link.url);
    if (targetUrls.has(urlKey)) {
      alreadyOnTarget.push(link);
      const shopKey = normaliseShopKey(link.retailer, link.url);
      if (shopKey) seenShopKeys.add(shopKey);
      continue;
    }

    const elsewhere = elsewhereByUrl.get(urlKey);
    if (elsewhere) {
      alreadyElsewhere.push({
        link,
        productId: elsewhere.productId,
        productName: elsewhere.productName
      });
      continue;
    }

    const shopKey = normaliseShopKey(link.retailer, link.url);
    if (shopKey && seenShopKeys.has(shopKey)) {
      continue;
    }
    if (shopKey) {
      seenShopKeys.add(shopKey);
    }

    const existingSameShop = shopKey ? targetByShop.get(shopKey) : undefined;
    if (existingSameShop) {
      conflicts.push({
        shop: shopDisplayName(link.retailer || existingSameShop.retailer, link.url),
        shopKey,
        existingLinkId: existingSameShop.id,
        existingUrl: existingSameShop.url,
        newLink: link
      });
    } else {
      toAdd.push(link);
    }
  }

  return {
    activeLinks,
    skippedPaused,
    alreadyOnTarget,
    alreadyElsewhere,
    conflicts,
    toAdd
  };
}

/**
 * Resolves conflicts into in-place updates (preserving price_history) vs keep-existing
 * plus brand-new shop links to insert. Defaults unresolved conflicts to 'keep'.
 */
export function planAttachOperations(
  analysis: PickAttachAnalysis,
  resolutions: Readonly<Record<string, ShopConflictAction>> = {}
): PlannedAttachOperations {
  const toReplace: PlannedAttachOperations['toReplace'] = [];
  const toKeep: PlannedAttachOperations['toKeep'] = [];

  for (const conflict of analysis.conflicts) {
    const decision = resolutions[conflict.shopKey] ?? 'keep';
    if (decision === 'replace') {
      toReplace.push({
        existingLinkId: conflict.existingLinkId,
        shopKey: conflict.shopKey,
        retailer: conflict.newLink.retailer || conflict.shop,
        url: conflict.newLink.url
      });
    } else {
      toKeep.push({ shopKey: conflict.shopKey, shop: conflict.shop });
    }
  }

  return {
    toReplace,
    toKeep,
    toAdd: [...analysis.toAdd]
  };
}
