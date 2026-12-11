import {
  cleanTitleForCaseWave,
  parseCaseWave,
  type CaseWaveInfo
} from '@/lib/caseWave';
import {
  HOME_DIGEST_DAYS,
  HOME_DIGEST_LIMIT,
  type FollowPref,
  type SeriesFindView
} from '@/lib/follows';
import { cleanHttpUrl } from '@/lib/productUrl';

export type SeriesLine =
  | 'Car Culture'
  | 'Fast & Furious'
  | 'Boulevard'
  | 'Team Transport'
  | 'Silver Series'
  | 'Pop Culture'
  | 'Moving Parts'
  | 'Collectors'
  | 'Mainline'
  | 'Premium'
  | 'Other';

export type TrackedProductRef = {
  name: string;
  urls: readonly string[];
};

export type TrackedLookup = {
  urls: ReadonlySet<string>;
  titles: ReadonlySet<string>;
};

export type SeriesFindEntry = {
  find: SeriesFindView;
  line: SeriesLine;
  caseWaveLabel: string | null;
  isTracked: boolean;
};

export type SeriesGroup = {
  key: string;
  line: SeriesLine;
  newCount: number;
  trackedCount: number;
  finds: SeriesFindEntry[];
};

export type HomeDigestGroupSummary = {
  key: string;
  line: SeriesLine;
  newCount: number;
};

export type HomeDigestGroups = {
  total: number;
  groups: HomeDigestGroupSummary[];
  items: SeriesFindEntry[];
};

export type TrackFindResult =
  | { ok: true }
  | { ok: false; error: string; rateLimited?: boolean };

export type SequentialTrackSummary = {
  attempted: number;
  succeeded: number;
  failed: number;
  rateLimited: boolean;
};

export const TRACK_ALL_CAP = 10;
export const HOME_DIGEST_MAX_GROUPS = 3;

const HOT_WHEELS_RE = /\bhot\s*-?\s*wheels\b/i;
const MATCHBOX_RE = /\bmatch\s*-?\s*box\b/i;
const TEAM_TRANSPORT_RE = /\bteam\s+transport\b/i;
const CAR_CULTURE_RE = /\bcar\s+culture\b/i;
const FAST_FURIOUS_RE = /\bfast\s*(?:&|and|\+)\s*furious\b/i;
const BOULEVARD_RE = /\bboulevard\b/i;
const SILVER_SERIES_RE = /\bsilver\s+series\b/i;
const POP_CULTURE_RE = /\bpop\s+culture\b/i;
const MOVING_PARTS_RE = /\bmoving\s+parts\b/i;
const MATCHBOX_COLLECTORS_RE = /\bmatch\s*-?\s*box\s+collectors?\b/i;
const COLLECTOR_WORD_RE = /\bcollectors?\b/i;
const COLLECTOR_STORAGE_RE = /\bcollector(?:'s)?\s+(?:display|carry|carrying|storage)\s+case\b/i;
const MAINLINE_RE = /\b(?:mainline|basic\s+(?:car|vehicle|assort(?:ment|ed))|single\s+car)\b/i;
const PREMIUM_RE = /\bpremium\b/i;
const DIECAST_HINT_RE = /\b(?:1:64|die-?cast|premium)\b/i;

const LINE_KEYS: Record<SeriesLine, string> = {
  'Car Culture': 'car-culture',
  'Fast & Furious': 'fast-and-furious',
  Boulevard: 'boulevard',
  'Team Transport': 'team-transport',
  'Silver Series': 'silver-series',
  'Pop Culture': 'pop-culture',
  'Moving Parts': 'moving-parts',
  Collectors: 'collectors',
  Mainline: 'mainline',
  Premium: 'premium',
  Other: 'other'
};

export function seriesLineKey(line: SeriesLine): string {
  return LINE_KEYS[line];
}

export function normaliseExactTitle(title: string): string {
  return title.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function buildTrackedLookup(
  trackedProducts?: readonly TrackedProductRef[] | null
): TrackedLookup | null {
  if (!trackedProducts) return null;
  const urls = new Set<string>();
  const titles = new Set<string>();
  for (const product of trackedProducts) {
    const title = normaliseExactTitle(product.name);
    if (title) titles.add(title);
    for (const rawUrl of product.urls) {
      const cleaned = cleanHttpUrl(rawUrl);
      if (cleaned) urls.add(cleaned);
    }
  }
  return { urls, titles };
}

export function isEntryTracked(
  find: Pick<SeriesFindView, 'url' | 'name' | 'tracked'>,
  lookup: TrackedLookup | null
): boolean {
  if (find.tracked) return true;
  if (!lookup) return false;
  const cleanedUrl = cleanHttpUrl(find.url);
  if (cleanedUrl && lookup.urls.has(cleanedUrl)) return true;
  const title = normaliseExactTitle(find.name);
  return title.length > 0 && lookup.titles.has(title);
}

/**
 * Format a compact year / case / wave label from parsed CaseWaveInfo
 * (e.g. "2026 Case A", "2025 Mix 6", "2026 Wave 3", "Case B · Mix 2", "2026").
 */
export function formatYearCaseWaveLabel(
  info: Pick<CaseWaveInfo, 'year' | 'caseLetter' | 'wave' | 'waveKind'>
): string | null {
  const parts: string[] = [];

  if (info.caseLetter) {
    parts.push(info.year ? `${info.year} Case ${info.caseLetter}` : `Case ${info.caseLetter}`);
  }

  if (info.wave !== null && info.waveKind) {
    const waveLabel = `${info.waveKind} ${info.wave}`;
    parts.push(!info.caseLetter && info.year ? `${info.year} ${waveLabel}` : waveLabel);
  }

  if (parts.length > 0) {
    return parts.join(' · ');
  }

  if (info.year !== null) {
    return String(info.year);
  }

  return null;
}

function lineFromFollowKey(followKey: string): SeriesLine | null {
  const key = followKey.trim();
  if (!key) return null;
  if (TEAM_TRANSPORT_RE.test(key)) return 'Team Transport';
  if (CAR_CULTURE_RE.test(key)) return 'Car Culture';
  if (FAST_FURIOUS_RE.test(key)) return 'Fast & Furious';
  if (BOULEVARD_RE.test(key)) return 'Boulevard';
  if (SILVER_SERIES_RE.test(key)) return 'Silver Series';
  if (POP_CULTURE_RE.test(key)) return 'Pop Culture';
  if (MOVING_PARTS_RE.test(key)) return 'Moving Parts';
  if (MATCHBOX_COLLECTORS_RE.test(key)) return 'Collectors';
  if (/\bmainline\b/i.test(key)) return 'Mainline';
  return null;
}

/**
 * Derive a collector series line and optional year/case-wave label from a product title
 * and optional followed series key. Reuses `parseCaseWave` from `src/lib/caseWave.ts`.
 */
export function classifySeriesTitle(
  title: string,
  followKey = ''
): { line: SeriesLine; caseWaveLabel: string | null } {
  const cleaned = cleanTitleForCaseWave(title);
  const key = followKey.trim();
  const baseInfo = parseCaseWave(title);

  const isHotWheels = baseInfo.brand === 'Hot Wheels' || HOT_WHEELS_RE.test(key);
  const isMatchbox = baseInfo.brand === 'Matchbox' || MATCHBOX_RE.test(key);

  let line: SeriesLine | null = null;

  if (cleaned) {
    if (TEAM_TRANSPORT_RE.test(cleaned)) {
      line = 'Team Transport';
    } else if (CAR_CULTURE_RE.test(cleaned)) {
      line = 'Car Culture';
    } else if (FAST_FURIOUS_RE.test(cleaned)) {
      line = 'Fast & Furious';
    } else if (
      BOULEVARD_RE.test(cleaned) &&
      (isHotWheels || BOULEVARD_RE.test(key) || DIECAST_HINT_RE.test(cleaned))
    ) {
      line = 'Boulevard';
    } else if (SILVER_SERIES_RE.test(cleaned)) {
      line = 'Silver Series';
    } else if (POP_CULTURE_RE.test(cleaned) && (isHotWheels || POP_CULTURE_RE.test(key))) {
      line = 'Pop Culture';
    } else if (MOVING_PARTS_RE.test(cleaned)) {
      line = 'Moving Parts';
    } else if (
      !COLLECTOR_STORAGE_RE.test(cleaned) &&
      (MATCHBOX_COLLECTORS_RE.test(cleaned) || (isMatchbox && COLLECTOR_WORD_RE.test(cleaned)))
    ) {
      line = 'Collectors';
    } else if (
      baseInfo.series === 'Mainline' ||
      baseInfo.series === 'Basic' ||
      baseInfo.series === 'Treasure Hunt' ||
      baseInfo.series === 'Super Treasure Hunt' ||
      ((isHotWheels || isMatchbox) && MAINLINE_RE.test(cleaned))
    ) {
      line = 'Mainline';
    } else if (baseInfo.series === 'Premium' || (isHotWheels && PREMIUM_RE.test(cleaned))) {
      line = 'Premium';
    } else if ((isHotWheels || isMatchbox) && baseInfo.caseLetter !== null) {
      line = 'Mainline';
    }
  }

  if (!line) {
    line = lineFromFollowKey(key) ?? 'Other';
  }

  // If the title omitted the brand ("Fast & Furious 2026" or "Silver Series 2026")
  // so `parseCaseWave` had no diecast signal for bare release-year detection, re-run
  // with a brand prefix while preserving car-model-year guards inside `parseCaseWave`.
  let info = baseInfo;
  if (
    cleaned &&
    line !== 'Other' &&
    baseInfo.year === null &&
    baseInfo.caseLetter === null &&
    baseInfo.wave === null &&
    baseInfo.brand === null &&
    baseInfo.series === null
  ) {
    const brandPrefix = line === 'Moving Parts' || line === 'Collectors' ? 'Matchbox' : 'Hot Wheels';
    info = parseCaseWave(`${brandPrefix} ${cleaned}`);
  }

  return {
    line,
    caseWaveLabel: formatYearCaseWaveLabel(info)
  };
}

export function deriveSeriesLine(title: string, followKey = ''): SeriesLine {
  return classifySeriesTitle(title, followKey).line;
}

function safeTimestamp(iso: string): number {
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function compareFindsNewestFirst(a: SeriesFindView, b: SeriesFindView): number {
  const diff = safeTimestamp(b.firstSeenAt) - safeTimestamp(a.firstSeenAt);
  if (diff !== 0) return diff;
  return a.name.localeCompare(b.name);
}

/**
 * Deduplicate finds that appear under multiple followed keys with the same shop URL,
 * keeping the cheapest non-null price (or newest sighting on a tie) and preserving `tracked`.
 */
function dedupeFinds(finds: readonly SeriesFindView[]): SeriesFindView[] {
  const byUrl = new Map<string, SeriesFindView>();
  for (const find of finds) {
    const key = cleanHttpUrl(find.url) || find.id;
    const existing = byUrl.get(key);
    if (!existing) {
      byUrl.set(key, find);
      continue;
    }
    const existingPrice = existing.price;
    const nextPrice = find.price;
    const pickNext =
      (nextPrice !== null && existingPrice === null) ||
      (nextPrice !== null && existingPrice !== null && nextPrice < existingPrice) ||
      (nextPrice === existingPrice && safeTimestamp(find.firstSeenAt) > safeTimestamp(existing.firstSeenAt));
    const winner = pickNext ? find : existing;
    const tracked = existing.tracked || find.tracked;
    byUrl.set(key, tracked === winner.tracked ? winner : { ...winner, tracked });
  }
  return Array.from(byUrl.values());
}

function compareGroups(a: SeriesGroup, b: SeriesGroup): number {
  const aHasNew = a.newCount > 0;
  const bHasNew = b.newCount > 0;
  if (aHasNew !== bHasNew) return aHasNew ? -1 : 1;

  const aOther = a.line === 'Other';
  const bOther = b.line === 'Other';
  if (aOther !== bOther) return aOther ? 1 : -1;

  const aNewest = a.finds[0] ? safeTimestamp(a.finds[0].find.firstSeenAt) : 0;
  const bNewest = b.finds[0] ? safeTimestamp(b.finds[0].find.firstSeenAt) : 0;
  if (aNewest !== bNewest) return bNewest - aNewest;

  if (a.newCount !== b.newCount) return b.newCount - a.newCount;

  return a.line.localeCompare(b.line);
}

/**
 * Group finds belonging to active follows by derived series line.
 * Within each group finds are sorted newest first; unknown titles go to "Other".
 */
export function groupFindsBySeriesLine(
  follows: readonly FollowPref[],
  finds: readonly SeriesFindView[],
  trackedProducts?: readonly TrackedProductRef[] | null
): SeriesGroup[] {
  const activeKeys = new Set(follows.map((follow) => follow.key));
  const scoped =
    activeKeys.size > 0
      ? finds.filter((find) => activeKeys.has(find.followKey))
      : [...finds];
  const uniqueFinds = dedupeFinds(scoped);
  const lookup = buildTrackedLookup(trackedProducts);

  const buckets = new Map<SeriesLine, SeriesFindEntry[]>();
  for (const find of uniqueFinds) {
    const { line, caseWaveLabel } = classifySeriesTitle(find.name, find.followKey);
    const entry: SeriesFindEntry = {
      find,
      line,
      caseWaveLabel,
      isTracked: isEntryTracked(find, lookup)
    };
    const list = buckets.get(line);
    if (list) list.push(entry);
    else buckets.set(line, [entry]);
  }

  const groups: SeriesGroup[] = [];
  for (const [line, entries] of buckets.entries()) {
    entries.sort((a, b) => compareFindsNewestFirst(a.find, b.find));
    let newCount = 0;
    let trackedCount = 0;
    for (const entry of entries) {
      if (entry.isTracked) trackedCount += 1;
      else newCount += 1;
    }
    groups.push({
      key: seriesLineKey(line),
      line,
      newCount,
      trackedCount,
      finds: entries
    });
  }

  groups.sort(compareGroups);
  return groups;
}

/** Key of the first group that has untracked finds, or null if none do. */
export function defaultOpenGroupKey(groups: readonly SeriesGroup[]): string | null {
  return groups.find((group) => group.newCount > 0)?.key ?? null;
}

/** Compact plain-English count label for a group header (e.g. "5 new" or "5 new · 2 tracked"). */
export function formatGroupCounts(
  group: Pick<SeriesGroup, 'newCount' | 'trackedCount'>,
  showTrackedCount = true
): string {
  const parts: string[] = [];
  if (group.newCount > 0) {
    parts.push(`${group.newCount} new`);
  }
  if (showTrackedCount && group.trackedCount > 0) {
    parts.push(`${group.trackedCount} tracked`);
  }
  return parts.join(' · ');
}

/**
 * Compact digest for the signed-in dashboard "New in shops" card:
 * untracked finds from the last 14 days, top 3 group summaries, and top 3 newest finds.
 */
export function selectHomeDigestGroups(
  follows: readonly FollowPref[],
  finds: readonly SeriesFindView[],
  options?: {
    trackedProducts?: readonly TrackedProductRef[] | null;
    nowMs?: number;
  }
): HomeDigestGroups {
  const nowMs = options?.nowMs ?? Date.now();
  const cutoff = nowMs - HOME_DIGEST_DAYS * 86_400_000;
  const activeKeys = new Set(follows.map((follow) => follow.key));
  const lookup = buildTrackedLookup(options?.trackedProducts);

  const recentFinds = dedupeFinds(
    finds.filter((find) => {
      if (activeKeys.size > 0 && !activeKeys.has(find.followKey)) return false;
      const seenMs = Date.parse(find.firstSeenAt);
      return !Number.isNaN(seenMs) && seenMs >= cutoff;
    })
  );

  const untrackedEntries: SeriesFindEntry[] = [];
  const byLine = new Map<SeriesLine, SeriesFindEntry[]>();

  for (const find of recentFinds) {
    if (isEntryTracked(find, lookup)) continue;
    const { line, caseWaveLabel } = classifySeriesTitle(find.name, find.followKey);
    const entry: SeriesFindEntry = {
      find,
      line,
      caseWaveLabel,
      isTracked: false
    };
    untrackedEntries.push(entry);
    const list = byLine.get(line);
    if (list) list.push(entry);
    else byLine.set(line, [entry]);
  }

  untrackedEntries.sort((a, b) => compareFindsNewestFirst(a.find, b.find));

  const rankedGroups: SeriesGroup[] = [];
  for (const [line, entries] of byLine.entries()) {
    entries.sort((a, b) => compareFindsNewestFirst(a.find, b.find));
    rankedGroups.push({
      key: seriesLineKey(line),
      line,
      newCount: entries.length,
      trackedCount: 0,
      finds: entries
    });
  }
  rankedGroups.sort(compareGroups);

  return {
    total: untrackedEntries.length,
    groups: rankedGroups.slice(0, HOME_DIGEST_MAX_GROUPS).map((group) => ({
      key: group.key,
      line: group.line,
      newCount: group.newCount
    })),
    items: untrackedEntries.slice(0, HOME_DIGEST_LIMIT)
  };
}

/** Select up to `cap` (default 10) untracked finds from a group for a single "Track all" tap. */
export function selectTrackAllBatch(
  entries: readonly SeriesFindEntry[],
  cap = TRACK_ALL_CAP
): SeriesFindEntry[] {
  const limit = Math.max(0, Math.floor(cap));
  const batch: SeriesFindEntry[] = [];
  for (const entry of entries) {
    if (entry.isTracked) continue;
    batch.push(entry);
    if (batch.length >= limit) break;
  }
  return batch;
}

/** Label for the per-group bottom-left "Track all" button before and during confirmation. */
export function trackAllButtonLabel(
  untrackedCount: number,
  confirming: boolean,
  cap = TRACK_ALL_CAP
): string {
  const batchCount = Math.min(Math.max(0, untrackedCount), cap);
  if (confirming) {
    return `Confirm track ${batchCount}`;
  }
  if (untrackedCount > cap) {
    return `Track all (${batchCount} of ${untrackedCount})`;
  }
  return `Track all (${batchCount})`;
}

/**
 * Run a single-find track callback sequentially across a batch, reporting per-row
 * start/progress/error callbacks and stopping cleanly on unmount or rate-limiting.
 */
export async function runSequentialTrack(
  entries: readonly SeriesFindEntry[],
  trackOne: (find: SeriesFindView) => Promise<TrackFindResult>,
  callbacks?: {
    onStart?: (find: SeriesFindView, index: number, total: number) => void;
    onSuccess?: (find: SeriesFindView, index: number, total: number) => void;
    onError?: (find: SeriesFindView, error: string, index: number, total: number) => void;
    onProgress?: (done: number, total: number) => void;
    shouldStop?: () => boolean;
  }
): Promise<SequentialTrackSummary> {
  const total = entries.length;
  let attempted = 0;
  let succeeded = 0;
  let failed = 0;
  let rateLimited = false;

  for (let i = 0; i < total; i += 1) {
    if (callbacks?.shouldStop?.()) break;
    const find = entries[i].find;
    callbacks?.onStart?.(find, i, total);
    attempted += 1;

    let result: TrackFindResult;
    try {
      result = await trackOne(find);
    } catch (err) {
      result = {
        ok: false,
        error: err instanceof Error ? err.message : 'Could not track product.'
      };
    }

    if (result.ok) {
      succeeded += 1;
      callbacks?.onSuccess?.(find, i, total);
    } else {
      failed += 1;
      callbacks?.onError?.(find, result.error, i, total);
      if (result.rateLimited) {
        rateLimited = true;
        callbacks?.onProgress?.(attempted, total);
        break;
      }
    }

    callbacks?.onProgress?.(attempted, total);
  }

  return { attempted, succeeded, failed, rateLimited };
}
