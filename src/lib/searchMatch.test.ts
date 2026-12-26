import { describe, expect, it } from 'vitest';

import {
  addRecentSearch,
  compactSearchText,
  damerauLevenshtein,
  foldSingular,
  isNearIdenticalName,
  matchSearchCandidate,
  normalizeSearchText,
  rankSearchItems
} from './searchMatch';

describe('normalizeSearchText & compactSearchText', () => {
  it('lowercases, strips accents and punctuation, and collapses spaces', () => {
    expect(normalizeSearchText('  Crème  Brûlée!! — 10-Pack ')).toBe('creme brulee 10 pack');
    expect(normalizeSearchText('Café Hot-Wheels™')).toBe('cafe hot wheels');
  });

  it('produces identical compact form across spacing and punctuation variants', () => {
    expect(compactSearchText('hot wheels')).toBe('hotwheels');
    expect(compactSearchText('hotwheels')).toBe('hotwheels');
    expect(compactSearchText('Hot-Wheels')).toBe('hotwheels');
    expect(compactSearchText('Hot  Wheels!')).toBe('hotwheels');
  });
});

describe('foldSingular', () => {
  it('folds common English plurals to singular', () => {
    expect(foldSingular('cars')).toBe('car');
    expect(foldSingular('boxes')).toBe('box');
    expect(foldSingular('batteries')).toBe('battery');
    expect(foldSingular('watches')).toBe('watch');
    expect(foldSingular('brushes')).toBe('brush');
    expect(foldSingular('wheels')).toBe('wheel');
  });

  it('does not mangle short words or -ss/-us/-is words', () => {
    expect(foldSingular('bus')).toBe('bus');
    expect(foldSingular('gas')).toBe('gas');
    expect(foldSingular('as')).toBe('as');
    expect(foldSingular('glass')).toBe('glass');
    expect(foldSingular('focus')).toBe('focus');
    expect(foldSingular('tennis')).toBe('tennis');
    expect(foldSingular('pies')).toBe('pie');
  });
});

describe('damerauLevenshtein', () => {
  it('counts adjacent transpositions as 1 edit', () => {
    expect(damerauLevenshtein('kmrat', 'kmart')).toBe(1);
    expect(damerauLevenshtein('hotwheles', 'hotwheels')).toBe(1);
  });

  it('respects maxDist early exit', () => {
    expect(damerauLevenshtein('abcdef', 'zzzzzz', 2)).toBeGreaterThan(2);
    expect(damerauLevenshtein('battery', 'batery', 1)).toBe(1);
  });
});

describe('matchSearchCandidate', () => {
  it('matches "hot wheels", "hotwheels" and "Hot-Wheels" in both directions', () => {
    expect(matchSearchCandidate('hotwheels', { name: 'Hot Wheels 5-Pack' })).not.toBeNull();
    expect(matchSearchCandidate('Hot-Wheels', { name: 'HotWheels 5-Pack' })).not.toBeNull();
    expect(matchSearchCandidate('hot wheels', { name: 'HotWheels 5-Pack' })).not.toBeNull();
    expect(matchSearchCandidate('hot wheels', { name: 'Mattel HotWheels Car' })).not.toBeNull();
    expect(matchSearchCandidate('wheels', { name: 'HotWheels 5-Pack' })).not.toBeNull();
  });

  it('matches plural and singular forms interchangeably', () => {
    expect(matchSearchCandidate('cars', { name: 'Hot Wheels Car' })).not.toBeNull();
    expect(matchSearchCandidate('car', { name: 'Hot Wheels Cars' })).not.toBeNull();
    expect(matchSearchCandidate('boxes', { name: 'Storage Box 10L' })).not.toBeNull();
    expect(matchSearchCandidate('batteries', { name: 'Energizer AA Battery' })).not.toBeNull();
    expect(matchSearchCandidate('battery', { name: 'Duracell AA Batteries 12 Pack' })).not.toBeNull();
  });

  it('requires every query token to match', () => {
    expect(matchSearchCandidate('hot wheels kmart', { name: 'Hot Wheels Car', shops: ['Kmart'] })).not.toBeNull();
    expect(matchSearchCandidate('hot wheels bigw', { name: 'Hot Wheels Car', shops: ['Kmart'] })).toBeNull();
  });

  it('supports light fuzzy tolerance (<=1 for >=5 chars, <=2 for >=8 chars)', () => {
    // 5 chars, 1 transposition
    expect(matchSearchCandidate('kmrat', { name: 'Lego Set', shops: ['Kmart'] })?.kind).toBe('fuzzy');
    // 6 chars, 1 deletion
    expect(matchSearchCandidate('batery', { name: 'AA Battery Pack' })?.kind).toBe('fuzzy');
    // 6 chars, 1 deletion
    expect(matchSearchCandidate('spinch', { name: 'Baby Spinach 120g' })?.kind).toBe('fuzzy');
    // 9 chars, 2 edits ("playstation" -> "plystaton")
    expect(matchSearchCandidate('plystaton', { name: 'Sony PlayStation 5' })?.kind).toBe('fuzzy');
    // 5 chars, 2 edits should NOT match
    expect(matchSearchCandidate('kzzrt', { name: 'Lego Set', shops: ['Kmart'] })).toBeNull();
  });

  it('avoids false positives for short tokens (< 5 chars)', () => {
    expect(matchSearchCandidate('cat', { name: 'Hot Wheels Car' })).toBeNull();
    expect(matchSearchCandidate('car', { name: 'Chocolate Bar' })).toBeNull();
    expect(matchSearchCandidate('tv', { name: 'Activity Book' })).toBeNull();
    expect(matchSearchCandidate('x', { name: 'Storage Box' })).toBeNull();
    expect(matchSearchCandidate('a b', { name: 'About Time' })).toBeNull();
    // 4-letter tokens must not fuzzy-match unrelated 4-letter words or shop names
    expect(matchSearchCandidate('cola', { name: 'Doritos Corn Chips', shops: ['Coles'] })).toBeNull();
    expect(matchSearchCandidate('cola', { name: 'Cold Brew Coffee' })).toBeNull();
    expect(matchSearchCandidate('coke', { name: 'Red Bull 250mL', shops: ['Coles'] })).toBeNull();
    expect(
      matchSearchCandidate('wipes', {
        name: 'Coca Cola 330ml',
        shops: ['The Loose Dozen - Fine Wine & Spirits']
      })
    ).toBeNull();
    expect(matchSearchCandidate('wipes', { name: 'Wide Mouth Bottle' })).toBeNull();
    // Plural queries must not fold to singular and prefix-match, mid-word-match or fuzzy-match unrelated words
    expect(matchSearchCandidate('wipes', { name: 'Wiper Blade' })).toBeNull();
    expect(matchSearchCandidate('wipes', { name: 'Bosch Aerotwin Wiper Blade 20"' })).toBeNull();
    expect(matchSearchCandidate('wipes', { name: 'Baby Wipes' })?.kind).toBe('exact');
    expect(matchSearchCandidate('wipes', { name: "Ajax Spray n' Wipe" })?.kind).toBe('exact');
    expect(matchSearchCandidate('wipers', { name: 'Wiper Blade' })?.kind).toBe('exact');
    expect(matchSearchCandidate('wipers', { name: "Ajax Spray n' Wipe" })).toBeNull();
    expect(matchSearchCandidate('wipers', { name: 'Kleenex Wipes' })).toBeNull();
    expect(matchSearchCandidate('brushes', { name: 'Oral-B Replacement Brush Heads' })?.kind).toBe('exact');
    expect(matchSearchCandidate('brushes', { name: 'Makita 18V Brushless Drill Skin' })).toBeNull();
    expect(matchSearchCandidate('tables', { name: 'Finish Dishwasher Tablets' })).toBeNull();
    expect(matchSearchCandidate('tables', { name: 'Panadol 500mg Tablets 16 Pack' })).toBeNull();
    expect(matchSearchCandidate('quilts', { name: 'Quilton 3 Ply Toilet Tissue 24pk' })).toBeNull();
    expect(matchSearchCandidate('breads', { name: 'Nutella B-Ready Wafer Biscuit 6 Pack' })).toBeNull();
    // Singular queries keep prefix matching longer words
    expect(matchSearchCandidate('brush', { name: 'Makita 18V Brushless Drill Skin' })?.kind).toBe('prefix');
    expect(matchSearchCandidate('table', { name: 'Finish Dishwasher Tablets' })?.kind).toBe('prefix');
    expect(matchSearchCandidate('milk', { name: 'Mild Cheddar Cheese' })).toBeNull();
    expect(matchSearchCandidate('soap', { name: 'Tomato Soup 400g' })).toBeNull();
    expect(matchSearchCandidate('rice', { name: 'Vanilla Ice Cream 2L' })).toBeNull();
    // Exact / prefix short tokens still match properly
    expect(matchSearchCandidate('car', { name: 'Hot Wheels Car' })?.kind).toBe('exact');
    expect(matchSearchCandidate('ca', { name: 'Hot Wheels Car' })?.kind).toBe('prefix');
    expect(matchSearchCandidate('spin', { name: 'Baby Spinach 120g' })?.kind).toBe('prefix');
  });

  it('does not fuzzy-match different sizes, units, or pack counts', () => {
    expect(matchSearchCandidate('500ml', { name: 'Morning Fresh Dishwashing Liquid 900mL' })).toBeNull();
    expect(matchSearchCandidate('500ml', { name: 'Panadol 500mg Tablets 16 Pack' })).toBeNull();
    expect(matchSearchCandidate('320 pack', { name: 'Quilton 3 Ply Toilet Tissue 30 Pack' })).toBeNull();
    expect(matchSearchCandidate('12 pack', { name: 'Multix Drawstring Bin Liners 10 Pack' })).toBeNull();

    // Exact and prefix size/pack matches still work
    expect(matchSearchCandidate('500ml', { name: 'Vanish Oxi Action Spray 500mL' })?.kind).toBe('exact');
    expect(matchSearchCandidate('320 pack', { name: 'Huggies Baby Wipes Unscented 320 Pack' })?.kind).toBe('exact');
    expect(matchSearchCandidate('50', { name: 'Vanish Oxi Action Spray 500mL' })?.kind).toBe('prefix');
    expect(matchSearchCandidate('320', { name: 'Baby Spinach 320g' })?.kind).toBe('prefix');
    expect(matchSearchCandidate('2l', { name: 'Pauls Full Cream Milk 2L' })?.kind).toBe('exact');
  });

  it('strips accents when matching', () => {
    expect(matchSearchCandidate('creme', { name: 'Crème Brûlée Dessert' })).not.toBeNull();
  });
});

describe('rankSearchItems', () => {
  it('ranks exact > prefix > fuzzy', () => {
    const items = [
      { id: 'fuzzy', name: 'Smart Watch' },
      { id: 'prefix', name: 'Kmarting Guide' },
      { id: 'exact', name: 'Kmart Toy Car' }
    ];
    const ranked = rankSearchItems('kmart', items, (item) => ({ name: item.name }));
    expect(ranked.map((r) => r.item.id)).toEqual(['exact', 'prefix', 'fuzzy']);
  });

  it('ranks name matches above shop matches', () => {
    const items = [
      { id: 'shop', name: 'Wooden Blocks', shops: ['Kmart'] },
      { id: 'name', name: 'Kmart Gift Card', shops: ['Big W'] }
    ];
    const ranked = rankSearchItems('kmart', items, (item) => ({ name: item.name, shops: item.shops }));
    expect(ranked.map((r) => r.item.id)).toEqual(['name', 'shop']);
  });

  it('respects the limit parameter', () => {
    const items = [1, 2, 3, 4, 5, 6, 7].map((n) => ({ id: `p${n}`, name: `Hot Wheels ${n}` }));
    const ranked = rankSearchItems('hot wheels', items, (item) => ({ name: item.name }), 5);
    expect(ranked).toHaveLength(5);
  });
});

describe('isNearIdenticalName', () => {
  it('detects spacing, punctuation and plural variants as near-identical', () => {
    expect(isNearIdenticalName('Hot Wheels 5-Pack Cars', 'HotWheels 5 Pack Car')).toBe(true);
    expect(isNearIdenticalName('LEGO Technic Porsche 911 GT3', 'Lego Technic Porsche 911 GT3')).toBe(true);
  });

  it('does not confuse different pack sizes or unrelated products', () => {
    expect(isNearIdenticalName('Hot Wheels 5-Pack', 'Hot Wheels 10-Pack')).toBe(false);
    expect(isNearIdenticalName('Hot Wheels Car', 'Matchbox Car')).toBe(false);
  });
});

describe('addRecentSearch', () => {
  it('deduplicates, keeps newest first, and caps at 5', () => {
    let list: string[] = [];
    for (const q of ['lego', 'hot wheels', 'matchbox', 'coffee', 'milk', 'bread']) {
      list = addRecentSearch(list, q);
    }
    expect(list).toEqual(['bread', 'milk', 'coffee', 'matchbox', 'hot wheels']);
    list = addRecentSearch(list, 'Hot-Wheels');
    expect(list).toEqual(['Hot-Wheels', 'bread', 'milk', 'coffee', 'matchbox']);
  });
});
