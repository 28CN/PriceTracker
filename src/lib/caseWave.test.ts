import { describe, expect, it } from 'vitest';

import {
  cleanTitleForCaseWave,
  compareCaseGroups,
  extraCaseWaveTags,
  formatCaseWaveSuggestion,
  groupByCase,
  parseCaseWave,
  resolveCaseGroup,
  suggestCaseWaveNote
} from './caseWave';

describe('cleanTitleForCaseWave', () => {
  it('strips trailing shop names and trademark symbols without truncating long titles', () => {
    expect(cleanTitleForCaseWave('Hot Wheels™ 2026 Case A | Big W')).toBe('Hot Wheels 2026 Case A');
    expect(cleanTitleForCaseWave('Matchbox Moving Parts Wave 3 - Target Australia')).toBe(
      'Matchbox Moving Parts Wave 3'
    );
    expect(cleanTitleForCaseWave('Hot Wheels® Car Culture Mix 2 – Kmart Australia*')).toBe(
      'Hot Wheels Car Culture Mix 2'
    );
    expect(cleanTitleForCaseWave('Hot Wheels 2026 Case B | Mix 2 | Toymate')).toBe(
      'Hot Wheels 2026 Case B | Mix 2'
    );
  });
});

describe('parseCaseWave — realistic positive titles', () => {
  it.each([
    [
      'Hot Wheels Case A',
      {
        brand: 'Hot Wheels',
        caseLetter: 'A',
        wave: null,
        waveKind: null,
        year: null,
        series: null,
        packCount: null
      }
    ],
    [
      'Hot Wheels A Case',
      {
        brand: 'Hot Wheels',
        caseLetter: 'A',
        wave: null,
        waveKind: null,
        year: null,
        series: null,
        packCount: null
      }
    ],
    [
      'Hot Wheels 2026 A Case',
      {
        brand: 'Hot Wheels',
        caseLetter: 'A',
        wave: null,
        waveKind: null,
        year: 2026,
        series: null,
        packCount: null
      }
    ],
    [
      'Hot Wheels Mix 2 case B',
      {
        brand: 'Hot Wheels',
        caseLetter: 'B',
        wave: 2,
        waveKind: 'Mix',
        year: null,
        series: null,
        packCount: null
      }
    ],
    [
      'Hot Wheels 2026 Mix 2 Case A',
      {
        brand: 'Hot Wheels',
        caseLetter: 'A',
        wave: 2,
        waveKind: 'Mix',
        year: 2026,
        series: null,
        packCount: null
      }
    ],
    [
      'Hot Wheels Car Culture Mix 2025 Mix 6',
      {
        brand: 'Hot Wheels',
        caseLetter: null,
        wave: 6,
        waveKind: 'Mix',
        year: 2025,
        series: 'Car Culture',
        packCount: null
      }
    ],
    [
      'Matchbox Moving Parts 2026 Wave 3 - Kmart Australia',
      {
        brand: 'Matchbox',
        caseLetter: null,
        wave: 3,
        waveKind: 'Wave',
        year: 2026,
        series: 'Moving Parts',
        packCount: null
      }
    ],
    [
      'HOT WHEELS PREMIUM CAR CULTURE MIX 5 | TOYMATE',
      {
        brand: 'Hot Wheels',
        caseLetter: null,
        wave: 5,
        waveKind: 'Mix',
        year: null,
        series: 'Car Culture',
        packCount: null
      }
    ],
    [
      'hot wheels 2025 case j treasure hunt | Big W',
      {
        brand: 'Hot Wheels',
        caseLetter: 'J',
        wave: null,
        waveKind: null,
        year: 2025,
        series: 'Treasure Hunt',
        packCount: null
      }
    ],
    [
      'Matchbox 2026 C-Case Basic Vehicle - Target Australia',
      {
        brand: 'Matchbox',
        caseLetter: 'C',
        wave: null,
        waveKind: null,
        year: 2026,
        series: 'Basic',
        packCount: null
      }
    ],
    [
      'Hot Wheels 2026 Case Q Case of 72 | Toyworld',
      {
        brand: 'Hot Wheels',
        caseLetter: 'Q',
        wave: null,
        waveKind: null,
        year: 2026,
        series: null,
        packCount: 72
      }
    ],
    [
      'Hot Wheels 5-Pack Assorted | Woolworths',
      {
        brand: 'Hot Wheels',
        caseLetter: null,
        wave: null,
        waveKind: null,
        year: null,
        series: null,
        packCount: 5
      }
    ],
    [
      'Matchbox 20-Car Gift Pack - Big W',
      {
        brand: 'Matchbox',
        caseLetter: null,
        wave: null,
        waveKind: null,
        year: null,
        series: null,
        packCount: 20
      }
    ],
    [
      'Hot Wheels Super Treasure Hunt 2025 Case D 1969 Dodge Charger',
      {
        brand: 'Hot Wheels',
        caseLetter: 'D',
        wave: null,
        waveKind: null,
        year: 2025,
        series: 'Super Treasure Hunt',
        packCount: null
      }
    ],
    [
      'Hot Wheels Premium Boulevard Mix 4 (2025)',
      {
        brand: 'Hot Wheels',
        caseLetter: null,
        wave: 4,
        waveKind: 'Mix',
        year: 2025,
        series: 'Boulevard',
        packCount: null
      }
    ],
    [
      'Matchbox Collectors 2026 Wave 2 - Mr Toys Toyworld',
      {
        brand: 'Matchbox',
        caseLetter: null,
        wave: 2,
        waveKind: 'Wave',
        year: 2026,
        series: 'Collectors',
        packCount: null
      }
    ],
    [
      'Hot Wheels Team Transport 2025 Mix 3 | Popcultcha',
      {
        brand: 'Hot Wheels',
        caseLetter: null,
        wave: 3,
        waveKind: 'Mix',
        year: 2025,
        series: 'Team Transport',
        packCount: null
      }
    ],
    [
      'Hot Wheels Premium Fast & Furious 2026 Mix 1',
      {
        brand: 'Hot Wheels',
        caseLetter: null,
        wave: 1,
        waveKind: 'Mix',
        year: 2026,
        series: 'Premium',
        packCount: null
      }
    ],
    [
      'Hot-Wheels 2026 Case: M - Mix #3',
      {
        brand: 'Hot Wheels',
        caseLetter: 'M',
        wave: 3,
        waveKind: 'Mix',
        year: 2026,
        series: null,
        packCount: null
      }
    ],
    [
      'Hot Wheels Mainline 2026 H Case - Hobbyco',
      {
        brand: 'Hot Wheels',
        caseLetter: 'H',
        wave: null,
        waveKind: null,
        year: 2026,
        series: 'Mainline',
        packCount: null
      }
    ],
    [
      '2026 Case K Wave 4',
      {
        brand: null,
        caseLetter: 'K',
        wave: 4,
        waveKind: 'Wave',
        year: 2026,
        series: null,
        packCount: null
      }
    ],
    [
      'Matchbox Case of 24 Basic Cars 2025 Case F',
      {
        brand: 'Matchbox',
        caseLetter: 'F',
        wave: null,
        waveKind: null,
        year: 2025,
        series: 'Basic',
        packCount: 24
      }
    ]
  ])('parses %s', (title, expected) => {
    expect(parseCaseWave(title)).toEqual(expected);
  });
});

describe('parseCaseWave — conservative negative and edge-case titles', () => {
  it.each([
    [
      'Spigen iPhone 16 Pro Case - Amazon.com.au',
      {
        brand: null,
        caseLetter: null,
        wave: null,
        waveKind: null,
        year: null,
        series: null,
        packCount: null
      }
    ],
    [
      'Smiggle Hardtop Pencil Case - Big W',
      {
        brand: null,
        caseLetter: null,
        wave: null,
        waveKind: null,
        year: null,
        series: null,
        packCount: null
      }
    ],
    [
      'Hot Wheels Collector Display Case',
      {
        brand: 'Hot Wheels',
        caseLetter: null,
        wave: null,
        waveKind: null,
        year: null,
        series: null,
        packCount: null
      }
    ],
    [
      'Hot Wheels Car in a Case',
      {
        brand: 'Hot Wheels',
        caseLetter: null,
        wave: null,
        waveKind: null,
        year: null,
        series: null,
        packCount: null
      }
    ],
    [
      'Hot Wheels Basic Car - Big W',
      {
        brand: 'Hot Wheels',
        caseLetter: null,
        wave: null,
        waveKind: null,
        year: null,
        series: 'Basic',
        packCount: null
      }
    ],
    [
      'Hot Wheels 1969 Camaro SS',
      {
        brand: 'Hot Wheels',
        caseLetter: null,
        wave: null,
        waveKind: null,
        year: null,
        series: null,
        packCount: null
      }
    ],
    [
      'Matchbox 2020 Ford Bronco',
      {
        brand: 'Matchbox',
        caseLetter: null,
        wave: null,
        waveKind: null,
        year: null,
        series: null,
        packCount: null
      }
    ],
    [
      'Hot Wheels 1:64 Scale Assorted',
      {
        brand: 'Hot Wheels',
        caseLetter: null,
        wave: null,
        waveKind: null,
        year: null,
        series: null,
        packCount: null
      }
    ],
    [
      'Hot Wheels A-Team Van',
      {
        brand: 'Hot Wheels',
        caseLetter: null,
        wave: null,
        waveKind: null,
        year: null,
        series: null,
        packCount: null
      }
    ],
    [
      'Betty Crocker Chocolate Cake Mix 540g - Coles',
      {
        brand: null,
        caseLetter: null,
        wave: null,
        waveKind: null,
        year: null,
        series: null,
        packCount: null
      }
    ],
    [
      'Woolworths Trail Mix 2 Pack',
      {
        brand: null,
        caseLetter: null,
        wave: null,
        waveKind: null,
        year: null,
        series: null,
        packCount: 2
      }
    ],
    [
      'Hot Wheels Assorted Mix 2-Pack',
      {
        brand: 'Hot Wheels',
        caseLetter: null,
        wave: null,
        waveKind: null,
        year: null,
        series: null,
        packCount: 2
      }
    ],
    [
      'Storage Case for Hot Wheels and Matchbox 48 Cars',
      {
        brand: null,
        caseLetter: null,
        wave: null,
        waveKind: null,
        year: null,
        series: null,
        packCount: 48
      }
    ],
    [
      'Hot Wheels 2026 Case A/B Assortment',
      {
        brand: 'Hot Wheels',
        caseLetter: null,
        wave: null,
        waveKind: null,
        year: 2026,
        series: null,
        packCount: null
      }
    ],
    [
      'Hot Wheels A/B Case Assortment',
      {
        brand: 'Hot Wheels',
        caseLetter: null,
        wave: null,
        waveKind: null,
        year: null,
        series: null,
        packCount: null
      }
    ],
    [
      'Premium Roasted Coffee Beans 1kg - Woolworths',
      {
        brand: null,
        caseLetter: null,
        wave: null,
        waveKind: null,
        year: null,
        series: null,
        packCount: null
      }
    ],
    [
      'Anko Basic Cotton T-Shirt - Kmart',
      {
        brand: null,
        caseLetter: null,
        wave: null,
        waveKind: null,
        year: null,
        series: null,
        packCount: null
      }
    ],
    [
      'Hot Wheels Case of 72',
      {
        brand: 'Hot Wheels',
        caseLetter: null,
        wave: null,
        waveKind: null,
        year: null,
        series: null,
        packCount: 72
      }
    ],
    [
      'A Case of 72 Assorted Cars',
      {
        brand: null,
        caseLetter: null,
        wave: null,
        waveKind: null,
        year: null,
        series: null,
        packCount: 72
      }
    ],
    [
      'USB C Case Cover for AirPods',
      {
        brand: null,
        caseLetter: null,
        wave: null,
        waveKind: null,
        year: null,
        series: null,
        packCount: null
      }
    ],
    [
      '   ',
      {
        brand: null,
        caseLetter: null,
        wave: null,
        waveKind: null,
        year: null,
        series: null,
        packCount: null
      }
    ]
  ])('stays conservative on %s', (title, expected) => {
    expect(parseCaseWave(title)).toEqual(expected);
  });
});

describe('formatCaseWaveSuggestion & suggestCaseWaveNote', () => {
  it('formats concise suggestion chips for detected case, wave and special series', () => {
    expect(suggestCaseWaveNote('Hot Wheels Case A Mix 2')).toBe('Case A · Mix 2');
    expect(suggestCaseWaveNote('Hot Wheels 2026 A Case Mix 2')).toBe('2026 Case A · Mix 2');
    expect(suggestCaseWaveNote('Hot Wheels 2026 Case J')).toBe('2026 Case J');
    expect(suggestCaseWaveNote('Hot Wheels Car Culture Mix 2025 Mix 6')).toBe('2025 Mix 6');
    expect(suggestCaseWaveNote('Matchbox Moving Parts Wave 3')).toBe('Wave 3');
    expect(suggestCaseWaveNote('Matchbox 2026 Moving Parts')).toBe('2026 Moving Parts');
    expect(suggestCaseWaveNote('Hot Wheels Treasure Hunt')).toBe('Treasure Hunt');
  });

  it('returns null when no case, wave or special series was detected', () => {
    expect(suggestCaseWaveNote('Hot Wheels Basic Car')).toBeNull();
    expect(suggestCaseWaveNote('Hot Wheels 5-Pack')).toBeNull();
    expect(suggestCaseWaveNote('Hot Wheels 2026 Basic Car')).toBeNull();
    expect(suggestCaseWaveNote('Spigen iPhone 16 Pro Case')).toBeNull();
    expect(formatCaseWaveSuggestion(parseCaseWave(''))).toBeNull();
  });
});

describe('resolveCaseGroup, extraCaseWaveTags & compareCaseGroups', () => {
  it('groups by detected case from name and prefers explicit note when present', () => {
    expect(resolveCaseGroup('Hot Wheels 2026 A Case Mix 2', null)?.label).toBe('2026 Case A');
    expect(resolveCaseGroup('Hot Wheels Basic Car', '2026 Case J')?.label).toBe('2026 Case J');
    expect(resolveCaseGroup('Hot Wheels 2026 Case A', '2026 Case B')?.label).toBe('2026 Case B');
    expect(resolveCaseGroup('Matchbox Moving Parts 2026 Wave 3', null)?.label).toBe('2026 Wave 3');
    expect(resolveCaseGroup('Hot Wheels 5-Pack', null)).toBeNull();
  });

  it('computes non-redundant row tags for wave and special series', () => {
    const info = parseCaseWave('Hot Wheels 2026 Case A Mix 2 Treasure Hunt');
    const group = resolveCaseGroup('Hot Wheels 2026 Case A Mix 2 Treasure Hunt', null);
    expect(extraCaseWaveTags(info, group)).toEqual(['Mix 2', 'Treasure Hunt']);
    expect(extraCaseWaveTags(info, group, '2026 Case A · Mix 2')).toEqual(['Treasure Hunt']);

    const waveOnly = parseCaseWave('Matchbox Moving Parts 2026 Wave 3');
    const waveGroup = resolveCaseGroup('Matchbox Moving Parts 2026 Wave 3', null);
    expect(extraCaseWaveTags(waveOnly, waveGroup)).toEqual(['Moving Parts']);
  });

  it('orders newest cases first, then case letter A..Z, then waves, then unassigned', () => {
    const groups = [
      null,
      resolveCaseGroup('Hot Wheels 2025 Case A', null),
      resolveCaseGroup('Hot Wheels 2026 Case B', null),
      resolveCaseGroup('Hot Wheels 2026 Case A', null),
      resolveCaseGroup('Hot Wheels Case C', null),
      resolveCaseGroup('Matchbox 2026 Wave 2', null)
    ];

    const sorted = [...groups].sort(compareCaseGroups).map((g) => g?.label ?? 'No case');
    expect(sorted).toEqual([
      '2026 Case A',
      '2026 Case B',
      '2025 Case A',
      'Case C',
      '2026 Wave 2',
      'No case'
    ]);
  });

  it('groups items by case only when at least one item has a case or wave', () => {
    const plain = [
      { name: 'Hot Wheels Basic Car', note: null },
      { name: 'Hot Wheels 5-Pack', note: null }
    ];
    expect(groupByCase(plain, (item) => resolveCaseGroup(item.name, item.note))).toBeNull();

    const mixed = [
      { name: 'Hot Wheels 5-Pack', note: null },
      { name: 'Hot Wheels 2026 Case B Nissan', note: null },
      { name: 'Hot Wheels 2026 Case A Civic', note: null },
      { name: 'Hot Wheels Basic Car', note: '2026 Case A' }
    ];
    const grouped = groupByCase(mixed, (item) => resolveCaseGroup(item.name, item.note));
    expect(grouped?.map((g) => ({ label: g.label, isDetected: g.isDetected, count: g.items.length }))).toEqual([
      { label: '2026 Case A', isDetected: true, count: 2 },
      { label: '2026 Case B', isDetected: true, count: 1 },
      { label: 'No case', isDetected: false, count: 1 }
    ]);
  });
});
