import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  countItemsByTab,
  filterDiecastItems,
  groupBySection,
  SECTION_ORDER,
  sortDiecastItems,
  type AuAvailability,
  type ChaseTier,
  type DiecastBoardData,
  type DiecastItem,
  type DiecastSectionId
} from './diecastBoard';

const VALID_SECTIONS = new Set<DiecastSectionId>(SECTION_ORDER);
const VALID_AU_STATUS = new Set<AuAvailability>(['out', 'coming', 'archived']);
const VALID_TIERS = new Set<ChaseTier>([
  'STH',
  'TH',
  'Hot Single',
  'Super Chase',
  'Short Pack',
  'Collectors',
  '0/5',
  'Redline TH',
  'Spectraflame Chase',
  'Metal Base',
  'Team Transport',
  '2-Pack',
  'Hauler',
  'Hype'
]);
const TIERS_REQUIRING_WHY = new Set<ChaseTier>([
  'Short Pack',
  'Hype',
  'Metal Base',
  'Spectraflame Chase',
  'Hauler',
  'Hot Single'
]);

const FIXTURE: DiecastItem[] = [
  {
    id: 'hw-2026-c-th',
    section: 'hw_mainline_chases',
    brand: 'Hot Wheels',
    line: 'Mainline',
    year: 2026,
    caseOrMix: 'Case C',
    caseOrder: 3,
    toyCode: 'JJM02',
    seriesName: 'HW EV',
    seriesNumber: '58/250',
    castingName: 'Electro Silhouette',
    tier: 'TH',
    auStatus: 'out',
    image: null,
    imageKind: 'none',
    spotTip: null,
    whyWorth: null,
    sources: ['HWTreasure']
  },
  {
    id: 'hw-2026-q-sth',
    section: 'hw_mainline_chases',
    brand: 'Hot Wheels',
    line: 'Mainline',
    year: 2026,
    caseOrMix: 'Case Q',
    caseOrder: 15,
    toyCode: 'JJM29',
    seriesName: 'Cool Classics',
    seriesNumber: '249/250',
    castingName: "'67 Pontiac Firebird 400",
    tier: 'STH',
    auStatus: 'out',
    image: null,
    imageKind: 'none',
    spotTip: null,
    whyWorth: null,
    sources: ['HWTreasure']
  },
  {
    id: 'hw-2027-a-single',
    section: 'hw_hot_singles',
    brand: 'Hot Wheels',
    line: 'Mainline',
    year: 2027,
    caseOrMix: 'Case A',
    caseOrder: 1,
    toyCode: 'JNX35',
    seriesName: 'Ferrari',
    seriesNumber: '33/250',
    castingName: 'Ferrari 308 GTS',
    tier: 'Hot Single',
    auStatus: 'out',
    image: null,
    imageKind: 'none',
    spotTip: null,
    whyWorth: 'Ferrari mainline single.',
    sources: ['Die Carz']
  },
  {
    id: 'hw-2027-a-sth',
    section: 'hw_mainline_chases',
    brand: 'Hot Wheels',
    line: 'Mainline',
    year: 2027,
    caseOrMix: 'Case A',
    caseOrder: 1,
    toyCode: 'JPD26',
    seriesName: 'Best in Class',
    seriesNumber: '38/250',
    castingName: "'64 Lincoln Continental",
    tier: 'STH',
    auStatus: 'out',
    image: null,
    imageKind: 'none',
    spotTip: null,
    whyWorth: null,
    sources: ['HWheadline']
  },
  {
    id: 'hw-2027-f-sth',
    section: 'hw_mainline_chases',
    brand: 'Hot Wheels',
    line: 'Mainline',
    year: 2027,
    caseOrMix: 'Case F',
    caseOrder: 6,
    toyCode: 'JPD34',
    seriesName: null,
    seriesNumber: null,
    castingName: 'Ferrari 12Cilindri',
    tier: 'STH',
    auStatus: 'coming',
    image: null,
    imageKind: 'none',
    spotTip: null,
    whyWorth: null,
    sources: ['HWheadline']
  },
  {
    id: 'hw-2027-e-sth',
    section: 'hw_mainline_chases',
    brand: 'Hot Wheels',
    line: 'Mainline',
    year: 2027,
    caseOrMix: 'Case E',
    caseOrder: 5,
    toyCode: 'JPD29',
    seriesName: 'Factory Fresh',
    seriesNumber: '118/250',
    castingName: "'88 Mitsubishi Starion",
    tier: 'STH',
    auStatus: 'coming',
    image: null,
    imageKind: 'none',
    spotTip: null,
    whyWorth: 'Case E TH unconfirmed.',
    sources: ['HWheadline']
  },
  {
    id: 'hw-2025-p-sth',
    section: 'hw_mainline_chases',
    brand: 'Hot Wheels',
    line: 'Mainline',
    year: 2025,
    caseOrMix: 'Case P',
    caseOrder: 14,
    toyCode: 'JBC48',
    seriesName: 'HW Wagons',
    seriesNumber: '245/250',
    castingName: 'BMW M3 Wagon',
    tier: 'STH',
    auStatus: 'out',
    image: null,
    imageKind: 'none',
    spotTip: null,
    whyWorth: null,
    sources: ['HWTreasure']
  },
  {
    id: 'mbx-2026-mix7',
    section: 'mbx_chases',
    brand: 'Matchbox',
    line: 'Basics',
    year: 2026,
    caseOrMix: 'Mix 7',
    caseOrder: 7,
    toyCode: 'MB1498',
    seriesName: 'Super Chase',
    seriesNumber: '3/4',
    castingName: '1997 Acura Integra Type R',
    tier: 'Super Chase',
    auStatus: 'out',
    image: null,
    imageKind: 'none',
    spotTip: null,
    whyWorth: null,
    sources: ['Matchbox Wiki']
  },
  {
    id: 'mbx-2026-pg-holden',
    section: 'hw_hot_singles',
    brand: 'Matchbox',
    line: 'Power Grabs',
    year: 2026,
    caseOrMix: 'Mix 10',
    caseOrder: 10,
    toyCode: 'JHR13',
    seriesName: 'Power Grabs',
    seriesNumber: '#84/125',
    castingName: 'Holden VF Commodore SSV',
    tier: 'Short Pack',
    auStatus: 'out',
    image: null,
    imageKind: 'none',
    spotTip: null,
    whyWorth: '1 per 24-box tray.',
    sources: ['eBay']
  }
];

describe('diecastBoard logic', () => {
  it('sorts released items newest-first and coming items earliest-first at the end', () => {
    const sorted = sortDiecastItems(FIXTURE);
    expect(sorted.map((i) => i.id)).toEqual([
      'hw-2027-a-sth',
      'hw-2027-a-single',
      'hw-2026-q-sth',
      'mbx-2026-pg-holden',
      'mbx-2026-mix7',
      'hw-2026-c-th',
      'hw-2025-p-sth',
      'hw-2027-e-sth',
      'hw-2027-f-sth'
    ]);
  });

  it('filters across all tabs including deselected all-years view accurately', () => {
    expect(countItemsByTab(FIXTURE)).toEqual({
      all: 9,
      y2027: 4,
      y2026: 4,
      leftovers_2025: 1,
      archive: 0
    });

    expect(filterDiecastItems(FIXTURE, { tab: 'all' }).map((i) => i.id)).toEqual([
      'hw-2027-a-sth',
      'hw-2027-a-single',
      'hw-2026-q-sth',
      'mbx-2026-pg-holden',
      'mbx-2026-mix7',
      'hw-2026-c-th',
      'hw-2025-p-sth',
      'hw-2027-e-sth',
      'hw-2027-f-sth'
    ]);
    expect(filterDiecastItems(FIXTURE, { tab: 'y2027' }).map((i) => i.id)).toEqual([
      'hw-2027-a-sth',
      'hw-2027-a-single',
      'hw-2027-e-sth',
      'hw-2027-f-sth'
    ]);
    expect(filterDiecastItems(FIXTURE, { tab: 'y2026' }).map((i) => i.id)).toEqual([
      'hw-2026-q-sth',
      'mbx-2026-pg-holden',
      'mbx-2026-mix7',
      'hw-2026-c-th'
    ]);
    expect(filterDiecastItems(FIXTURE, { tab: 'leftovers_2025' }).map((i) => i.id)).toEqual([
      'hw-2025-p-sth'
    ]);
    expect(filterDiecastItems(FIXTURE, { tab: 'archive' })).toEqual([]);
  });

  it('excludes archived items from the all-years view', () => {
    const withArchived: DiecastItem[] = [
      ...FIXTURE,
      {
        ...FIXTURE[0],
        id: 'hw-2025-archived',
        year: 2025,
        auStatus: 'archived'
      }
    ];
    expect(countItemsByTab(withArchived).all).toBe(9);
    expect(countItemsByTab(withArchived).archive).toBe(1);
    expect(filterDiecastItems(withArchived, { tab: 'all' }).some((i) => i.id === 'hw-2025-archived')).toBe(false);
    expect(filterDiecastItems(withArchived, { tab: 'archive' }).map((i) => i.id)).toEqual(['hw-2025-archived']);
  });

  it('supports search query, section filter, mainline tier filter, matchbox format filter and hot singles brand filter', () => {
    expect(filterDiecastItems(FIXTURE, { tab: 'y2026', query: 'mb1498' }).map((i) => i.id)).toEqual([
      'mbx-2026-mix7'
    ]);
    expect(
      filterDiecastItems(FIXTURE, {
        tab: 'y2027',
        section: 'hw_mainline_chases',
        mainlineFilter: 'STH'
      }).map((i) => i.id)
    ).toEqual(['hw-2027-a-sth', 'hw-2027-e-sth', 'hw-2027-f-sth']);
    expect(
      filterDiecastItems(FIXTURE, {
        tab: 'y2026',
        section: 'hw_mainline_chases',
        mainlineFilter: 'STH'
      }).map((i) => i.id)
    ).toEqual(['hw-2026-q-sth']);
    expect(
      filterDiecastItems(FIXTURE, {
        tab: 'y2026',
        section: 'mbx_chases',
        matchboxFilter: 'Basics'
      }).map((i) => i.id)
    ).toEqual(['mbx-2026-mix7']);
    expect(
      filterDiecastItems(FIXTURE, {
        tab: 'y2026',
        section: 'hw_hot_singles',
        hotSinglesBrandFilter: 'Matchbox'
      }).map((i) => i.id)
    ).toEqual(['mbx-2026-pg-holden']);
  });

  it('groups items in strict section priority order', () => {
    const groups = groupBySection(FIXTURE);
    expect(groups.map((g) => g.meta.id)).toEqual([
      'hw_mainline_chases',
      'mbx_chases',
      'hw_hot_singles'
    ]);
  });

  it('orders Gold Label, Silver Series, Monster Trucks TH, then Rigs and sinks haulers to the bottom', () => {
    expect(SECTION_ORDER.indexOf('hw_street_standouts')).toBeLessThan(
      SECTION_ORDER.indexOf('hw_silver_series')
    );
    expect(SECTION_ORDER.indexOf('hw_silver_series')).toBeLessThan(
      SECTION_ORDER.indexOf('hw_monster_trucks_th')
    );
    expect(SECTION_ORDER.indexOf('hw_monster_trucks_th')).toBeLessThan(
      SECTION_ORDER.indexOf('hw_rigs_novelty')
    );

    const mixed: DiecastItem[] = [
      { ...FIXTURE[0], id: 'tt-out', tier: 'Team Transport', auStatus: 'out', year: 2027, caseOrder: 2 },
      { ...FIXTURE[0], id: 'hype-out', tier: 'Hype', auStatus: 'out', year: 2026, caseOrder: 1 },
      { ...FIXTURE[0], id: 'pack-out', tier: '2-Pack', auStatus: 'out', year: 2027, caseOrder: 1 },
      { ...FIXTURE[0], id: 'hauler-coming', tier: 'Hauler', auStatus: 'coming', year: 2027, caseOrder: 1 },
      { ...FIXTURE[0], id: 'hype-coming', tier: 'Hype', auStatus: 'coming', year: 2027, caseOrder: 2 }
    ];
    expect(sortDiecastItems(mixed).map((i) => i.id)).toEqual([
      'hype-out',
      'tt-out',
      'pack-out',
      'hype-coming',
      'hauler-coming'
    ]);
  });
});

describe('diecast-board.json dataset integrity', () => {
  const dataPath = path.resolve(process.cwd(), 'src/data/diecast-board.json');
  const raw = readFileSync(dataPath, 'utf8');
  const data = JSON.parse(raw) as DiecastBoardData;

  it('has valid metadata, unique IDs, required fields and valid enums', () => {
    expect(data.version).toBeGreaterThanOrEqual(2);
    expect(data.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(data.items.length).toBeGreaterThan(70);
    expect(data.cardCornerGuides.length).toBeGreaterThanOrEqual(3);

    const seen = new Set<string>();
    for (const item of data.items) {
      expect(seen.has(item.id), `duplicate id ${item.id}`).toBe(false);
      seen.add(item.id);
      expect(VALID_SECTIONS.has(item.section), `invalid section on ${item.id}`).toBe(true);
      expect(VALID_AU_STATUS.has(item.auStatus), `invalid auStatus on ${item.id}`).toBe(true);
      expect(VALID_TIERS.has(item.tier), `invalid tier on ${item.id}`).toBe(true);
      expect(item.castingName.trim().length).toBeGreaterThan(0);
      expect(item.spotTip === null || item.spotTip.trim().length > 0, `blank spotTip on ${item.id}`).toBe(true);
      if (TIERS_REQUIRING_WHY.has(item.tier)) {
        expect(Boolean(item.whyWorth && item.whyWorth.trim().length > 0), `missing whyWorth on ${item.id}`).toBe(true);
      }
      expect(item.sources.length).toBeGreaterThan(0);
      expect(item.year).toBeGreaterThanOrEqual(2025);
    }
  });

  it('keeps official chase sections pure and places hot singles in hw_hot_singles', () => {
    const mainline = data.items.filter((i) => i.section === 'hw_mainline_chases');
    const mbx = data.items.filter((i) => i.section === 'mbx_chases');
    const monster = data.items.filter((i) => i.section === 'hw_monster_trucks_th');
    const singles = data.items.filter((i) => i.section === 'hw_hot_singles');

    expect(mainline.every((i) => i.tier === 'STH' || i.tier === 'TH')).toBe(true);
    expect(mbx.every((i) => i.tier === 'Super Chase' && (i.line === 'Basics' || i.line === 'Moving Parts'))).toBe(true);
    expect(monster.every((i) => i.tier === 'Redline TH')).toBe(true);
    expect(singles.some((i) => i.id === 'hw-2027-b-civic-ek9')).toBe(true);
    expect(singles.some((i) => i.brand === 'Matchbox')).toBe(true);
  });

  it('resolves every non-null local image path to a non-empty file under public/diecast/', () => {
    for (const item of data.items) {
      if (item.image === null) {
        expect(item.imageKind).toBe('none');
        continue;
      }
      expect(item.image.startsWith('/diecast/'), `image must be local: ${item.image}`).toBe(true);
      const diskPath = path.resolve(process.cwd(), 'public', item.image.replace(/^\/+/, ''));
      expect(existsSync(diskPath), `missing image file for ${item.id}: ${diskPath}`).toBe(true);
      expect(statSync(diskPath).size, `empty image file for ${item.id}`).toBeGreaterThan(1024);
    }
  });

  it('validates every non-null cnPriceRef entry', () => {
    for (const item of data.items) {
      const ref = item.cnPriceRef;
      if (!ref) continue;
      expect(['xianyu', 'taobao', 'pinduoduo']).toContain(ref.platform);
      expect(Number.isInteger(ref.priceCny) && ref.priceCny > 0, `invalid priceCny on ${item.id}`).toBe(true);
      expect(['high', 'medium', 'low']).toContain(ref.confidence);
      expect(ref.checkedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      if (ref.lowCny != null && ref.highCny != null) {
        expect(ref.lowCny <= ref.priceCny && ref.priceCny <= ref.highCny, `bad range on ${item.id}`).toBe(true);
      }
    }
  });
});
