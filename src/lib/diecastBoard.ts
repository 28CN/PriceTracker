export type DiecastSectionId =
  | 'hw_mainline_chases'
  | 'mbx_chases'
  | 'hw_car_culture_chases'
  | 'hw_hot_singles'
  | 'hw_street_standouts'
  | 'hw_silver_series'
  | 'hw_monster_trucks_th'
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

export type BoardTab = 'all' | 'y2027' | 'y2026' | 'leftovers_2025' | 'archive';

export type MainlineSubFilter = 'all' | 'STH' | 'TH';

export type MatchboxFormatFilter = 'all' | 'Basics' | 'Moving Parts';

export type HotSinglesBrandFilter = 'all' | 'Hot Wheels' | 'Matchbox';

/** Verified China marketplace reference pricing (Xianyu primary). */
export type CnPriceRef = {
  platform: 'taobao' | 'pinduoduo' | 'xianyu';
  /** Median CNY price of filtered valid carded listings. */
  priceCny: number;
  /** Interquartile range (P25–P75) in CNY when sampleCount >= 3. */
  lowCny?: number | null;
  highCny?: number | null;
  /** Number of valid carded listings passing strict noise & casting filters. */
  sampleCount?: number;
  carded: boolean;
  confidence: 'high' | 'medium' | 'low';
  checkedAt: string;
  query?: string;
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
  'hw_hot_singles',
  'hw_street_standouts',
  'hw_silver_series',
  'hw_monster_trucks_th',
  'hw_rigs_novelty',
  'other_brand_hype'
] as const;

/** Sections where non-chase picks can be hidden and restored per user. */
export const HIDEABLE_SECTIONS: ReadonlySet<DiecastSectionId> = new Set(['hw_hot_singles']);

export const SECTION_META: Record<DiecastSectionId, SectionMeta> = {
  hw_mainline_chases: {
    id: 'hw_mainline_chases',
    title: 'Hot Wheels Mainline Chases',
    shortLabel: 'Mainline Chases',
    tip: 'Official STH and TH chases only. STH cars have Spectraflame paint, Real Riders and a gold flame on the card; regular THs carry a silver flame.'
  },
  mbx_chases: {
    id: 'mbx_chases',
    title: 'Matchbox Super Chase',
    shortLabel: 'Matchbox Chase',
    tip: 'Official Super Chase releases only (Basics and Moving Parts). Basics Super Chases also ship inside Woolworths/Costco Power Grabs paper trays.'
  },
  hw_car_culture_chases: {
    id: 'hw_car_culture_chases',
    title: 'Car Culture 0/5 Chase',
    shortLabel: '0/5 Chase',
    tip: 'Numbered 0/5 in the corner of the card art. 2026 marks Car Culture 10th Anniversary with gold chases; 2027 returns to matte-black chases.'
  },
  hw_hot_singles: {
    id: 'hw_hot_singles',
    title: 'Hot Singles, Short-Packs & Mystery Bags',
    shortLabel: 'Hot Singles',
    tip: 'Demand-driven mainline singles, short-packed Matchbox regulars, and Coles/Costco Mystery Models blind-bag chases (#01–#03 back-flap codes). Hide any pick you want to skip.'
  },
  hw_street_standouts: {
    id: 'hw_street_standouts',
    title: 'Gold Label & Premium Picks',
    shortLabel: 'Gold / Premium',
    tip: 'Car Culture, Racing Culture, Fast & Furious Premium, Legends Tour, 2-Packs and Team Transport sets (2-Packs and haulers sorted at the bottom). Low-margin forced-allocation regulars are pruned.'
  },
  hw_silver_series: {
    id: 'hw_silver_series',
    title: 'Silver Series Picks',
    shortLabel: 'Silver Series',
    tip: 'Hidden Pantone Spectraflame chases, metal-base Silver Series standouts, Ferrari Silver, and seasonal editions (e.g. Lunar New Year).'
  },
  hw_monster_trucks_th: {
    id: 'hw_monster_trucks_th',
    title: 'Monster Trucks TH',
    shortLabel: 'Monster TH',
    tip: 'Official Redline TH Monster Trucks only: look for a redline rim ring on the giant tyres and a flame-inside-tyre emblem.'
  },
  hw_rigs_novelty: {
    id: 'hw_rigs_novelty',
    title: 'Rigs, Haulers & Novelty',
    shortLabel: 'Rigs & Haulers',
    tip: 'Pop Culture novelties, movie Monster Trucks and Track Fleet haulers (haulers sorted at the bottom). Repeat pegwarmers are pruned.'
  },
  other_brand_hype: {
    id: 'other_brand_hype',
    title: 'Other Brands',
    shortLabel: 'Other Brands',
    tip: 'Selective high-demand releases from Tomica, Spin Master Monster Jam chases and other supermarket pegs. Brand name is shown on each card.'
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

const HAULER_OR_PACK_TIERS: ReadonlySet<ChaseTier> = new Set([
  'Team Transport',
  '2-Pack',
  'Hauler'
]);

export function sortDiecastItems(items: readonly DiecastItem[]): DiecastItem[] {
  return [...items].sort((a, b) => {
    const statusDiff = AU_STATUS_WEIGHT[b.auStatus] - AU_STATUS_WEIGHT[a.auStatus];
    if (statusDiff !== 0) return statusDiff;
    const haulerDiff =
      Number(HAULER_OR_PACK_TIERS.has(a.tier)) - Number(HAULER_OR_PACK_TIERS.has(b.tier));
    if (haulerDiff !== 0) return haulerDiff;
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
    case 'all':
      return item.auStatus !== 'archived';
    case 'y2027':
      return item.year >= 2027 && item.auStatus !== 'archived';
    case 'y2026':
      return item.year === 2026 && item.auStatus !== 'archived';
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
    hotSinglesBrandFilter?: HotSinglesBrandFilter;
  }
): DiecastItem[] {
  const normalizedQuery = (options.query ?? '').trim().toLowerCase();
  const mainlineFilter = options.mainlineFilter ?? 'all';
  const matchboxFilter = options.matchboxFilter ?? 'all';
  const hotSinglesBrandFilter = options.hotSinglesBrandFilter ?? 'all';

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
    if (
      item.section === 'hw_hot_singles' &&
      hotSinglesBrandFilter !== 'all' &&
      item.brand !== hotSinglesBrandFilter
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
    all: 0,
    y2027: 0,
    y2026: 0,
    leftovers_2025: 0,
    archive: 0
  };
  for (const item of items) {
    if (matchesBoardTab(item, 'all')) counts.all += 1;
    if (matchesBoardTab(item, 'y2027')) counts.y2027 += 1;
    if (matchesBoardTab(item, 'y2026')) counts.y2026 += 1;
    if (matchesBoardTab(item, 'leftovers_2025')) counts.leftovers_2025 += 1;
    if (matchesBoardTab(item, 'archive')) counts.archive += 1;
  }
  return counts;
}
