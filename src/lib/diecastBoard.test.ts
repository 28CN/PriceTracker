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
const VALID_AU_STATUS = new Set<AuAvailability>([
  'au_hot',
  'au_recent',
  'au_upcoming',
  'au_older',
  'archived'
]);
const VALID_TIERS = new Set<ChaseTier>([
  'STH',
  'TH',
  'Super Chase',
  '0/5',
  'Redline TH',
  'Metal Base',
  'Team Transport',
  '2-Pack',
  'Hauler',
  'Hype'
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
    auStatus: 'au_older',
    image: null,
    imageKind: 'none',
    spotTip: 'Silver flame emblem.',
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
    auStatus: 'au_hot',
    image: null,
    imageKind: 'none',
    spotTip: 'Spectraflame paint and Real Riders.',
    whyWorth: null,
    sources: ['HWTreasure']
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
    auStatus: 'au_hot',
    image: null,
    imageKind: 'none',
    spotTip: 'Spectraflame purple, whitewall Real Riders.',
    whyWorth: null,
    sources: ['HWTreasure']
  },
  {
    id: 'hw-2027-c-sth',
    section: 'hw_mainline_chases',
    brand: 'Hot Wheels',
    line: 'Mainline',
    year: 2027,
    caseOrMix: 'Case C',
    caseOrder: 3,
    toyCode: 'JPD25',
    seriesName: 'Throwback Cruisers',
    seriesNumber: '59/250',
    castingName: 'Aston Martin DB5 Safari Edition',
    tier: 'STH',
    auStatus: 'au_upcoming',
    image: null,
    imageKind: 'none',
    spotTip: 'Upcoming preview.',
    whyWorth: null,
    sources: ['HWTreasure']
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
    auStatus: 'au_older',
    image: null,
    imageKind: 'none',
    spotTip: 'Spectraflame red wagon.',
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
    auStatus: 'au_hot',
    image: null,
    imageKind: 'none',
    spotTip: 'Yellow with SC badge and rubber tyres.',
    whyWorth: null,
    sources: ['Matchbox Wiki']
  }
];

describe('diecastBoard logic', () => {
  it('sorts AU hot newest cases ahead of upcoming and older waves', () => {
    const sorted = sortDiecastItems(FIXTURE);
    expect(sorted.map((i) => i.id)).toEqual([
      'hw-2027-a-sth',
      'hw-2026-q-sth',
      'mbx-2026-mix7',
      'hw-2027-c-sth',
      'hw-2026-c-th',
      'hw-2025-p-sth'
    ]);
  });

  it('filters across all four tabs accurately', () => {
    expect(countItemsByTab(FIXTURE)).toEqual({
      active: 4,
      all_current: 5,
      leftovers_2025: 1,
      archive: 0
    });

    expect(filterDiecastItems(FIXTURE, { tab: 'active' }).map((i) => i.id)).toEqual([
      'hw-2027-a-sth',
      'hw-2026-q-sth',
      'mbx-2026-mix7',
      'hw-2027-c-sth'
    ]);
    expect(filterDiecastItems(FIXTURE, { tab: 'leftovers_2025' }).map((i) => i.id)).toEqual([
      'hw-2025-p-sth'
    ]);
    expect(filterDiecastItems(FIXTURE, { tab: 'archive' })).toEqual([]);
  });

  it('supports search query, section filter and mainline STH/TH filter', () => {
    expect(filterDiecastItems(FIXTURE, { tab: 'active', query: 'mb1498' }).map((i) => i.id)).toEqual([
      'mbx-2026-mix7'
    ]);
    expect(
      filterDiecastItems(FIXTURE, { tab: 'all_current', section: 'hw_mainline_chases', mainlineFilter: 'TH' }).map(
        (i) => i.id
      )
    ).toEqual(['hw-2026-c-th']);
  });

  it('groups items in strict section priority order', () => {
    const groups = groupBySection(FIXTURE);
    expect(groups.map((g) => g.meta.id)).toEqual(['hw_mainline_chases', 'mbx_chases']);
  });
});

describe('diecast-board.json dataset integrity', () => {
  const dataPath = path.resolve(process.cwd(), 'src/data/diecast-board.json');
  const raw = readFileSync(dataPath, 'utf8');
  const data = JSON.parse(raw) as DiecastBoardData;

  it('has valid metadata, unique IDs, required fields and valid enums', () => {
    expect(data.version).toBeGreaterThanOrEqual(1);
    expect(data.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(data.items.length).toBeGreaterThan(40);
    expect(data.cardCornerGuides.length).toBeGreaterThanOrEqual(3);

    const seen = new Set<string>();
    for (const item of data.items) {
      expect(seen.has(item.id), `duplicate id ${item.id}`).toBe(false);
      seen.add(item.id);
      expect(VALID_SECTIONS.has(item.section), `invalid section on ${item.id}`).toBe(true);
      expect(VALID_AU_STATUS.has(item.auStatus), `invalid auStatus on ${item.id}`).toBe(true);
      expect(VALID_TIERS.has(item.tier), `invalid tier on ${item.id}`).toBe(true);
      expect(item.castingName.trim().length).toBeGreaterThan(0);
      expect(item.spotTip.trim().length).toBeGreaterThan(0);
      expect(item.sources.length).toBeGreaterThan(0);
      expect(item.year).toBeGreaterThanOrEqual(2025);
    }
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
});
