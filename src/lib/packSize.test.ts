import { describe, expect, it } from 'vitest';

import {
  formatPackChangeDate,
  formatSmallerPackTip,
  productSmallerPack,
  smallerPack,
  smallerPackForView
} from './packSize';

const NOW = Date.parse('2026-11-29T00:00:00.000Z');
const DAY_MS = 86_400_000;

describe('smallerPack', () => {
  it('returns was/now/since when both sizes exist and change is within 180 days', () => {
    const changedAt = new Date(NOW - 10 * DAY_MS).toISOString();
    expect(
      smallerPack(
        {
          pack_size: '180 g',
          previous_pack_size: '200 g',
          pack_size_changed_at: changedAt
        },
        NOW
      )
    ).toEqual({
      was: '200 g',
      now: '180 g',
      since: changedAt
    });
  });

  it('includes a change exactly 180 days ago and excludes one older than 180 days', () => {
    const atLimit = new Date(NOW - 180 * DAY_MS).toISOString();
    const pastLimit = new Date(NOW - 180 * DAY_MS - 1).toISOString();

    expect(
      smallerPack(
        {
          pack_size: '180 g',
          previous_pack_size: '200 g',
          pack_size_changed_at: atLimit
        },
        NOW
      )
    ).not.toBeNull();

    expect(
      smallerPack(
        {
          pack_size: '180 g',
          previous_pack_size: '200 g',
          pack_size_changed_at: pastLimit
        },
        NOW
      )
    ).toBeNull();
  });

  it('returns null when either size or the timestamp is missing or invalid', () => {
    const recent = new Date(NOW - 5 * DAY_MS).toISOString();
    expect(
      smallerPack({ pack_size: null, previous_pack_size: '200 g', pack_size_changed_at: recent }, NOW)
    ).toBeNull();
    expect(
      smallerPack({ pack_size: '180 g', previous_pack_size: null, pack_size_changed_at: recent }, NOW)
    ).toBeNull();
    expect(
      smallerPack({ pack_size: '180 g', previous_pack_size: '200 g', pack_size_changed_at: null }, NOW)
    ).toBeNull();
    expect(
      smallerPack({ pack_size: '   ', previous_pack_size: '200 g', pack_size_changed_at: recent }, NOW)
    ).toBeNull();
    expect(
      smallerPack(
        { pack_size: '180 g', previous_pack_size: '200 g', pack_size_changed_at: 'not-a-date' },
        NOW
      )
    ).toBeNull();
  });
});

describe('smallerPackForView and productSmallerPack', () => {
  it('reads camelCase link fields and returns the first shrunk link', () => {
    const recent = new Date(NOW - 3 * DAY_MS).toISOString();
    expect(smallerPackForView({ packSize: '180 g', previousPackSize: null }, NOW)).toBeNull();
    expect(
      productSmallerPack(
        [
          { packSize: '200 g', previousPackSize: null, packSizeChangedAt: null },
          { packSize: '180 g', previousPackSize: '200 g', packSizeChangedAt: recent },
          { packSize: '160 g', previousPackSize: '200 g', packSizeChangedAt: recent }
        ],
        NOW
      )
    ).toEqual({ was: '200 g', now: '180 g', since: recent });
  });
});

describe('formatSmallerPackTip', () => {
  it('formats the tooltip copy with a Sydney d MMM date', () => {
    // 2026-11-04T01:00:00Z is 4 Nov in Australia/Sydney
    expect(formatPackChangeDate('2026-11-04T01:00:00.000Z')).toBe('4 Nov');
    expect(
      formatSmallerPackTip({
        was: '200 g',
        now: '180 g',
        since: '2026-11-04T01:00:00.000Z'
      })
    ).toBe('Was 200 g, now 180 g (since 4 Nov).');
  });
});
