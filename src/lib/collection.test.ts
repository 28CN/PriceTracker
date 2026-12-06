import { describe, expect, it } from 'vitest';

import {
  brandOf,
  parseCarCount,
  parseCollectionInput,
  pricePerCar,
  summariseCollection
} from './collection';

const ID = '3f2b8a60-1c1e-4b5e-9d3e-0a1b2c3d4e5f';

describe('parseCarCount', () => {
  it('extracts car counts from common pack formats', () => {
    expect(parseCarCount('Hot Wheels 5-Pack')).toBe(5);
    expect(parseCarCount('Hot Wheels 5 Pack')).toBe(5);
    expect(parseCarCount('Hot Wheels 20-Car Gift Pack')).toBe(20);
    expect(parseCarCount('Matchbox 3 pack')).toBe(3);
    expect(parseCarCount('Hot Wheels Multipack of 10')).toBe(10);
    expect(parseCarCount('Matchbox 10 cars')).toBe(10);
    expect(parseCarCount('Hot Wheels 8pk')).toBe(8);
    expect(parseCarCount('Hot Wheels Case of 72')).toBe(72);
    expect(parseCarCount('Matchbox 5 Vehicles')).toBe(5);
  });

  it('returns null when the item is not a multi-pack', () => {
    expect(parseCarCount('Hot Wheels Basic Car')).toBeNull();
    expect(parseCarCount('Matchbox Moving Parts')).toBeNull();
    expect(parseCarCount('Hot Wheels 1-Pack')).toBeNull();
    expect(parseCarCount('Hot Wheels 1 Car')).toBeNull();
    expect(parseCarCount('Hot Wheels Assorted Multipack')).toBeNull();
    expect(parseCarCount('Hot Wheels 2024 Basic Car')).toBeNull();
    expect(parseCarCount('Hot Wheels 1:64 Scale Cars')).toBeNull();
    expect(parseCarCount('Hot Wheels 2026 Cars Assortment')).toBeNull();
    expect(parseCarCount('')).toBeNull();
  });
});

describe('pricePerCar', () => {
  it('divides the price across the pack count rounded to cents', () => {
    expect(pricePerCar(10, 'Hot Wheels 5-Pack')).toBe(2);
    expect(pricePerCar(10, 'Matchbox 3 pack')).toBe(3.33);
    expect(pricePerCar(39, 'Hot Wheels 20-Car Gift Pack')).toBe(1.95);
  });

  it('returns null for single cars or invalid prices', () => {
    expect(pricePerCar(2, 'Hot Wheels Basic Car')).toBeNull();
    expect(pricePerCar(null, 'Hot Wheels 5-Pack')).toBeNull();
    expect(pricePerCar(-5, 'Hot Wheels 5-Pack')).toBeNull();
    expect(pricePerCar(Number.NaN, 'Hot Wheels 5-Pack')).toBeNull();
  });
});

describe('brandOf', () => {
  it('matches Hot Wheels and Matchbox case-insensitively', () => {
    expect(brandOf('Hot Wheels 5-Pack')).toBe('Hot Wheels');
    expect(brandOf('hotwheels basic car')).toBe('Hot Wheels');
    expect(brandOf('HOT-WHEELS Monster Truck')).toBe('Hot Wheels');
    expect(brandOf('Matchbox Moving Parts')).toBe('Matchbox');
    expect(brandOf('match-box 5 pack')).toBe('Matchbox');
    expect(brandOf('Tomica Limited Vintage')).toBe('Other');
    expect(brandOf('LEGO Speed Champions')).toBe('Other');
  });
});

describe('parseCollectionInput', () => {
  it('accepts valid owned and wanted inputs and normalises note whitespace', () => {
    expect(
      parseCollectionInput({
        productId: ID,
        status: 'owned',
        quantity: '2',
        note: '  2026   Case J \n  Wave 3  '
      })
    ).toEqual({
      ok: true,
      value: {
        productId: ID,
        status: 'owned',
        quantity: 2,
        note: '2026 Case J Wave 3'
      }
    });

    expect(
      parseCollectionInput({
        productId: ID,
        status: 'wanted',
        note: '   '
      })
    ).toEqual({
      ok: true,
      value: {
        productId: ID,
        status: 'wanted',
        quantity: 1,
        note: null
      }
    });
  });

  it('rejects invalid product ids, statuses, quantities and notes', () => {
    const ok = { productId: ID, status: 'owned' };
    expect(parseCollectionInput(null).ok).toBe(false);
    expect(parseCollectionInput({ ...ok, productId: 'bad-id' }).ok).toBe(false);
    expect(parseCollectionInput({ ...ok, status: 'none' }).ok).toBe(false);
    expect(parseCollectionInput({ ...ok, quantity: 0 }).ok).toBe(false);
    expect(parseCollectionInput({ ...ok, quantity: 1000 }).ok).toBe(false);
    expect(parseCollectionInput({ ...ok, quantity: 1.5 }).ok).toBe(false);
    expect(parseCollectionInput({ ...ok, quantity: true }).ok).toBe(false);
    expect(parseCollectionInput({ ...ok, note: 123 }).ok).toBe(false);
    expect(parseCollectionInput({ ...ok, note: 'a'.repeat(121) }).ok).toBe(false);
    expect(parseCollectionInput({ ...ok, note: 'a'.repeat(120) }).ok).toBe(true);
  });
});

describe('summariseCollection', () => {
  it('counts owned cars by quantity, wanted items, and cost to complete', () => {
    expect(
      summariseCollection([
        { status: 'owned', quantity: 3, bestPrice: 2 },
        { status: 'owned', quantity: 1, bestPrice: 12 },
        { status: 'wanted', quantity: 1, bestPrice: 10.5 },
        { status: 'wanted', quantity: 2, bestPrice: 4.99 },
        { status: 'wanted', quantity: 1, bestPrice: null }
      ])
    ).toEqual({
      owned: 4,
      wanted: 3,
      costToComplete: 15.49
    });
  });

  it('is empty-safe', () => {
    expect(summariseCollection([])).toEqual({
      owned: 0,
      wanted: 0,
      costToComplete: 0
    });
  });
});
