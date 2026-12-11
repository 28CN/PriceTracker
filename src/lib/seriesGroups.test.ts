import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import type { FollowPref, SeriesFindView } from './follows';
import {
  classifySeriesTitle,
  defaultOpenGroupKey,
  deriveSeriesLine,
  formatGroupCounts,
  formatYearCaseWaveLabel,
  groupFindsBySeriesLine,
  HOME_DIGEST_MAX_GROUPS,
  runSequentialTrack,
  selectHomeDigestGroups,
  selectTrackAllBatch,
  TRACK_ALL_CAP,
  trackAllButtonLabel,
  type TrackedProductRef
} from './seriesGroups';

function makeFind(overrides: Partial<SeriesFindView> = {}): SeriesFindView {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    followKey: 'hot wheels premium',
    retailer: 'Target',
    url: 'https://www.target.com.au/p/hw-item/100',
    name: 'Hot Wheels Premium Car Culture 2026 Mix 1',
    imageUrl: null,
    price: 8,
    firstSeenAt: '2026-12-10T10:00:00.000Z',
    lastSeenAt: '2026-12-11T10:00:00.000Z',
    tracked: false,
    ...overrides
  };
}

function readRepoFile(relativePath: string): string {
  return readFileSync(path.resolve(process.cwd(), relativePath), 'utf8');
}

describe('classifySeriesTitle', () => {
  it.each([
    [
      'Hot Wheels Premium Car Culture Circuit Legends 2025 Mix 3 Nissan Skyline | Toymate',
      'hot wheels premium',
      { line: 'Car Culture', caseWaveLabel: '2025 Mix 3' }
    ],
    [
      'Hot Wheels Car Culture Team Transport 2026 Mix 1 Aero Lift - Target Australia',
      'hot wheels premium',
      { line: 'Team Transport', caseWaveLabel: '2026 Mix 1' }
    ],
    [
      'Hot Wheels Premium Fast & Furious 2026 Mix 2 Porsche 911 GT3',
      'hot wheels premium',
      { line: 'Fast & Furious', caseWaveLabel: '2026 Mix 2' }
    ],
    [
      'Hot Wheels Fast and Furious 5-Pack - Kmart Australia',
      'hot wheels',
      { line: 'Fast & Furious', caseWaveLabel: null }
    ],
    [
      'Fast & Furious 2026 Assortment',
      'fast & furious',
      { line: 'Fast & Furious', caseWaveLabel: '2026' }
    ],
    [
      'Fast & Furious 2026 Nissan Skyline GT-R',
      'fast & furious',
      { line: 'Fast & Furious', caseWaveLabel: null }
    ],
    [
      'Hot Wheels Boulevard 2025 Mix 4 Mercedes-Benz E36 AMG',
      'hot wheels premium',
      { line: 'Boulevard', caseWaveLabel: '2025 Mix 4' }
    ],
    [
      'Hot Wheels Silver Series 2026 Wave 2 Vintage Racing',
      'hot wheels',
      { line: 'Silver Series', caseWaveLabel: '2026 Wave 2' }
    ],
    [
      'Silver Series 2026 Vintage Racing',
      'silver series',
      { line: 'Silver Series', caseWaveLabel: '2026' }
    ],
    [
      'Silver Series 2026 BMW M3',
      'silver series',
      { line: 'Silver Series', caseWaveLabel: null }
    ],
    [
      'Hot Wheels Pop Culture 2026 Mix 1 MTV Van | Zing Pop Culture',
      'hot wheels premium',
      { line: 'Pop Culture', caseWaveLabel: '2026 Mix 1' }
    ],
    [
      'Hot Wheels 5-Pack Nightburnerz | Zing Pop Culture',
      'hot wheels',
      { line: 'Other', caseWaveLabel: null }
    ],
    [
      'Matchbox Moving Parts 2026 Wave 3 - Target Australia',
      'matchbox moving parts',
      { line: 'Moving Parts', caseWaveLabel: '2026 Wave 3' }
    ],
    [
      'Matchbox Collectors 2025 Mix 4 Porsche 911 Rallye',
      'matchbox collectors',
      { line: 'Collectors', caseWaveLabel: '2025 Mix 4' }
    ],
    [
      'Matchbox Collector Display Case 24 Car',
      'matchbox',
      { line: 'Other', caseWaveLabel: null }
    ],
    [
      'Hot Wheels 2026 Case J Mainline Assorted',
      'hot wheels',
      { line: 'Mainline', caseWaveLabel: '2026 Case J' }
    ],
    [
      'Hot Wheels 2026 A Case 1:64 Assorted',
      'hot wheels',
      { line: 'Mainline', caseWaveLabel: '2026 Case A' }
    ],
    [
      'Hot Wheels Mix 2 Case B 2026',
      'hot wheels',
      { line: 'Mainline', caseWaveLabel: '2026 Case B · Mix 2' }
    ],
    [
      'Hot Wheels Basic Car Assorted - Kmart Australia',
      'hot wheels',
      { line: 'Mainline', caseWaveLabel: null }
    ],
    [
      'Hot Wheels 2025 Case Q Super Treasure Hunt',
      'hot wheels',
      { line: 'Mainline', caseWaveLabel: '2025 Case Q' }
    ],
    [
      'Hot Wheels Premium 2-Pack Toyota Supra & Nissan Z',
      'hot wheels premium',
      { line: 'Premium', caseWaveLabel: null }
    ],
    [
      'Hot Wheels 1969 Dodge Charger 1:64',
      'car culture',
      { line: 'Car Culture', caseWaveLabel: null }
    ],
    [
      'Matchbox 2020 Ford Bronco',
      'matchbox moving parts',
      { line: 'Moving Parts', caseWaveLabel: null }
    ],
    [
      'Hot Wheels Monster Trucks 1:64 Mega Wrex',
      'hot wheels',
      { line: 'Other', caseWaveLabel: null }
    ],
    [
      'Makita 18V LXT Brushless Drill Skin - Bunnings',
      'makita 18v',
      { line: 'Other', caseWaveLabel: null }
    ],
    [
      'LEGO Minifigures Series 27',
      'lego minifigures',
      { line: 'Other', caseWaveLabel: null }
    ]
  ])('classifies %s (%s)', (title, followKey, expected) => {
    expect(classifySeriesTitle(title, followKey)).toEqual(expected);
  });

  it('derives line directly via deriveSeriesLine', () => {
    expect(deriveSeriesLine('Hot Wheels Boulevard 2026 Mix 1')).toBe('Boulevard');
    expect(deriveSeriesLine('Unknown Widget')).toBe('Other');
  });

  it('formats year/case/wave combinations cleanly', () => {
    expect(
      formatYearCaseWaveLabel({ year: 2026, caseLetter: 'A', wave: 2, waveKind: 'Mix' })
    ).toBe('2026 Case A · Mix 2');
    expect(
      formatYearCaseWaveLabel({ year: null, caseLetter: 'C', wave: null, waveKind: null })
    ).toBe('Case C');
    expect(
      formatYearCaseWaveLabel({ year: 2026, caseLetter: null, wave: 3, waveKind: 'Wave' })
    ).toBe('2026 Wave 3');
    expect(
      formatYearCaseWaveLabel({ year: null, caseLetter: null, wave: 5, waveKind: 'Mix' })
    ).toBe('Mix 5');
    expect(
      formatYearCaseWaveLabel({ year: 2026, caseLetter: null, wave: null, waveKind: null })
    ).toBe('2026');
    expect(
      formatYearCaseWaveLabel({ year: null, caseLetter: null, wave: null, waveKind: null })
    ).toBeNull();
  });
});

describe('groupFindsBySeriesLine', () => {
  const follows: FollowPref[] = [
    { key: 'hot wheels premium', label: 'Hot Wheels Premium', autoAdd: false },
    { key: 'car culture', label: 'Car Culture', autoAdd: false },
    { key: 'matchbox moving parts', label: 'Matchbox Moving Parts', autoAdd: false },
    { key: 'makita 18v', label: 'Makita 18V', autoAdd: false }
  ];

  it('groups by derived line, sorts newest first inside each group, and puts Other after named lines', () => {
    const finds: SeriesFindView[] = [
      makeFind({
        id: 'cc-old',
        followKey: 'hot wheels premium',
        url: 'https://www.target.com.au/p/cc-1',
        name: 'Hot Wheels Premium Car Culture 2025 Mix 5 Porsche 911',
        firstSeenAt: '2026-12-05T10:00:00.000Z'
      }),
      makeFind({
        id: 'cc-new',
        followKey: 'hot wheels premium',
        url: 'https://www.target.com.au/p/cc-2',
        name: 'Hot Wheels Premium Car Culture 2026 Mix 1 Nissan Skyline',
        firstSeenAt: '2026-12-10T10:00:00.000Z'
      }),
      makeFind({
        id: 'mp-1',
        followKey: 'matchbox moving parts',
        url: 'https://www.target.com.au/p/mp-1',
        name: 'Matchbox Moving Parts 2026 Wave 2 Honda Civic',
        firstSeenAt: '2026-12-08T10:00:00.000Z'
      }),
      makeFind({
        id: 'other-1',
        followKey: 'makita 18v',
        url: 'https://www.bunnings.com.au/p/makita-1',
        name: 'Makita 18V Brushless Drill',
        firstSeenAt: '2026-12-11T10:00:00.000Z'
      }),
      makeFind({
        id: 'blvd-tracked',
        followKey: 'hot wheels premium',
        url: 'https://www.target.com.au/p/blvd-1',
        name: 'Hot Wheels Boulevard 2026 Mix 1 Ferrari',
        firstSeenAt: '2026-12-11T12:00:00.000Z',
        tracked: true
      })
    ];

    const groups = groupFindsBySeriesLine(follows, finds);
    expect(groups.map((g) => g.line)).toEqual(['Car Culture', 'Moving Parts', 'Other', 'Boulevard']);
    expect(groups[0].finds.map((e) => e.find.id)).toEqual(['cc-new', 'cc-old']);
    expect(groups[0].newCount).toBe(2);
    expect(groups[0].trackedCount).toBe(0);
    expect(groups[3].newCount).toBe(0);
    expect(groups[3].trackedCount).toBe(1);
    expect(defaultOpenGroupKey(groups)).toBe('car-culture');
  });

  it('computes tracked counts via find.tracked, normalised URL, and exact title', () => {
    const trackedProducts: TrackedProductRef[] = [
      {
        name: 'Different Name In My List',
        urls: ['https://www.Target.com.au/p/cc-url-match/?utm_source=promo']
      },
      {
        name: '  Hot Wheels Premium Car Culture  2026 Mix 1 Mazda RX-7 ',
        urls: ['https://www.kmart.com.au/product/other-url']
      }
    ];

    const finds: SeriesFindView[] = [
      makeFind({
        id: '1',
        url: 'https://www.target.com.au/p/cc-url-match',
        name: 'Hot Wheels Premium Car Culture 2026 Mix 1 Porsche',
        tracked: false
      }),
      makeFind({
        id: '2',
        url: 'https://www.toyworld.com.au/p/rx7',
        name: 'Hot Wheels Premium Car Culture 2026 Mix 1 Mazda RX-7',
        tracked: false
      }),
      makeFind({
        id: '3',
        url: 'https://www.target.com.au/p/cc-server-tracked',
        name: 'Hot Wheels Premium Car Culture 2026 Mix 1 Toyota Supra',
        tracked: true
      }),
      makeFind({
        id: '4',
        url: 'https://www.target.com.au/p/cc-untracked',
        name: 'Hot Wheels Premium Car Culture 2026 Mix 1 Honda NSX',
        tracked: false
      })
    ];

    const groups = groupFindsBySeriesLine(follows, finds, trackedProducts);
    expect(groups).toHaveLength(1);
    expect(groups[0].newCount).toBe(1);
    expect(groups[0].trackedCount).toBe(3);
    expect(formatGroupCounts(groups[0])).toBe('1 new · 3 tracked');
    expect(formatGroupCounts({ newCount: 5, trackedCount: 0 })).toBe('5 new');
    expect(formatGroupCounts({ newCount: 0, trackedCount: 2 })).toBe('2 tracked');
    expect(formatGroupCounts({ newCount: 5, trackedCount: 2 }, false)).toBe('5 new');
  });

  it('deduplicates the same URL across multiple follows keeping the cheapest price', () => {
    const finds: SeriesFindView[] = [
      makeFind({
        id: 'dup-high',
        followKey: 'hot wheels premium',
        url: 'https://www.Target.com.au/p/skyline/?utm_source=promo',
        name: 'Hot Wheels Premium Car Culture Nissan Skyline',
        price: 10
      }),
      makeFind({
        id: 'dup-low',
        followKey: 'car culture',
        url: 'https://www.target.com.au/p/skyline',
        name: 'Hot Wheels Premium Car Culture Nissan Skyline',
        price: 8
      })
    ];

    const groups = groupFindsBySeriesLine(follows, finds);
    expect(groups).toHaveLength(1);
    expect(groups[0].finds).toHaveLength(1);
    expect(groups[0].finds[0].find.price).toBe(8);
  });

  it('returns null for defaultOpenGroupKey when all finds are already tracked', () => {
    const groups = groupFindsBySeriesLine(follows, [
      makeFind({ id: 'tracked-only', tracked: true })
    ]);
    expect(defaultOpenGroupKey(groups)).toBeNull();
  });
});

describe('selectHomeDigestGroups', () => {
  const follows: FollowPref[] = [
    { key: 'hot wheels', label: 'Hot Wheels', autoAdd: false },
    { key: 'matchbox', label: 'Matchbox', autoAdd: false }
  ];

  it('returns at most 3 groups and top 3 newest untracked finds from the last 14 days', () => {
    const nowMs = Date.parse('2026-12-11T12:00:00.000Z');
    const finds: SeriesFindView[] = [
      makeFind({
        id: 'cc-1',
        followKey: 'hot wheels',
        url: 'https://www.target.com.au/p/1',
        name: 'Hot Wheels Car Culture 2026 Mix 1 A',
        firstSeenAt: '2026-12-11T09:00:00.000Z'
      }),
      makeFind({
        id: 'cc-2',
        followKey: 'hot wheels',
        url: 'https://www.target.com.au/p/2',
        name: 'Hot Wheels Car Culture 2026 Mix 1 B',
        firstSeenAt: '2026-12-09T09:00:00.000Z'
      }),
      makeFind({
        id: 'ff-1',
        followKey: 'hot wheels',
        url: 'https://www.target.com.au/p/3',
        name: 'Hot Wheels Fast & Furious 2026 Mix 2 Supra',
        firstSeenAt: '2026-12-10T12:00:00.000Z'
      }),
      makeFind({
        id: 'blvd-1',
        followKey: 'hot wheels',
        url: 'https://www.target.com.au/p/4',
        name: 'Hot Wheels Boulevard 2026 Mix 1 Porsche',
        firstSeenAt: '2026-12-10T08:00:00.000Z'
      }),
      makeFind({
        id: 'mp-1',
        followKey: 'matchbox',
        url: 'https://www.target.com.au/p/5',
        name: 'Matchbox Moving Parts 2026 Wave 1 Civic',
        firstSeenAt: '2026-12-08T08:00:00.000Z'
      }),
      makeFind({
        id: 'old-1',
        followKey: 'hot wheels',
        url: 'https://www.target.com.au/p/6',
        name: 'Hot Wheels Silver Series 2025 Wave 1',
        firstSeenAt: '2026-11-10T08:00:00.000Z'
      }),
      makeFind({
        id: 'tracked-by-title',
        followKey: 'hot wheels',
        url: 'https://www.target.com.au/p/7',
        name: 'Hot Wheels Boulevard Already Owned',
        firstSeenAt: '2026-12-11T11:00:00.000Z'
      })
    ];

    const digest = selectHomeDigestGroups(follows, finds, {
      nowMs,
      trackedProducts: [{ name: 'Hot Wheels Boulevard Already Owned', urls: [] }]
    });

    expect(digest.total).toBe(5);
    expect(digest.groups).toHaveLength(HOME_DIGEST_MAX_GROUPS);
    expect(digest.groups.map((g) => `${g.line}:${g.newCount}`)).toEqual([
      'Car Culture:2',
      'Fast & Furious:1',
      'Boulevard:1'
    ]);
    expect(digest.items.map((entry) => entry.find.id)).toEqual(['cc-1', 'ff-1', 'blvd-1']);
    expect(digest.items[0].caseWaveLabel).toBe('2026 Mix 1');
  });
});

describe('Track all batch and sequential execution', () => {
  it('caps Track all batches at 10 untracked items and formats button labels', () => {
    const follows: FollowPref[] = [{ key: 'car culture', label: 'Car Culture', autoAdd: false }];
    const finds: SeriesFindView[] = Array.from({ length: 14 }, (_, idx) =>
      makeFind({
        id: `id-${idx + 1}`,
        followKey: 'car culture',
        url: `https://www.target.com.au/p/car-${idx + 1}`,
        name: `Hot Wheels Car Culture Car ${idx + 1}`,
        tracked: idx < 2,
        firstSeenAt: new Date(Date.parse('2026-12-01T00:00:00.000Z') + idx * 3_600_000).toISOString()
      })
    );

    const groups = groupFindsBySeriesLine(follows, finds);
    expect(groups[0].newCount).toBe(12);
    expect(groups[0].trackedCount).toBe(2);

    const batch = selectTrackAllBatch(groups[0].finds);
    expect(batch).toHaveLength(TRACK_ALL_CAP);
    expect(batch.every((entry) => !entry.isTracked)).toBe(true);

    expect(trackAllButtonLabel(5, false)).toBe('Track all (5)');
    expect(trackAllButtonLabel(5, true)).toBe('Confirm track 5');
    expect(trackAllButtonLabel(12, false)).toBe('Track all (10 of 12)');
    expect(trackAllButtonLabel(12, true)).toBe('Confirm track 10');
  });

  it('tracks finds strictly sequentially, records per-row errors, and continues past single failures', async () => {
    const follows: FollowPref[] = [{ key: 'car culture', label: 'Car Culture', autoAdd: false }];
    const finds: SeriesFindView[] = [
      makeFind({ id: 'a', followKey: 'car culture', url: 'https://www.target.com.au/p/a', firstSeenAt: '2026-12-11T03:00:00.000Z' }),
      makeFind({ id: 'b', followKey: 'car culture', url: 'https://www.target.com.au/p/b', firstSeenAt: '2026-12-11T02:00:00.000Z' }),
      makeFind({ id: 'c', followKey: 'car culture', url: 'https://www.target.com.au/p/c', firstSeenAt: '2026-12-11T01:00:00.000Z' })
    ];
    const batch = selectTrackAllBatch(groupFindsBySeriesLine(follows, finds)[0].finds);

    let active = 0;
    let maxConcurrency = 0;
    const events: string[] = [];

    const summary = await runSequentialTrack(
      batch,
      async (find) => {
        active += 1;
        maxConcurrency = Math.max(maxConcurrency, active);
        await new Promise((resolve) => setTimeout(resolve, 5));
        active -= 1;
        if (find.id === 'b') {
          return { ok: false, error: 'Shop link failed.' };
        }
        return { ok: true };
      },
      {
        onStart: (find) => events.push(`start:${find.id}`),
        onSuccess: (find) => events.push(`ok:${find.id}`),
        onError: (find, error) => events.push(`err:${find.id}:${error}`),
        onProgress: (done, total) => events.push(`progress:${done}/${total}`)
      }
    );

    expect(maxConcurrency).toBe(1);
    expect(summary).toEqual({ attempted: 3, succeeded: 2, failed: 1, rateLimited: false });
    expect(events).toEqual([
      'start:a',
      'ok:a',
      'progress:1/3',
      'start:b',
      'err:b:Shop link failed.',
      'progress:2/3',
      'start:c',
      'ok:c',
      'progress:3/3'
    ]);
  });

  it('stops remaining items on HTTP 429 rate-limit response', async () => {
    const follows: FollowPref[] = [{ key: 'car culture', label: 'Car Culture', autoAdd: false }];
    const finds: SeriesFindView[] = [
      makeFind({ id: 'a', followKey: 'car culture', url: 'https://www.target.com.au/p/a', firstSeenAt: '2026-12-11T03:00:00.000Z' }),
      makeFind({ id: 'b', followKey: 'car culture', url: 'https://www.target.com.au/p/b', firstSeenAt: '2026-12-11T02:00:00.000Z' }),
      makeFind({ id: 'c', followKey: 'car culture', url: 'https://www.target.com.au/p/c', firstSeenAt: '2026-12-11T01:00:00.000Z' })
    ];
    const batch = selectTrackAllBatch(groupFindsBySeriesLine(follows, finds)[0].finds);
    const seen: string[] = [];

    const summary = await runSequentialTrack(batch, async (find) => {
      seen.push(find.id);
      if (find.id === 'b') {
        return { ok: false, error: 'Too many changes. Try again later.', rateLimited: true };
      }
      return { ok: true };
    });

    expect(seen).toEqual(['a', 'b']);
    expect(summary).toEqual({ attempted: 2, succeeded: 1, failed: 1, rateLimited: true });
  });
});

describe('FollowSeries UI and CSS contracts', () => {
  it('FollowSeries.tsx wires collapsible aria-expanded headers, bottom-left Track all confirm, and home digest groups', () => {
    const source = readRepoFile('src/components/FollowSeries.tsx');
    expect(source).toContain('aria-expanded={isOpen}');
    expect(source).toContain('aria-controls={panelId}');
    expect(source).toContain('selectTrackAllBatch(group.finds)');
    expect(source).toContain('runSequentialTrack(');
    expect(source).toContain('trackAllButtonLabel(group.newCount, true)');
    expect(source).toContain('selectHomeDigestGroups(');
    expect(source).toContain('styles.groupFooter');
    expect(source).toContain('styles.homeGroups');
  });

  it('FollowSeries.module.css uses only CSS variables, >=44px tap targets, left-aligned Track all, and reduced-motion rules', () => {
    const css = readRepoFile('src/components/FollowSeries.module.css');
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).toMatch(/\.groupToggle\s*\{[\s\S]*?min-height:\s*44px;/);
    expect(css).toMatch(/\.groupFooter\s*\{[\s\S]*?justify-content:\s*flex-start;/);
    expect(css).toMatch(/\.trackAllButton,\s*\.trackAllConfirm,\s*\.trackAllCancel\s*\{[\s\S]*?min-width:\s*44px;[\s\S]*?min-height:\s*44px;/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{[\s\S]*?\.groupChevron[\s\S]*?transition:\s*none;/);
  });
});
