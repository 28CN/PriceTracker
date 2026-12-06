import { describe, expect, it } from 'vitest';

import {
  BASE_CONTRAST,
  PALETTE_CONTRAST,
  THEME_STORAGE_KEY,
  THEMES,
  baseOf,
  paletteOf,
  parseTheme,
  type PaletteId
} from './theme';

function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) {
    throw new Error(`Expected 6-digit hex colour, got ${hex}`);
  }
  const channels = [0, 2, 4].map((offset) => {
    const value = Number.parseInt(clean.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrastRatio(fg: string, bg: string): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

describe('theme options and helpers', () => {
  it('uses the existing storage key so saved light/dark preferences keep working', () => {
    expect(THEME_STORAGE_KEY).toBe('pricetracker.theme');
  });

  it('lists the seven expected themes in order', () => {
    expect(THEMES.map((t) => ({ id: t.id, label: t.label, base: t.base }))).toEqual([
      { id: 'system', label: 'Auto', base: 'system' },
      { id: 'light', label: 'Light', base: 'light' },
      { id: 'dark', label: 'Dark', base: 'dark' },
      { id: 'explore', label: 'Explore', base: 'light' },
      { id: 'reef', label: 'Reef', base: 'dark' },
      { id: 'pop', label: 'Pop', base: 'light' },
      { id: 'dusk', label: 'Dusk', base: 'dark' }
    ]);
  });

  it('parses valid theme ids and falls back to system for empty or unknown values', () => {
    expect(parseTheme(null)).toBe('system');
    expect(parseTheme('')).toBe('system');
    expect(parseTheme('unknown')).toBe('system');
    expect(parseTheme('__proto__')).toBe('system');
    expect(parseTheme('system')).toBe('system');
    expect(parseTheme('light')).toBe('light');
    expect(parseTheme('dark')).toBe('dark');
    expect(parseTheme('explore')).toBe('explore');
    expect(parseTheme('reef')).toBe('reef');
    expect(parseTheme('pop')).toBe('pop');
    expect(parseTheme('dusk')).toBe('dusk');
  });

  it('maps each theme to its base mode', () => {
    expect(baseOf('system')).toBe('system');
    expect(baseOf('light')).toBe('light');
    expect(baseOf('dark')).toBe('dark');
    expect(baseOf('explore')).toBe('light');
    expect(baseOf('reef')).toBe('dark');
    expect(baseOf('pop')).toBe('light');
    expect(baseOf('dusk')).toBe('dark');
  });

  it('returns null palette for default themes and the palette id for opt-in themes', () => {
    expect(paletteOf('system')).toBeNull();
    expect(paletteOf('light')).toBeNull();
    expect(paletteOf('dark')).toBeNull();
    expect(paletteOf('explore')).toBe('explore');
    expect(paletteOf('reef')).toBe('reef');
    expect(paletteOf('pop')).toBe('pop');
    expect(paletteOf('dusk')).toBe('dusk');
  });
});

describe('base theme WCAG AA contrast', () => {
  for (const themeId of ['light', 'dark'] as const) {
    it(`${themeId} meets contrast requirements for all key colour pairs`, () => {
      for (const pair of BASE_CONTRAST[themeId]) {
        const ratio = contrastRatio(pair.fg, pair.bg);
        expect(
          ratio,
          `${themeId} · ${pair.name} (${pair.fg} on ${pair.bg}) = ${ratio.toFixed(2)}:1`
        ).toBeGreaterThanOrEqual(pair.minRatio);
      }
    });
  }
});

describe('opt-in palette WCAG AA contrast', () => {
  const paletteIds: PaletteId[] = ['explore', 'reef', 'pop', 'dusk'];

  for (const paletteId of paletteIds) {
    it(`${paletteId} meets contrast requirements for all key colour pairs`, () => {
      for (const pair of PALETTE_CONTRAST[paletteId]) {
        const ratio = contrastRatio(pair.fg, pair.bg);
        expect(
          ratio,
          `${paletteId} · ${pair.name} (${pair.fg} on ${pair.bg}) = ${ratio.toFixed(2)}:1`
        ).toBeGreaterThanOrEqual(pair.minRatio);
      }
    });
  }
});
