import { describe, expect, it } from 'vitest';

import { parsePurchaseInput, perthToday, summarisePurchases, type Purchase } from './purchases';

const NOW = new Date('2026-12-06T04:00:00Z'); // 12:00 in Perth

const ID = '3f2b8a60-1c1e-4b5e-9d3e-0a1b2c3d4e5f';

describe('parsePurchaseInput', () => {
  it('accepts a normal purchase and rounds to cents', () => {
    const result = parsePurchaseInput(
      { productId: ID, productName: '  Hot Wheels   Basic Car ', shop: 'Kmart', price: '1.006', quantity: 3, usualPrice: 1.5 },
      NOW
    );
    expect(result).toEqual({
      ok: true,
      value: {
        productId: ID,
        productName: 'Hot Wheels Basic Car',
        shop: 'Kmart',
        price: 1.01,
        quantity: 3,
        usualPrice: 1.5,
        boughtOn: '2026-12-06'
      }
    });
  });

  it('rejects bad names, prices, quantities, ids and dates', () => {
    const ok = { productName: 'Milk', price: 2 };
    expect(parsePurchaseInput(null, NOW).ok).toBe(false);
    expect(parsePurchaseInput({ ...ok, productName: '  ' }, NOW).ok).toBe(false);
    expect(parsePurchaseInput({ ...ok, price: -1 }, NOW).ok).toBe(false);
    expect(parsePurchaseInput({ ...ok, price: 100000 }, NOW).ok).toBe(false);
    expect(parsePurchaseInput({ ...ok, price: 'abc' }, NOW).ok).toBe(false);
    expect(parsePurchaseInput({ ...ok, quantity: 0 }, NOW).ok).toBe(false);
    expect(parsePurchaseInput({ ...ok, quantity: 1.5 }, NOW).ok).toBe(false);
    expect(parsePurchaseInput({ ...ok, productId: 'nope' }, NOW).ok).toBe(false);
    expect(parsePurchaseInput({ ...ok, boughtOn: '2026-02-30' }, NOW).ok).toBe(false);
    expect(parsePurchaseInput({ ...ok, boughtOn: '2027-01-01' }, NOW).ok).toBe(false);
  });

  it('defaults to one item, no shop, no usual price, and allows today or yesterday', () => {
    const result = parsePurchaseInput({ productName: 'Milk', price: 2, boughtOn: '2026-12-05' }, NOW);
    expect(result).toMatchObject({
      ok: true,
      value: { quantity: 1, shop: null, usualPrice: null, productId: null, boughtOn: '2026-12-05' }
    });
  });

  it('clamps long names and shops to the database limits', () => {
    const result = parsePurchaseInput({ productName: 'x'.repeat(500), shop: 'y'.repeat(500), price: 1 }, NOW);
    expect(result.ok && result.value.productName.length).toBe(200);
    expect(result.ok && result.value.shop?.length).toBe(80);
  });
});

describe('summarisePurchases', () => {
  const row = (id: string, boughtOn: string, price: number, quantity = 1, usualPrice: number | null = null): Purchase => ({
    id,
    productId: null,
    productName: id,
    shop: null,
    price,
    quantity,
    usualPrice,
    boughtOn
  });

  it('adds up spend and savings, and only counts savings against a usual price', () => {
    const summary = summarisePurchases(
      [
        row('a', '2026-12-02', 10, 2, 15), // spent 20, saved 10
        row('b', '2026-12-01', 5, 1, null), // spent 5, no saving known
        row('c', '2026-12-03', 8, 1, 6), // paid more than usual: saved 0
        row('d', '2026-11-20', 4, 1, 5)
      ],
      NOW
    );
    expect(summary.thisMonth).toEqual({ spent: 33, saved: 10, count: 3 });
    expect(summary.last12).toEqual({ spent: 37, saved: 11, count: 4 });
    expect(summary.byMonth.map((m) => m.month)).toEqual(['2026-12', '2026-11']);
  });

  it('leaves out purchases older than twelve months and uses the Perth calendar', () => {
    const summary = summarisePurchases([row('old', '2025-12-31', 9), row('edge', '2026-01-01', 3)], NOW);
    expect(summary.last12.count).toBe(1);
    // Twelve calendar months: this one and the 11 before it.
    // 23:00 UTC on 30 Nov is already 1 Dec in Perth.
    expect(perthToday(new Date('2026-11-30T23:00:00Z'))).toBe('2026-12-01');
  });

  it('is empty-safe', () => {
    expect(summarisePurchases([], NOW)).toEqual({
      thisMonth: { spent: 0, saved: 0, count: 0 },
      last12: { spent: 0, saved: 0, count: 0 },
      byMonth: []
    });
  });
});
