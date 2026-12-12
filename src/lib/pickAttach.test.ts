import { describe, expect, it } from 'vitest';

import {
  analysePickAttach,
  findTrackedLinksForPick,
  normaliseShopKey,
  planAttachOperations,
  type ExistingProductInput,
  type PickLinkInput
} from './pickAttach';

describe('normaliseShopKey', () => {
  it('normalises shop names and URLs to comparable keys', () => {
    expect(normaliseShopKey('BIG W', null)).toBe('bigw');
    expect(normaliseShopKey('Big W', 'https://www.bigw.com.au/product/123')).toBe('bigw');
    expect(normaliseShopKey('Kmart', null)).toBe('kmart');
    expect(normaliseShopKey('', 'https://www.target.com.au/p/item')).toBe('target');
    expect(normaliseShopKey('The Reject Shop', null)).toBe('therejectshop');
  });
});

describe('analysePickAttach & planAttachOperations', () => {
  const targetProduct: ExistingProductInput = {
    id: 'prod-1',
    name: 'Hot Wheels 5-Pack Cars',
    links: [
      {
        id: 'lnk-target-1',
        retailer: 'Target',
        url: 'https://www.target.com.au/p/old-hot-wheels-5-pack',
        isActive: true
      },
      {
        id: 'lnk-kmart-1',
        retailer: 'Kmart',
        url: 'https://www.kmart.com.au/product/hw-5-pack-123',
        isActive: true
      }
    ]
  };

  const otherProduct: ExistingProductInput = {
    id: 'prod-2',
    name: 'Other Car Pack',
    links: [
      {
        id: 'lnk-toymate-1',
        retailer: 'Toymate',
        url: 'https://www.toymate.com.au/hot-wheels-5-pack',
        isActive: true
      }
    ]
  };

  it('skips paused shops, flags same-shop conflicts, detects already tracked URLs, and queues new shops', () => {
    const pickLinks: PickLinkInput[] = [
      // Paused shops -> skipped
      { retailer: 'Woolworths', url: 'https://www.woolworths.com.au/shop/productdetails/111' },
      { retailer: 'Big W', url: 'https://www.bigw.com.au/product/222' },
      // Exact URL already on target -> alreadyOnTarget
      { retailer: 'Kmart', url: 'https://www.kmart.com.au/product/hw-5-pack-123?utm_source=test' },
      // Exact URL already on another product -> alreadyElsewhere
      { retailer: 'Toymate', url: 'https://www.toymate.com.au/hot-wheels-5-pack/' },
      // Same shop (Target) with a different URL -> conflict
      { retailer: 'Target', url: 'https://www.target.com.au/p/new-hot-wheels-5-pack' },
      // Brand new shop -> toAdd
      { retailer: 'Toyworld', url: 'https://www.toyworld.com.au/products/hot-wheels-5-pack' }
    ];

    const analysis = analysePickAttach({
      pickLinks,
      targetProduct,
      allProducts: [targetProduct, otherProduct]
    });

    expect(analysis.skippedPaused.map((l) => l.retailer)).toEqual(['Woolworths', 'Big W']);
    expect(analysis.alreadyOnTarget.map((l) => l.retailer)).toEqual(['Kmart']);
    expect(analysis.alreadyElsewhere).toHaveLength(1);
    expect(analysis.alreadyElsewhere[0].productName).toBe('Other Car Pack');
    expect(analysis.conflicts).toHaveLength(1);
    expect(analysis.conflicts[0]).toMatchObject({
      shop: 'Target',
      shopKey: 'target',
      existingLinkId: 'lnk-target-1',
      existingUrl: 'https://www.target.com.au/p/old-hot-wheels-5-pack'
    });
    expect(analysis.toAdd.map((l) => l.retailer)).toEqual(['Toyworld']);

    // Default (unresolved) conflict keeps existing; never duplicates Target.
    const keepPlan = planAttachOperations(analysis, {});
    expect(keepPlan.toReplace).toEqual([]);
    expect(keepPlan.toKeep).toEqual([{ shopKey: 'target', shop: 'Target' }]);
    expect(keepPlan.toAdd.map((l) => l.retailer)).toEqual(['Toyworld']);

    // Explicit replace updates existingLinkId in place; never creates a duplicate row.
    const replacePlan = planAttachOperations(analysis, { target: 'replace' });
    expect(replacePlan.toReplace).toEqual([
      {
        existingLinkId: 'lnk-target-1',
        shopKey: 'target',
        retailer: 'Target',
        url: 'https://www.target.com.au/p/new-hot-wheels-5-pack'
      }
    ]);
    expect(replacePlan.toKeep).toEqual([]);
    expect(replacePlan.toAdd.map((l) => l.retailer)).toEqual(['Toyworld']);
  });

  it('deduplicates multiple links from the same shop within a single pick', () => {
    const analysis = analysePickAttach({
      pickLinks: [
        { retailer: 'Toyworld', url: 'https://www.toyworld.com.au/p/1' },
        { retailer: 'Toyworld', url: 'https://www.toyworld.com.au/p/2' }
      ],
      targetProduct: { id: 'p-empty', name: 'Empty', links: [] }
    });
    expect(analysis.toAdd).toHaveLength(1);
    expect(analysis.toAdd[0].url).toBe('https://www.toyworld.com.au/p/1');
  });

  it('findTrackedLinksForPick reports links already tracked on any product while ignoring paused shops', () => {
    const hits = findTrackedLinksForPick(
      [
        { retailer: 'Woolworths', url: 'https://www.woolworths.com.au/shop/productdetails/111' },
        { retailer: 'Kmart', url: 'https://www.kmart.com.au/product/hw-5-pack-123' },
        { retailer: 'Toyworld', url: 'https://www.toyworld.com.au/p/new' }
      ],
      [targetProduct, otherProduct]
    );
    expect(hits).toHaveLength(1);
    expect(hits[0].productId).toBe('prod-1');
  });
});
