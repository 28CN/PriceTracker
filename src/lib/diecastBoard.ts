export type DiecastSectionId =
  | 'hw_mainline_chases'
  | 'mbx_chases'
  | 'hw_car_culture_chases'
  | 'hw_monster_trucks_th'
  | 'hw_premium_standouts'
  | 'other_brand_hype';

export type AuAvailability = 'au_hot' | 'au_recent' | 'au_upcoming' | 'au_older' | 'archived';

export type ChaseTier =
  | 'STH'
  | 'TH'
  | 'Super Chase'
  | '0/5'
  | 'Redline TH'
  | 'Metal Base'
  | 'Team Transport'
  | '2-Pack'
  | 'Hauler'
  | 'Hype';

export type BoardTab = 'active' | 'all_current' | 'leftovers_2025' | 'archive';

export type MainlineSubFilter = 'all' | 'STH' | 'TH';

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
  /** Numeric order within a year (e.g. Case A=1..Q=15, Mix 1=1..8) for deterministic sorting. */
  caseOrder: number;
  toyCode: string | null;
  seriesName: string | null;
  seriesNumber: string | null;
  castingName: string;
  tier: ChaseTier;
  auStatus: AuAvailability;
  image: string | null;
  imageKind: 'carded' | 'loose' | 'none';
  spotTip: string;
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
  'hw_premium_standouts',
  'other_brand_hype'
] as const;

export const SECTION_META: Record<DiecastSectionId, SectionMeta> = {
  hw_mainline_chases: {
    id: 'hw_mainline_chases',
    title: 'Hot Wheels Mainline',
    shortLabel: 'Mainline',
    tip: 'Super Treasure Hunts (STH) have Spectraflame paint, Real Rider rubber tyres and a gold flame on the card behind the car. Regular THs carry a silver flame symbol.'
  },
  mbx_chases: {
    id: 'mbx_chases',
    title: 'Matchbox Super Chase',
    shortLabel: 'Matchbox',
    tip: 'Look for the SC badge on the blister card and car, two-piece rubber tyres and upgraded tampo prints across both Basics and Moving Parts mixes.'
  },
  hw_car_culture_chases: {
    id: 'hw_car_culture_chases',
    title: 'Car Culture 0/5 Chase',
    shortLabel: '0/5 Chase',
    tip: 'Numbered 0/5 in the corner of the card art. 2026 marks Car Culture 10th Anniversary with gold chases; 2027 returns to matte-black chases.'
  },
  hw_monster_trucks_th: {
    id: 'hw_monster_trucks_th',
    title: 'Monster Trucks TH',
    shortLabel: 'Monster Trucks',
    tip: 'Treasure Hunt Monster Trucks carry a redline rim ring on the giant tyres and a flame-inside-knobby-tyre emblem on the truck.'
  },
  hw_premium_standouts: {
    id: 'hw_premium_standouts',
    title: 'Premium, Silver & Rigs',
    shortLabel: 'Premium & Rigs',
    tip: 'Short-packed castings, metal-base Silver Series chases, Team Transport, 2-Packs, Super Rigs and Track Fleet pieces with strong collector demand.'
  },
  other_brand_hype: {
    id: 'other_brand_hype',
    title: 'Other Brands (Hype Only)',
    shortLabel: 'Other',
    tip: 'Selective high-demand releases from Tomica and other pegs. Low-margin regulars are intentionally omitted.'
  }
};

export const AU_STATUS_WEIGHT: Record<AuAvailability, number> = {
  au_hot: 100,
  au_recent: 80,
  au_upcoming: 60,
  au_older: 40,
  archived: 0
};

export const AU_STATUS_LABEL: Record<AuAvailability, string> = {
  au_hot: 'AU pegs',
  au_recent: 'Recent AU',
  au_upcoming: 'Upcoming',
  au_older: 'Older wave',
  archived: 'Archived'
};

const TIER_SORT_RANK: Record<ChaseTier, number> = {
  STH: 10,
  '0/5': 9,
  'Super Chase': 8,
  'Redline TH': 7,
  'Metal Base': 6,
  '2-Pack': 5,
  'Team Transport': 4,
  Hauler: 3,
  Hype: 2,
  TH: 1
};

export function sortDiecastItems(items: readonly DiecastItem[]): DiecastItem[] {
  return [...items].sort((a, b) => {
    const statusDiff = AU_STATUS_WEIGHT[b.auStatus] - AU_STATUS_WEIGHT[a.auStatus];
    if (statusDiff !== 0) return statusDiff;
    if (b.year !== a.year) return b.year - a.year;
    if (b.caseOrder !== a.caseOrder) return b.caseOrder - a.caseOrder;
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
    item.spotTip,
    item.whyWorth ?? '',
    String(item.year)
  ];
  return fields.some((field) => field.toLowerCase().includes(normalizedQuery));
}

export function matchesBoardTab(item: DiecastItem, tab: BoardTab): boolean {
  switch (tab) {
    case 'active':
      return item.year >= 2026 && item.auStatus !== 'archived' && item.auStatus !== 'au_older';
    case 'all_current':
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
  }
): DiecastItem[] {
  const normalizedQuery = (options.query ?? '').trim().toLowerCase();
  const mainlineFilter = options.mainlineFilter ?? 'all';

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
    active: 0,
    all_current: 0,
    leftovers_2025: 0,
    archive: 0
  };
  for (const item of items) {
    if (matchesBoardTab(item, 'active')) counts.active += 1;
    if (matchesBoardTab(item, 'all_current')) counts.all_current += 1;
    if (matchesBoardTab(item, 'leftovers_2025')) counts.leftovers_2025 += 1;
    if (matchesBoardTab(item, 'archive')) counts.archive += 1;
  }
  return counts;
}
