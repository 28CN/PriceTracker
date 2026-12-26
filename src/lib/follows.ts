import { brandKey } from '@/lib/dealMatch';
import { browserCanLoadImage } from '@/lib/productImage';
import { cleanHttpUrl } from '@/lib/productUrl';
import { retailerKey } from '@/lib/retailer';

export type FollowPref = {
  key: string;
  label: string;
  autoAdd: boolean;
};

export type SeriesFindView = {
  id: string;
  followKey: string;
  retailer: string;
  url: string;
  name: string;
  imageUrl: string | null;
  price: number | null;
  firstSeenAt: string;
  lastSeenAt: string;
  tracked: boolean;
};

export type FollowsResponse = {
  follows: FollowPref[];
  finds: SeriesFindView[];
};

export const FOLLOW_SUGGESTIONS: readonly string[] = [
  'Hot Wheels Premium',
  'Car Culture',
  'Team Transport',
  'Hot Wheels Boulevard',
  'Matchbox Moving Parts',
  'Matchbox Collectors',
  'LEGO Minifigures',
  'Makita 18V',
  'DeWalt 18V'
];

export const FINDS_WINDOW_DAYS = 60;
export const FINDS_MAX_RESULTS = 60;
export const NEW_FIND_BADGE_DAYS = 7;
export const HOME_DIGEST_DAYS = 14;
export const HOME_DIGEST_LIMIT = 3;
export const FOLLOWED_CATEGORY_NAME = 'Followed';
export const FIND_THUMB_WIDTH = 96;

/** Request a small resized copy from cdn.shopify.com unless a width parameter is already set. */
export function shopifyThumbUrl(url: string, width = FIND_THUMB_WIDTH): string {
  try {
    const parsed = new URL(url);
    if (parsed.hostname.toLowerCase() !== 'cdn.shopify.com') return url;
    if (parsed.searchParams.has('width')) return url;
    parsed.searchParams.set('width', String(width));
    return parsed.toString();
  } catch {
    return url;
  }
}

/** Normalise a list of tracked URLs into a cleaned lookup set. */
export function normaliseTrackedUrlSet(urls: readonly string[]): Set<string> {
  const out = new Set<string>();
  for (const raw of urls) {
    const cleaned = cleanHttpUrl(raw);
    if (cleaned) out.add(cleaned);
  }
  return out;
}

export function isFindTracked(url: string, trackedSet: ReadonlySet<string>): boolean {
  const cleaned = cleanHttpUrl(url);
  return cleaned !== null && trackedSet.has(cleaned);
}

/** True when a find was first seen within the last `days` days (default 7). */
export function isNewFind(
  firstSeenAt: string,
  nowMs = Date.now(),
  days = NEW_FIND_BADGE_DAYS
): boolean {
  const seenMs = Date.parse(firstSeenAt);
  if (Number.isNaN(seenMs)) return false;
  return nowMs - seenMs <= days * 86_400_000;
}

/** Untracked finds from the last 14 days, newest first, for the home card. */
export function selectHomeDigestFinds(
  finds: readonly SeriesFindView[],
  nowMs = Date.now()
): { total: number; items: SeriesFindView[] } {
  const cutoff = nowMs - HOME_DIGEST_DAYS * 86_400_000;
  const eligible = finds
    .filter((find) => {
      if (find.tracked) return false;
      const seenMs = Date.parse(find.firstSeenAt);
      return !Number.isNaN(seenMs) && seenMs >= cutoff;
    })
    .sort((a, b) => Date.parse(b.firstSeenAt) - Date.parse(a.firstSeenAt));

  return {
    total: eligible.length,
    items: eligible.slice(0, HOME_DIGEST_LIMIT)
  };
}

/** Suggestions that are not yet followed. */
export function availableSuggestions(follows: readonly FollowPref[]): string[] {
  const followed = new Set(follows.map((follow) => follow.key));
  return FOLLOW_SUGGESTIONS.filter((label) => {
    const key = brandKey(label);
    return key !== null && !followed.has(key);
  });
}

export type FindThumbDisplay =
  | { kind: 'image'; src: string }
  | { kind: 'shop'; retailer: string; url: string; slug: string | null }
  | { kind: 'placeholder' };

/** Pick the thumbnail representation for a series find: photo, shop logo tile, or generic icon. */
export function resolveFindThumb(
  find: Pick<SeriesFindView, 'imageUrl' | 'retailer' | 'url'>,
  broken = false
): FindThumbDisplay {
  if (find.imageUrl && !broken && browserCanLoadImage(find.imageUrl)) {
    return { kind: 'image', src: find.imageUrl };
  }
  const retailer = find.retailer.trim();
  if (retailer) {
    return {
      kind: 'shop',
      retailer,
      url: find.url,
      slug: retailerKey(find.url || retailer)
    };
  }
  return { kind: 'placeholder' };
}

/** Group finds under each followed series (newest first within each group). */
export function groupFindsByFollow(
  follows: readonly FollowPref[],
  finds: readonly SeriesFindView[]
): Array<{ follow: FollowPref; finds: SeriesFindView[] }> {
  const byKey = new Map<string, SeriesFindView[]>();
  for (const find of finds) {
    const list = byKey.get(find.followKey) ?? [];
    list.push(find);
    byKey.set(find.followKey, list);
  }
  const groups: Array<{ follow: FollowPref; finds: SeriesFindView[] }> = [];
  for (const follow of follows) {
    const list = byKey.get(follow.key);
    if (!list || list.length === 0) continue;
    list.sort((a, b) => Date.parse(b.firstSeenAt) - Date.parse(a.firstSeenAt));
    groups.push({ follow, finds: list });
  }
  return groups;
}
