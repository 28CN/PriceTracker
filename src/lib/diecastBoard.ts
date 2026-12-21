export type DiecastSectionId =
  | 'hw_mainline_chases'
  | 'mbx_chases'
  | 'hw_car_culture_chases'
  | 'hw_monster_trucks_th'
  | 'hw_street_standouts'
  | 'hw_rigs_novelty'
  | 'other_brand_hype';

export type ReleaseStatus = 'out' | 'coming' | 'archived';
export type AuAvailability = ReleaseStatus;

export type ChaseTier =
  | 'STH'
  | 'TH'
  | 'Hot Single'
  | 'Super Chase'
  | 'Short Pack'
  | 'Collectors'
  | '0/5'
  | 'Redline TH'
  | 'Spectraflame Chase'
  | 'Metal Base'
  | 'Team Transport'
  | '2-Pack'
  | 'Hauler'
  | 'Hype';

export type BoardTab = 'current' | 'leftovers_2025' | 'archive';

export type MainlineSubFilter = 'all' | 'STH' | 'TH' | 'Hot Single';

export type MatchboxFormatFilter =
  | 'all'
  | 'Basics'
  | 'Power Grabs'
  | 'Moving Parts'
  | 'Collectors';

/** Reserved for Phase 2 China marketplace pricing (Taobao / Pinduoduo / Xianyu). */
export type CnPriceRef = {
  platform: 'taobao' | 'pinduoduo' | 'xianyu';
  priceCny: number;
  carded: boolean;
  confidence: 'high' | 'medium' | 'low';
  checkedAt: string;
  sourceUrl?: string;
};

export type CardCornerGuide = {
  year: number;
  colorName: string;
  colorKey: 'blue' | 'orange' | 'white' | 'yellow' | 'teal' | 'red';
  summary: string;
};

export type DiecastItem = {
  id: string;
  section: DiecastSectionId;
  brand: 'Hot Wheels' | 'Matchbox' | 'Tomica' | 'Other';
  line: string;
  year: number;
  caseOrMix: string;
  /** Numeric order within a year (e.g. Case A=1..Q=15, Mix 1=1..12) for deterministic sorting. */
  caseOrder: number;
  toyCode: string | null;
  seriesName: string | null;
  seriesNumber: string | null;
  castingName: string;
  tier: ChaseTier;
  auStatus: AuAvailability;
  image: string | null;
  imageKind: 'carded' | 'loose' | 'none';
  spotTip: string | null;
  whyWorth: string | null;
  /** Stored for future Chinese i18n; intentionally not rendered in English UI yet. */
  zhName?: string;
  zhNote?: string;
  /** Reserved for Phase 2 verified China pricing lookups. */
  cnPriceRef?: CnPriceRef | null;
  sources: string[];
};

export type DiecastBoardData = {
  version: number;
  updatedAt: string;
  auFocusNote: string;
  cardCornerGuides: CardCornerGuide[];
  items: DiecastItem[];
};

export type SectionMeta = {
  id: DiecastSectionId;
  title: string;
  shortLabel: string;
  tip: string;
};

export const SECTION_ORDER: readonly DiecastSectionId[] = [
  'hw_mainline_chases',
  'mbx_chases',
  'hw_car_culture_chases',
  'hw_monster_trucks_th',
  'hw_street_standouts',
  'hw_rigs_novelty',
  'other_brand_hype'
] as const;

export const SECTION_META: Record<DiecastSectionId, SectionMeta> = {
  hw_mainline_chases: {
    id: 'hw_mainline_chases',
    title: 'Hot Wheels Mainline',
    shortLabel: 'Mainline',
    tip: 'Scan the top-right collector numbers (#/250) on pegs first. STH cars have Spectraflame paint, Real Riders and a gold flame on the card; regular THs carry a silver flame.'
  },
  mbx_chases: {
    id: 'mbx_chases',
    title: 'Matchbox',
    shortLabel: 'Matchbox',
    tip: 'Basics (blister), Power Grabs (small 24-box paper trays at Woolworths/Costco), Moving Parts (SC chase) and Collectors (blister with car on top + mini collector box underneath).'
  },
  hw_car_culture_chases: {
    id: 'hw_car_culture_chases',
    title: 'Car Culture 0/5 Chase',
    shortLabel: '0/5 Chase',
    tip: 'Numbered 0/5 in the corner of the card art. 2026 marks Car Culture 10th Anniversary with gold chases; 2027 returns to matte-black chases.'
  },
  hw_monster_trucks_th: {
    id: 'hw_monster_trucks_th',
    title: 'Monster Trucks',
    shortLabel: 'Monster Trucks',
    tip: 'Redline TH trucks have a redline rim ring on the giant tyres and a flame-inside-tyre emblem. Iconic movie castings also carry strong resale even when unnumbered.'
  },
  hw_street_standouts: {
    id: 'hw_street_standouts',
    title: 'Silver & Street Picks',
    shortLabel: 'Silver & Street',
    tip: 'Hidden Pantone Spectraflame chases, metal-base Silver Series chases, short-packed 1/10-case cars, Car Culture standouts, 2-Packs and Team Transport sets.'
  },
  hw_rigs_novelty: {
    id: 'hw_rigs_novelty',
    title: 'Rigs, Haulers & Novelty',
    shortLabel: 'Rigs & Haulers',
    tip: 'Super Rigs and Track Fleet haulers that carry collector premiums due to 1-per-case ratios, licensed trucks or standout novelty castings.'
  },
  other_brand_hype: {
    id: 'other_brand_hype',
    title: 'Other Brands',
    shortLabel: 'Other Brands',
    tip: 'Selective high-demand releases from Tomica and other pegs. Brand name is shown on each card; low-margin regulars are omitted.'
  }
};

export const AU_STATUS_WEIGHT: Record<AuAvailability, number> = {
  out: 100,
  coming: 50,
  archived: 0
};

export const AU_STATUS_LABEL: Record<AuAvailability, string> = {
  out: 'Out',
  coming: 'Coming',
  archived: 'Archived'
};

const TIER_SORT_RANK: Record<ChaseTier, number> = {
  STH: 14,
  '0/5': 13,
  'Super Chase': 12,
  'Spectraflame Chase': 11,
  'Redline TH': 10,
  'Metal Base': 9,
  'Short Pack': 8,
  Collectors: 7,
  '2-Pack': 6,
  'Team Transport': 5,
  Hauler: 4,
  Hype: 3,
  TH: 2,
  'Hot Single': 1
};

export function sortDiecastItems(items: readonly DiecastItem[]): DiecastItem[] {
  return [...items].sort((a, b) => {
    const statusDiff = AU_STATUS_WEIGHT[b.auStatus] - AU_STATUS_WEIGHT[a.auStatus];
    if (statusDiff !== 0) return statusDiff;
    if (a.auStatus === 'coming') {
      if (a.year !== b.year) return a.year - b.year;
      if (a.caseOrder !== b.caseOrder) return a.caseOrder - b.caseOrder;
    } else {
      if (b.year !== a.year) return b.year - a.year;
      if (b.caseOrder !== a.caseOrder) return b.caseOrder - a.caseOrder;
    }
    const tierDiff = TIER_SORT_RANK[b.tier] - TIER_SORT_RANK[a.tier];
    if (tierDiff !== 0) return tierDiff;
    return a.castingName.localeCompare(b.castingName);
  });
}

function matchesQuery(item: DiecastItem, normalizedQuery: string): boolean {
  if (!normalizedQuery) return true;
  const fields = [
    item.castingName,
    item.toyCode ?? '',
    item.caseOrMix,
    item.seriesName ?? '',
    item.seriesNumber ?? '',
    item.line,
    item.brand,
    item.tier,
    item.spotTip ?? '',
    item.whyWorth ?? '',
    String(item.year)
  ];
  return fields.some((field) => field.toLowerCase().includes(normalizedQuery));
}

export function matchesBoardTab(item: DiecastItem, tab: BoardTab): boolean {
  switch (tab) {
    case 'current':
      return item.year >= 2026 && item.auStatus !== 'archived';
    case 'leftovers_2025':
      return item.year === 2025 && item.auStatus !== 'archived';
    case 'archive':
      return item.auStatus === 'archived';
  }
}

export function filterDiecastItems(
  items: readonly DiecastItem[],
  options: {
    tab: BoardTab;
    query?: string;
    section?: DiecastSectionId | null;
    mainlineFilter?: MainlineSubFilter;
    matchboxFilter?: MatchboxFormatFilter;
  }
): DiecastItem[] {
  const normalizedQuery = (options.query ?? '').trim().toLowerCase();
  const mainlineFilter = options.mainlineFilter ?? 'all';
  const matchboxFilter = options.matchboxFilter ?? 'all';

  const filtered = items.filter((item) => {
    if (!matchesBoardTab(item, options.tab)) return false;
    if (options.section && item.section !== options.section) return false;
    if (
      item.section === 'hw_mainline_chases' &&
      mainlineFilter !== 'all' &&
      item.tier !== mainlineFilter
    ) {
      return false;
    }
    if (
      item.section === 'mbx_chases' &&
      matchboxFilter !== 'all' &&
      item.line !== matchboxFilter
    ) {
      return false;
    }
    return matchesQuery(item, normalizedQuery);
  });

  return sortDiecastItems(filtered);
}

export type DiecastSectionGroup = {
  meta: SectionMeta;
  items: DiecastItem[];
};

export function groupBySection(items: readonly DiecastItem[]): DiecastSectionGroup[] {
  const buckets = new Map<DiecastSectionId, DiecastItem[]>();
  for (const id of SECTION_ORDER) {
    buckets.set(id, []);
  }
  for (const item of items) {
    const bucket = buckets.get(item.section);
    if (bucket) bucket.push(item);
  }
  const groups: DiecastSectionGroup[] = [];
  for (const id of SECTION_ORDER) {
    const list = buckets.get(id) ?? [];
    if (list.length > 0) {
      groups.push({ meta: SECTION_META[id], items: sortDiecastItems(list) });
    }
  }
  return groups;
}

export function countItemsByTab(items: readonly DiecastItem[]): Record<BoardTab, number> {
  const counts: Record<BoardTab, number> = {
    current: 0,
    leftovers_2025: 0,
    archive: 0
  };
  for (const item of items) {
    if (matchesBoardTab(item, 'current')) counts.current += 1;
    if (matchesBoardTab(item, 'leftovers_2025')) counts.leftovers_2025 += 1;
    if (matchesBoardTab(item, 'archive')) counts.archive += 1;
  }
  return counts;
}

export function extractCollectorNumber(seriesNumber: string | null): number | null {
  if (!seriesNumber) return null;
  const match = seriesNumber.match(/^#?(\d{1,3})\/250$/);
  if (!match) return null;
  const num = Number.parseInt(match[1], 10);
  return Number.isFinite(num) ? num : null;
}

export type QuickScanYearGroup = {
  year: number;
  entries: Array<{
    num: number;
    label: string;
    item: DiecastItem;
  }>;
};

export function getQuickScanNumbers(items: readonly DiecastItem[]): QuickScanYearGroup[] {
  const byYear = new Map<number, Array<{ num: number; label: string; item: DiecastItem }>>();

  for (const item of items) {
    const num = extractCollectorNumber(item.seriesNumber);
    if (num === null) continue;
    const list = byYear.get(item.year) ?? [];
    list.push({ num, label: String(num), item });
    byYear.set(item.year, list);
  }

  return [...byYear.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([year, entries]) => ({
      year,
      entries: entries.sort((a, b) => {
        if (a.num !== b.num) return a.num - b.num;
        return TIER_SORT_RANK[b.item.tier] - TIER_SORT_RANK[a.item.tier];
      })
    }));
}
