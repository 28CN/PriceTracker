// Catalogue highlights: this week's specials from Woolworths, Kmart, Target and
// Big W that match items or brands the user already tracks (or follows), built
// strictly from data PriceTracker already stores. Pure logic; no I/O.
import { matchDeals, type BrandPref } from '@/lib/dealMatch';
import {
  isDealLive,
  postedAgoLabel,
  priceFromTitle,
  sameSize,
  savingFromTitle,
  timeLeftLabel,
  type DealRow,
  type DealSaving
} from '@/lib/deals';
import { cleanHttpUrl } from '@/lib/productUrl';
import type { ProductView } from '@/lib/types';
import type { WatchItem } from '@/lib/watch';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

export const CATALOGUE_SHOPS = [
  { key: 'woolworths', name: 'Woolworths', domain: 'woolworths.com.au' },
  { key: 'kmart', name: 'Kmart', domain: 'kmart.com.au' },
  { key: 'target', name: 'Target', domain: 'target.com.au' },
  { key: 'bigw', name: 'Big W', domain: 'bigw.com.au' }
] as const;

export type CatalogueShop = (typeof CATALOGUE_SHOPS)[number];
export type CatalogueShopKey = CatalogueShop['key'];

export const CATALOGUE_SHOP_KEYS: readonly CatalogueShopKey[] = CATALOGUE_SHOPS.map((shop) => shop.key);

const SHOP_BY_KEY = new Map<string, CatalogueShop>(CATALOGUE_SHOPS.map((shop) => [shop.key, shop]));

export type CatalogueHighlightRules = {
  /** Deals posted, starting, or ending within this many days count as this week. */
  windowDays: number;
  /** Maximum highlights kept per shop so the section stays scannable. */
  maxPerShop: number;
  /** Maximum total highlights kept across all four shops. */
  maxTotal: number;
  /** Minimum saving percentage vs usual price to show a saving badge. */
  minUsualSavingPct: number;
};

export const CATALOGUE_HIGHLIGHT_RULES: CatalogueHighlightRules = {
  windowDays: 7,
  maxPerShop: 5,
  maxTotal: 12,
  minUsualSavingPct: 5
};

export type CatalogueHighlightMatch =
  | { kind: 'item'; productId: string; label: string }
  | { kind: 'brand'; label: string; followed: boolean };

export type CatalogueHighlight = {
  id: number;
  title: string;
  url: string;
  shop: CatalogueShopKey;
  shopName: string;
  shopDomain: string;
  price: string | null;
  saving: DealSaving | null;
  savingPct: number | null;
  usualPrice: number | null;
  belowGoal: boolean;
  image: string | null;
  votes: number;
  postedAt: string;
  posted: string;
  startsLabel: string | null;
  timeLeft: string | null;
  endsSoon: boolean;
  match: CatalogueHighlightMatch;
};

export type CatalogueShopGroup = {
  shop: CatalogueShopKey;
  shopName: string;
  shopDomain: string;
  items: CatalogueHighlight[];
};

export type CatalogueHighlightsResult = {
  groups: CatalogueShopGroup[];
  shownCount: number;
  totalMatched: number;
  hiddenCount: number;
};

const perthDatePartsFormatter = new Intl.DateTimeFormat('en-AU', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  timeZone: 'Australia/Perth'
});

const perthShortDateFormatter = new Intl.DateTimeFormat('en-AU', {
  day: 'numeric',
  month: 'short',
  timeZone: 'Australia/Perth'
});

function perthDayNumber(ms: number): number {
  const parts = perthDatePartsFormatter.formatToParts(new Date(ms));
  let year = 0;
  let month = 0;
  let day = 0;
  for (const part of parts) {
    if (part.type === 'year') year = Number(part.value);
    else if (part.type === 'month') month = Number(part.value);
    else if (part.type === 'day') day = Number(part.value);
  }
  return Math.floor(Date.UTC(year, month - 1, day) / DAY_MS);
}

export function isCatalogueShop(shop: string): shop is CatalogueShopKey {
  return SHOP_BY_KEY.has(shop);
}

/**
 * True when a live deal belongs to Woolworths, Kmart, Target or Big W and is
 * active for this week (posted in the last 7 days, starting within ±7 days, or
 * ending within the next 7 days). Excludes deals starting more than a week out.
 */
export function isThisWeekCatalogueDeal(
  deal: Pick<DealRow, 'shop' | 'posted_at' | 'starts_at' | 'expires_at'>,
  now: number,
  windowDays: number = CATALOGUE_HIGHLIGHT_RULES.windowDays
): boolean {
  if (!isCatalogueShop(deal.shop)) return false;
  if (!isDealLive(deal, now)) return false;

  const windowMs = windowDays * DAY_MS;
  const startsMs = deal.starts_at ? Date.parse(deal.starts_at) : NaN;
  if (!Number.isNaN(startsMs) && startsMs > now + windowMs) return false;

  const postedMs = Date.parse(deal.posted_at);
  if (!Number.isNaN(postedMs) && postedMs >= now - windowMs && postedMs <= now + HOUR_MS) {
    return true;
  }
  if (!Number.isNaN(startsMs) && startsMs >= now - windowMs && startsMs <= now + windowMs) {
    return true;
  }
  const expiresMs = deal.expires_at ? Date.parse(deal.expires_at) : NaN;
  if (!Number.isNaN(expiresMs) && expiresMs > now && expiresMs <= now + windowMs) {
    return true;
  }
  return false;
}

/** "Starts today", "Starts tomorrow", or "Starts 10 Dec" when a special has not begun yet. */
export function startsInLabel(startsAt: string | null, now: number): string | null {
  if (!startsAt) return null;
  const startsMs = Date.parse(startsAt);
  if (Number.isNaN(startsMs) || startsMs <= now) return null;
  const diffDays = perthDayNumber(startsMs) - perthDayNumber(now);
  if (diffDays <= 0) return 'Starts today';
  if (diffDays === 1) return 'Starts tomorrow';
  return `Starts ${perthShortDateFormatter.format(new Date(startsMs))}`;
}

/** Numeric dollar value from a price string like "$12.50" or "$1,299", or null. */
export function parseDealAmount(price: string | null): number | null {
  if (!price) return null;
  const amount = Number(price.replace(/[$,\s]/g, ''));
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

function compareHighlights(a: CatalogueHighlight, b: CatalogueHighlight): number {
  const itemDiff = Number(b.match.kind === 'item') - Number(a.match.kind === 'item');
  if (itemDiff !== 0) return itemDiff;
  const goalDiff = Number(b.belowGoal) - Number(a.belowGoal);
  if (goalDiff !== 0) return goalDiff;
  const saveDiff = (b.savingPct ?? -1) - (a.savingPct ?? -1);
  if (saveDiff !== 0) return saveDiff;
  const voteDiff = b.votes - a.votes;
  if (voteDiff !== 0) return voteDiff;
  return b.postedAt.localeCompare(a.postedAt);
}

/**
 * Cap highlights fairly across shops using round-robin selection so one busy
 * shop (such as Woolworths) does not crowd out Kmart, Target or Big W.
 */
function capAcrossShops(
  buckets: Map<CatalogueShopKey, CatalogueHighlight[]>,
  maxPerShop: number,
  maxTotal: number
): CatalogueShopGroup[] {
  const capped = new Map<CatalogueShopKey, CatalogueHighlight[]>();
  for (const shop of CATALOGUE_SHOPS) {
    const list = (buckets.get(shop.key) ?? []).slice(0, maxPerShop);
    if (list.length > 0) capped.set(shop.key, list);
  }

  const picked = new Map<CatalogueShopKey, CatalogueHighlight[]>();
  let total = 0;
  let round = 0;
  while (total < maxTotal) {
    let addedInRound = false;
    for (const shop of CATALOGUE_SHOPS) {
      if (total >= maxTotal) break;
      const list = capped.get(shop.key);
      if (!list || round >= list.length) continue;
      const dest = picked.get(shop.key) ?? [];
      dest.push(list[round]);
      picked.set(shop.key, dest);
      total += 1;
      addedInRound = true;
    }
    if (!addedInRound) break;
    round += 1;
  }

  const groups: CatalogueShopGroup[] = [];
  for (const shop of CATALOGUE_SHOPS) {
    const items = picked.get(shop.key);
    if (items && items.length > 0) {
      groups.push({
        shop: shop.key,
        shopName: shop.name,
        shopDomain: shop.domain,
        items
      });
    }
  }
  return groups;
}

export function emptyCatalogueHighlights(): CatalogueHighlightsResult {
  return { groups: [], shownCount: 0, totalMatched: 0, hiddenCount: 0 };
}

export function buildCatalogueHighlights({
  deals,
  products,
  prefs = [],
  watchItems = [],
  now = Date.now(),
  rules = CATALOGUE_HIGHLIGHT_RULES
}: {
  deals: readonly DealRow[];
  products: readonly ProductView[];
  prefs?: readonly BrandPref[];
  watchItems?: readonly Pick<WatchItem, 'id' | 'usual'>[];
  now?: number;
  rules?: CatalogueHighlightRules;
}): CatalogueHighlightsResult {
  if (deals.length === 0) return emptyCatalogueHighlights();
  if (products.length === 0 && !prefs.some((pref) => pref.state === 'follow')) {
    return emptyCatalogueHighlights();
  }

  const seen = new Set<number>();
  const weeklyDeals: DealRow[] = [];
  for (const deal of deals) {
    if (seen.has(deal.node_id)) continue;
    seen.add(deal.node_id);
    if (isThisWeekCatalogueDeal(deal, now, rules.windowDays)) {
      weeklyDeals.push(deal);
    }
  }
  if (weeklyDeals.length === 0) return emptyCatalogueHighlights();

  const matches = matchDeals(weeklyDeals, products, prefs);
  if (matches.size === 0) return emptyCatalogueHighlights();

  const productsById = new Map(products.map((product) => [product.id, product]));
  const usualById = new Map(watchItems.map((item) => [item.id, item.usual]));
  const buckets = new Map<CatalogueShopKey, CatalogueHighlight[]>();
  let totalMatched = 0;

  for (const deal of weeklyDeals) {
    const match = matches.get(deal.node_id);
    if (!match || !isCatalogueShop(deal.shop)) continue;
    const url = cleanHttpUrl(deal.deal_url);
    if (!url) continue;

    const shopInfo = SHOP_BY_KEY.get(deal.shop)!;
    const price = priceFromTitle(deal.title);
    const dealAmount = parseDealAmount(price);
    const saving = savingFromTitle(deal.title, price);
    const product = match.kind === 'item' ? productsById.get(match.id) : undefined;
    const comparable = Boolean(product && dealAmount !== null && sameSize(product.name, deal.title));

    const trackedUsual = comparable && product ? (usualById.get(product.id) ?? null) : null;
    const usualPrice =
      trackedUsual !== null && dealAmount !== null && dealAmount < trackedUsual ? trackedUsual : null;

    let savingPct = saving?.percent ?? null;
    if (savingPct === null && usualPrice !== null && dealAmount !== null) {
      const pct = Math.round(((usualPrice - dealAmount) / usualPrice) * 100);
      if (pct >= rules.minUsualSavingPct) savingPct = pct;
    }

    const belowGoal = Boolean(
      comparable &&
        product &&
        product.targetPrice !== null &&
        dealAmount !== null &&
        dealAmount <= product.targetPrice
    );

    const startsLabel = startsInLabel(deal.starts_at, now);
    const timeLeft = startsLabel ? null : timeLeftLabel(deal.expires_at, now);
    const endsSoon = Boolean(
      !startsLabel && deal.expires_at && Date.parse(deal.expires_at) - now < 2 * DAY_MS
    );

    const highlight: CatalogueHighlight = {
      id: deal.node_id,
      title: deal.title,
      url,
      shop: shopInfo.key,
      shopName: shopInfo.name,
      shopDomain: shopInfo.domain,
      price,
      saving,
      savingPct,
      usualPrice,
      belowGoal,
      image: deal.image_url ? cleanHttpUrl(deal.image_url) : null,
      votes: deal.votes_pos - deal.votes_neg,
      postedAt: deal.posted_at,
      posted: postedAgoLabel(deal.posted_at, now),
      startsLabel,
      timeLeft,
      endsSoon,
      match:
        match.kind === 'item'
          ? { kind: 'item', productId: match.id, label: match.label }
          : { kind: 'brand', label: match.label, followed: match.followed }
    };

    const list = buckets.get(shopInfo.key) ?? [];
    list.push(highlight);
    buckets.set(shopInfo.key, list);
    totalMatched += 1;
  }

  for (const list of buckets.values()) list.sort(compareHighlights);

  const groups = capAcrossShops(buckets, rules.maxPerShop, rules.maxTotal);
  const shownCount = groups.reduce((sum, group) => sum + group.items.length, 0);

  return {
    groups,
    shownCount,
    totalMatched,
    hiddenCount: Math.max(0, totalMatched - shownCount)
  };
}
