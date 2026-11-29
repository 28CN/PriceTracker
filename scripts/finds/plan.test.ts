import { describe, expect, it } from 'vitest';

import {
  chooseFindChanges,
  cleanHttpUrl,
  matchesFollowKey,
  normaliseFollowKey,
  parseFindsKeysEnv,
  pickDistinctFollows,
  planAutoAdds
} from './plan.mjs';

describe('finds planner', () => {
  it('matches all words of a follow key case-insensitively and treats hotwheels as hot wheels', () => {
    expect(matchesFollowKey('Mattel Hot Wheels Premium Car Culture Assorted', 'hot wheels premium')).toBe(true);
    expect(matchesFollowKey('HotWheels Premium Boulevard Porsche 911', 'hot wheels premium')).toBe(true);
    expect(matchesFollowKey('Hot Wheels Premium Team Transport', 'hotwheels premium')).toBe(true);
    expect(matchesFollowKey('Hot Wheels Basic Car Assorted', 'hot wheels premium')).toBe(false);
    expect(matchesFollowKey('Matchbox Moving Parts 1:64 Diecast', 'matchbox moving parts')).toBe(true);
    expect(matchesFollowKey('Matchbox Basic Cars 5 Pack', 'matchbox moving parts')).toBe(false);
    expect(matchesFollowKey('Makita 18V LXT Brushless Hammer Drill', 'makita 18v')).toBe(true);
    expect(matchesFollowKey('Scarf Culture Book', 'car culture')).toBe(false);
  });

  it('normalises keys and picks distinct followed keys up to the cap', () => {
    expect(normaliseFollowKey("  Arnott's Tim-Tam! ")).toBe('arnott s tim tam');
    const picked = pickDistinctFollows(
      [
        { brand_key: 'hot wheels premium', label: 'Hot Wheels Premium', state: 'follow' },
        { brand_key: 'hot wheels premium', label: 'hot wheels premium', state: 'follow' },
        { brand_key: 'lego', label: 'LEGO', state: 'mute' },
        { brand_key: 'makita 18v', label: 'Makita 18V', state: 'follow' }
      ],
      40
    );
    expect(picked).toEqual([
      { key: 'hot wheels premium', label: 'Hot Wheels Premium' },
      { key: 'makita 18v', label: 'Makita 18V' }
    ]);

    const capped = pickDistinctFollows(
      Array.from({ length: 50 }, (_, i) => ({
        brand_key: `key ${i}`,
        label: `Key ${i}`,
        state: 'follow'
      })),
      40
    );
    expect(capped).toHaveLength(40);
  });

  it('parses FINDS_KEYS env list cleanly', () => {
    expect(parseFindsKeysEnv('Hot Wheels Premium, matchbox moving parts, hot wheels premium')).toEqual([
      { key: 'hot wheels premium', label: 'Hot Wheels Premium' },
      { key: 'matchbox moving parts', label: 'matchbox moving parts' }
    ]);
  });

  it('separates new finds from existing finds without touching first_seen_at on updates', () => {
    const nowIso = '2026-11-29T10:00:00.000Z';
    const result = chooseFindChanges({
      followKey: 'hot wheels premium',
      nowIso,
      existingUrls: ['https://www.target.com.au/p/hw-existing/100/?utm_source=test'],
      candidates: [
        {
          retailer: 'Target',
          name: 'Hot Wheels Premium Existing Car',
          url: 'https://www.target.com.au/p/hw-existing/100',
          price: 8,
          image: 'https://assets.target.com.au/100.jpg'
        },
        {
          retailer: 'Toyworld',
          name: 'HotWheels Premium New Skyline',
          url: 'https://www.toyworld.com.au/products/hw-new-skyline?utm_campaign=abc',
          price: 12.99,
          image: 'https://www.toyworld.com.au/cdn/skyline.jpg'
        },
        {
          retailer: 'Target',
          name: 'Hot Wheels Basic Car',
          url: 'https://www.target.com.au/p/hw-basic/200',
          price: 2.5,
          image: null
        },
        {
          retailer: 'Toyworld',
          name: 'Hot Wheels Premium Insecure URL',
          url: 'http://insecure.example.com/item',
          price: 10,
          image: null
        }
      ]
    });

    expect(result.matchedCount).toBe(2);
    expect(result.toInsert).toEqual([
      {
        follow_key: 'hot wheels premium',
        retailer: 'Toyworld',
        url: 'https://www.toyworld.com.au/products/hw-new-skyline',
        name: 'HotWheels Premium New Skyline',
        image_url: 'https://www.toyworld.com.au/cdn/skyline.jpg',
        price: 12.99,
        first_seen_at: nowIso,
        last_seen_at: nowIso
      }
    ]);
    expect(result.toUpdate).toEqual([
      {
        follow_key: 'hot wheels premium',
        url: 'https://www.target.com.au/p/hw-existing/100',
        last_seen_at: nowIso,
        price: 8,
        image_url: 'https://assets.target.com.au/100.jpg'
      }
    ]);
    expect('first_seen_at' in result.toUpdate[0]).toBe(false);
  });

  it('plans auto-adds within 3 days, caps at 5 per user+key, deduplicates URLs, and skips demo accounts', () => {
    const nowMs = Date.parse('2026-11-29T12:00:00.000Z');
    const recentIso = (hoursAgo: number) => new Date(nowMs - hoursAgo * 3_600_000).toISOString();

    const finds = [
      // 7 recent finds for 'hot wheels premium'
      ...Array.from({ length: 7 }, (_, i) => ({
        follow_key: 'hot wheels premium',
        retailer: 'Target',
        url: `https://www.target.com.au/p/hw-item-${i}/${100 + i}`,
        name: `Hot Wheels Premium Item ${i}`,
        image_url: null,
        price: 8,
        first_seen_at: recentIso(i + 1)
      })),
      // An old find (5 days ago) that must be ignored
      {
        follow_key: 'hot wheels premium',
        retailer: 'Target',
        url: 'https://www.target.com.au/p/hw-old/999',
        name: 'Hot Wheels Premium Old',
        image_url: null,
        price: 8,
        first_seen_at: recentIso(5 * 24)
      },
      // Duplicate URL under a second followed key
      {
        follow_key: 'car culture',
        retailer: 'Target',
        url: 'https://www.target.com.au/p/hw-item-0/100',
        name: 'Hot Wheels Premium Item 0',
        image_url: null,
        price: 8,
        first_seen_at: recentIso(1)
      }
    ];

    const plan = planAutoAdds({
      nowMs,
      prefs: [
        { user_id: 'u1', brand_key: 'hot wheels premium', state: 'follow', auto_add: true },
        { user_id: 'u1', brand_key: 'car culture', state: 'follow', auto_add: true },
        { user_id: 'u2', brand_key: 'hot wheels premium', state: 'follow', auto_add: false },
        { user_id: 'demo-user', brand_key: 'hot wheels premium', state: 'follow', auto_add: true }
      ],
      finds,
      trackedUrlsByUser: {
        u1: ['https://www.target.com.au/p/hw-item-1/101/?utm_source=email']
      },
      demoUserIds: new Set(['demo-user'])
    });

    // u1 gets 5 items for 'hot wheels premium': items 0, 2, 3, 4, 5 (item 1 already tracked, item 6 hits cap of 5)
    // 'car culture' item 0 is skipped because u1 already planned that exact URL in this run
    // u2 has auto_add=false; demo-user is demo
    expect(plan).toHaveLength(5);
    expect(plan.every((p) => p.userId === 'u1')).toBe(true);
    expect(plan.map((p) => p.find.url)).toEqual([
      'https://www.target.com.au/p/hw-item-0/100',
      'https://www.target.com.au/p/hw-item-2/102',
      'https://www.target.com.au/p/hw-item-3/103',
      'https://www.target.com.au/p/hw-item-4/104',
      'https://www.target.com.au/p/hw-item-5/105'
    ]);
    expect(cleanHttpUrl('https://www.Target.com.au/p/x/1/?utm_medium=cpc#top')).toBe(
      'https://www.target.com.au/p/x/1'
    );
  });
});
