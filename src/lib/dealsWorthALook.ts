// Deals worth a look: a quiet, capped, high-signal shortlist built strictly
// from stored ozb_deals, the user's tracked products/Goals/usual prices, brand
// follows/mutes, and paused-shops.json. Pure logic; zero I/O, never fetches OzBargain.

import { brandInTitle, phrasePattern, type DealBrand } from '@/lib/dealBrands';
import { matchDeals, type BrandPref } from '@/lib/dealMatch';
import {
  dealShop,
  isDealLive,
  postedAgoLabel,
  priceFromTitle,
  sameSize,
  savingFromTitle,
  timeLeftLabel,
  type DealRow,
  type DealSaving,
  type DealTab
} from '@/lib/deals';
import { isLinkPaused, isShopPaused } from '@/lib/pausedShops';
import { cleanHttpUrl } from '@/lib/productUrl';
import { retailerKey } from '@/lib/retailer';
import type { ProductView } from '@/lib/types';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

export type WorthALookRules = {
  /** Recent window in days for normal shortlist consideration. */
  windowDays: number;
  /** Expiry window in hours for the Ending soon section. */
  endingSoonHours: number;
  /** Minimum verified saving percent for a standout special. */
  minSavingPct: number;
  /** Minimum net votes when a deal carries a strong verified saving. */
  minVotesWithSaving: number;
  /** Minimum net votes for a popular standout deal with a price or moderate saving. */
  minVotesPopular: number;
  /** Minimum verified saving percent for a popular deal without a single sticker price. */
  minPopularSavingPct: number;
  /** Minimum net votes for a deal matching the user's tracked items or brands. */
  minListMatchVotes: number;
  /** Minimum saving vs real usual price before showing a below-usual reason. */
  minUsualSavingPct: number;
  /** Maximum items in For your list. */
  maxForYourList: number;
  /** Maximum standout specials per shop so one retailer does not crowd the list. */
  maxStandoutPerShop: number;
  /** Maximum standout specials across offline AU shops. */
  maxStandoutShops: number;
  /** Maximum standout specials across online shops. */
  maxStandoutOnline: number;
  /** Maximum extra deals in Ending soon. */
  maxEndingSoon: number;
};

export const WORTH_A_LOOK_RULES: WorthALookRules = {
  windowDays: 7,
  endingSoonHours: 48,
  minSavingPct: 30,
  minVotesWithSaving: 8,
  minVotesPopular: 30,
  minPopularSavingPct: 20,
  minListMatchVotes: 0,
  minUsualSavingPct: 5,
  maxForYourList: 8,
  maxStandoutPerShop: 3,
  maxStandoutShops: 10,
  maxStandoutOnline: 6,
  maxEndingSoon: 6
};

export type WorthReasonKind =
  | 'below_goal'
  | 'list_item'
  | 'brand'
  | 'saving'
  | 'below_usual'
  | 'popular'
  | 'ends_soon';

export type WorthReason = {
  kind: WorthReasonKind;
  label: string;
};

export type WorthMatchInfo =
  | { kind: 'item'; productId: string; label: string }
  | { kind: 'brand'; label: string; followed: boolean };

export type WorthDealItem = {
  id: number;
  title: string;
  url: string;
  shop: string;
  shopName: string;
  shopDomain: string;
  tab: DealTab;
  votes: number;
  price: string | null;
  saving: DealSaving | null;
  savingPct: number | null;
  usualPrice: number | null;
  savingVsUsualPct: number | null;
  belowGoal: boolean;
  elsewhere: { shop: string; price: number } | null;
  image: string | null;
  postedAt: string;
  posted: string;
  timeLeft: string | null;
  endsSoon: boolean;
  match: WorthMatchInfo | null;
  reasons: WorthReason[];
};

export type DealsWorthALookResult = {
  forYourList: WorthDealItem[];
  standoutShops: WorthDealItem[];
  standoutOnline: WorthDealItem[];
  endingSoon: WorthDealItem[];
  pausedSkippedCount: number;
  pausedShopNames: string[];
  totalLiveActiveConsidered: number;
};

function parseAmount(price: string | null): number | null {
  if (!price) return null;
  const amount = Number(price.replace(/[$,\s]/g, ''));
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

function shopInfoFor(shopKey: string): { name: string; domain: string; tab: DealTab } {
  const known = dealShop(shopKey);
  if (known) {
    return { name: known.name, domain: known.domain, tab: known.tab };
  }
  return { name: shopKey, domain: `${shopKey}.com.au`, tab: 'shops' };
}

function buildMutedBrandMatchers(prefs: readonly BrandPref[]): DealBrand[] {
  const out: DealBrand[] = [];
  for (const pref of prefs) {
    if (pref.state !== 'mute') continue;
    const pattern = phrasePattern(pref.label);
    if (pattern) out.push({ label: pref.label, pattern });
  }
  return out;
}

/** Cheapest fresh, in-stock, non-paused price at a different shop on the user's list. */
function elsewhereOnList(
  product: ProductView | undefined,
  dealShopKey: string
): { shop: string; price: number } | null {
  let best: { shop: string; price: number } | null = null;
  for (const link of product?.links ?? []) {
    if (
      !link.isActive ||
      isLinkPaused(link) ||
      link.priceStale ||
      link.stockStatus === 'unavailable' ||
      link.latestPrice === null
    ) {
      continue;
    }
    const key = retailerKey(link.retailer) ?? retailerKey(link.url);
    if (!key || key === dealShopKey) continue;
    if (!best || link.latestPrice < best.price) {
      best = { shop: link.retailer, price: link.latestPrice };
    }
  }
  return best;
}

function isWithinShortlistWindow(
  deal: Pick<DealRow, 'posted_at' | 'expires_at'>,
  now: number,
  windowDays: number,
  endingSoonHours: number
): boolean {
  const postedMs = Date.parse(deal.posted_at);
  if (!Number.isNaN(postedMs) && postedMs >= now - windowDays * DAY_MS && postedMs <= now + HOUR_MS) {
    return true;
  }
  if (deal.expires_at) {
    const endMs = Date.parse(deal.expires_at);
    if (!Number.isNaN(endMs) && endMs > now && endMs <= now + endingSoonHours * HOUR_MS) {
      return true;
    }
  }
  return false;
}

function compareListMatches(a: WorthDealItem, b: WorthDealItem): number {
  const exactDiff = Number(b.match?.kind === 'item') - Number(a.match?.kind === 'item');
  if (exactDiff !== 0) return exactDiff;
  const goalDiff = Number(b.belowGoal) - Number(a.belowGoal);
  if (goalDiff !== 0) return goalDiff;
  const saveDiff = (b.savingPct ?? -1) - (a.savingPct ?? -1);
  if (saveDiff !== 0) return saveDiff;
  const voteDiff = b.votes - a.votes;
  if (voteDiff !== 0) return voteDiff;
  return b.postedAt.localeCompare(a.postedAt);
}

function compareStandout(a: WorthDealItem, b: WorthDealItem): number {
  const score = (item: WorthDealItem) => (item.savingPct ?? 0) * 1.4 + Math.min(item.votes, 120);
  const scoreDiff = score(b) - score(a);
  if (Math.abs(scoreDiff) > 0.01) return scoreDiff;
  const voteDiff = b.votes - a.votes;
  if (voteDiff !== 0) return voteDiff;
  return b.postedAt.localeCompare(a.postedAt);
}

/** Fair round-robin cap across shops so one busy shop does not crowd out rivals. */
function pickRoundRobin(
  items: readonly WorthDealItem[],
  maxPerShop: number,
  maxTotal: number
): WorthDealItem[] {
  const buckets = new Map<string, WorthDealItem[]>();
  const shopOrder: string[] = [];

  for (const item of items) {
    let list = buckets.get(item.shop);
    if (!list) {
      list = [];
      buckets.set(item.shop, list);
      shopOrder.push(item.shop);
    }
    if (list.length < maxPerShop) {
      list.push(item);
    }
  }

  const picked: WorthDealItem[] = [];
  let round = 0;
  while (picked.length < maxTotal) {
    let added = false;
    for (const shopKey of shopOrder) {
      if (picked.length >= maxTotal) break;
      const list = buckets.get(shopKey);
      if (!list || round >= list.length) continue;
      picked.push(list[round]);
      added = true;
    }
    if (!added) break;
    round += 1;
  }

  return picked;
}

export function buildDealsWorthALook({
  deals,
  products,
  prefs = [],
  usualByProductId = new Map<string, number>(),
  now = Date.now(),
  rules = WORTH_A_LOOK_RULES
}: {
  deals: readonly DealRow[];
  products: readonly ProductView[];
  prefs?: readonly BrandPref[];
  usualByProductId?: ReadonlyMap<string, number>;
  now?: number;
  rules?: WorthALookRules;
}): DealsWorthALookResult {
  const seen = new Set<number>();
  const mutedMatchers = buildMutedBrandMatchers(prefs);
  const pausedShopNameSet = new Set<string>();
  let pausedSkippedCount = 0;

  const activeRecentDeals: DealRow[] = [];

  for (const deal of deals) {
    if (seen.has(deal.node_id)) continue;
    seen.add(deal.node_id);

    if (!isDealLive(deal, now)) continue;
    if (!isWithinShortlistWindow(deal, now, rules.windowDays, rules.endingSoonHours)) continue;

    if (isShopPaused(deal.shop)) {
      pausedSkippedCount += 1;
      pausedShopNameSet.add(shopInfoFor(deal.shop).name);
      continue;
    }

    if (mutedMatchers.length > 0 && brandInTitle(deal.title, mutedMatchers) !== null) {
      continue;
    }

    activeRecentDeals.push(deal);
  }

  const matchableProducts = products.map((product) => ({
    id: product.id,
    name: product.name,
    categoryName: product.categoryName,
    links: product.links.filter((link) => link.isActive).map((link) => ({ url: link.url }))
  }));

  const matches = matchDeals(activeRecentDeals, matchableProducts, prefs);
  const productsById = new Map(products.map((product) => [product.id, product]));

  const listCandidates: WorthDealItem[] = [];
  const standoutShopCandidates: WorthDealItem[] = [];
  const standoutOnlineCandidates: WorthDealItem[] = [];
  const endingSoonCandidates: Array<{ item: WorthDealItem; expiresMs: number }> = [];

  for (const deal of activeRecentDeals) {
    const url = cleanHttpUrl(deal.deal_url);
    if (!url) continue;

    const shopInfo = shopInfoFor(deal.shop);
    const votes = deal.votes_pos - deal.votes_neg;
    const price = priceFromTitle(deal.title);
    const dealAmount = parseAmount(price);
    const saving = savingFromTitle(deal.title, price);
    const match = matches.get(deal.node_id) ?? null;

    const product = match?.kind === 'item' ? productsById.get(match.id) : undefined;
    const sizeMatches = Boolean(product && sameSize(product.name, deal.title));

    const trackedUsual = sizeMatches && product ? (usualByProductId.get(product.id) ?? null) : null;
    const usualPrice =
      trackedUsual !== null && dealAmount !== null && dealAmount < trackedUsual
        ? trackedUsual
        : null;

    let savingVsUsualPct: number | null = null;
    if (usualPrice !== null && dealAmount !== null) {
      const pct = Math.round(((usualPrice - dealAmount) / usualPrice) * 100);
      if (pct >= rules.minUsualSavingPct) savingVsUsualPct = pct;
    }

    const savingPct = saving?.percent ?? savingVsUsualPct ?? null;

    const belowGoal = Boolean(
      sizeMatches &&
        product &&
        product.targetPrice !== null &&
        dealAmount !== null &&
        dealAmount <= product.targetPrice
    );

    const elsewhere = sizeMatches ? elsewhereOnList(product, deal.shop) : null;

    const expiresMs = deal.expires_at ? Date.parse(deal.expires_at) : NaN;
    const endsSoon = Boolean(
      !Number.isNaN(expiresMs) &&
        expiresMs > now &&
        expiresMs <= now + rules.endingSoonHours * HOUR_MS
    );
    const timeLeft = timeLeftLabel(deal.expires_at, now);

    const reasons: WorthReason[] = [];
    if (belowGoal) {
      reasons.push({ kind: 'below_goal', label: 'Below goal' });
    }
    if (match?.kind === 'item') {
      reasons.push({ kind: 'list_item', label: 'On your list' });
    } else if (match?.kind === 'brand') {
      reasons.push({ kind: 'brand', label: match.label });
    }
    if (savingVsUsualPct !== null) {
      reasons.push({ kind: 'below_usual', label: `${savingVsUsualPct}% below usual` });
    } else if (saving?.percent === 50) {
      reasons.push({ kind: 'saving', label: 'Half price' });
    }
    if (votes >= rules.minVotesPopular && reasons.length < 2) {
      reasons.push({ kind: 'popular', label: `${votes} votes` });
    }
    if (endsSoon && timeLeft && reasons.length < 3) {
      reasons.push({ kind: 'ends_soon', label: timeLeft });
    }

    const item: WorthDealItem = {
      id: deal.node_id,
      title: deal.title,
      url,
      shop: deal.shop,
      shopName: shopInfo.name,
      shopDomain: shopInfo.domain,
      tab: deal.tab === 'online' ? 'online' : 'shops',
      votes,
      price,
      saving,
      savingPct,
      usualPrice,
      savingVsUsualPct,
      belowGoal,
      elsewhere,
      image: deal.image_url ? cleanHttpUrl(deal.image_url) : null,
      postedAt: deal.posted_at,
      posted: postedAgoLabel(deal.posted_at, now),
      timeLeft,
      endsSoon,
      match:
        match?.kind === 'item'
          ? { kind: 'item', productId: match.id, label: match.label }
          : match?.kind === 'brand'
            ? { kind: 'brand', label: match.label, followed: match.followed }
            : null,
      reasons: reasons.slice(0, 3)
    };

    const isListMatch = match !== null && votes >= rules.minListMatchVotes;
    const hasRealValue = price !== null || savingPct !== null;
    const isStrongSaving =
      savingPct !== null &&
      savingPct >= rules.minSavingPct &&
      votes >= rules.minVotesWithSaving;
    const isPopularSpecial =
      votes >= rules.minVotesPopular &&
      (price !== null || (savingPct !== null && savingPct >= rules.minPopularSavingPct));
    const isStandout = hasRealValue && (isStrongSaving || isPopularSpecial);

    if (isListMatch) {
      listCandidates.push(item);
    } else if (isStandout) {
      if (item.tab === 'online') {
        standoutOnlineCandidates.push(item);
      } else {
        standoutShopCandidates.push(item);
      }
    }

    const qualifiesEndingSoon =
      endsSoon &&
      !Number.isNaN(expiresMs) &&
      (isListMatch ||
        isStandout ||
        (hasRealValue && votes >= 10 && ((savingPct ?? 0) >= 20 || price !== null)));

    if (qualifiesEndingSoon) {
      endingSoonCandidates.push({ item, expiresMs });
    }
  }

  listCandidates.sort(compareListMatches);
  const forYourList = listCandidates.slice(0, rules.maxForYourList);

  standoutShopCandidates.sort(compareStandout);
  const standoutShops = pickRoundRobin(
    standoutShopCandidates,
    rules.maxStandoutPerShop,
    rules.maxStandoutShops
  );

  standoutOnlineCandidates.sort(compareStandout);
  const standoutOnline = pickRoundRobin(
    standoutOnlineCandidates,
    rules.maxStandoutPerShop,
    rules.maxStandoutOnline
  );

  // Surface remaining ending-soon deals without duplicating rows already shown above.
  const shownIds = new Set<number>([
    ...forYourList.map((item) => item.id),
    ...standoutShops.map((item) => item.id),
    ...standoutOnline.map((item) => item.id)
  ]);

  const endingSoon = endingSoonCandidates
    .filter((entry) => !shownIds.has(entry.item.id))
    .sort((a, b) => a.expiresMs - b.expiresMs || b.item.votes - a.item.votes)
    .slice(0, rules.maxEndingSoon)
    .map((entry) => entry.item);

  return {
    forYourList,
    standoutShops,
    standoutOnline,
    endingSoon,
    pausedSkippedCount,
    pausedShopNames: [...pausedShopNameSet].sort((a, b) => a.localeCompare(b)),
    totalLiveActiveConsidered: activeRecentDeals.length
  };
}
