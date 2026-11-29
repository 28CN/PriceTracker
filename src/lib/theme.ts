export type BaseTheme = 'system' | 'light' | 'dark';
export type PaletteId = 'explore' | 'reef' | 'pop';
export type ThemeId = BaseTheme | PaletteId;

export type ThemeOption = {
  id: ThemeId;
  label: string;
  base: BaseTheme;
};

export type ContrastPair = {
  name: string;
  fg: string;
  bg: string;
  minRatio: number;
};

export const THEME_STORAGE_KEY = 'pricetracker.theme';

export const THEMES: readonly ThemeOption[] = [
  { id: 'system', label: 'Auto', base: 'system' },
  { id: 'light', label: 'Light', base: 'light' },
  { id: 'dark', label: 'Dark', base: 'dark' },
  { id: 'explore', label: 'Explore', base: 'light' },
  { id: 'reef', label: 'Reef', base: 'dark' },
  { id: 'pop', label: 'Pop', base: 'light' }
];

const THEME_BY_ID = new Map<string, ThemeOption>(THEMES.map((option) => [option.id, option]));

export function parseTheme(saved: string | null): ThemeId {
  if (!saved) return 'system';
  const found = THEME_BY_ID.get(saved);
  return found ? found.id : 'system';
}

export function baseOf(id: ThemeId): BaseTheme {
  return THEME_BY_ID.get(id)?.base ?? 'system';
}

export function paletteOf(id: ThemeId): PaletteId | null {
  if (id === 'system' || id === 'light' || id === 'dark') return null;
  return id;
}

/**
 * Key foreground/background pairs for the opt-in palettes.
 * Checked in src/lib/theme.test.ts against WCAG AA thresholds.
 */
export const PALETTE_CONTRAST: Record<PaletteId, readonly ContrastPair[]> = {
  explore: [
    { name: 'text on canvas', fg: '#2a2118', bg: '#f4ead8', minRatio: 4.5 },
    { name: 'text on surface-2', fg: '#2a2118', bg: '#fffaf0', minRatio: 4.5 },
    { name: 'muted on canvas', fg: '#5c4d3c', bg: '#f4ead8', minRatio: 4.5 },
    { name: 'muted on surface-2', fg: '#5c4d3c', bg: '#fffaf0', minRatio: 4.5 },
    { name: 'primary button text on brand', fg: '#ffffff', bg: '#a84420', minRatio: 4.5 },
    { name: 'brand on canvas', fg: '#a84420', bg: '#f4ead8', minRatio: 4.5 },
    { name: 'brand on surface-2', fg: '#a84420', bg: '#fffaf0', minRatio: 4.5 },
    { name: 'brand on brand-soft', fg: '#a84420', bg: '#f8e4da', minRatio: 4.5 },
    { name: 'accent on canvas', fg: '#2f6b55', bg: '#f4ead8', minRatio: 4.5 },
    { name: 'accent on surface-2', fg: '#2f6b55', bg: '#fffaf0', minRatio: 4.5 },
    { name: 'accent on accent-soft', fg: '#2f6b55', bg: '#e2efe9', minRatio: 4.5 },
    { name: 'success on success-soft', fg: '#236048', bg: '#e2f0e9', minRatio: 4.5 },
    { name: 'danger on danger-soft', fg: '#a42d22', bg: '#fae5e2', minRatio: 4.5 },
    { name: 'warn on warn-soft', fg: '#7c4f0a', bg: '#f8ebd2', minRatio: 4.5 },
    { name: 'info on info-soft', fg: '#23556d', bg: '#e2eef4', minRatio: 4.5 },
    { name: 'blocked on blocked-soft', fg: '#5e466b', bg: '#eee6f2', minRatio: 4.5 },
    { name: 'stock on stock-soft', fg: '#665419', bg: '#f3ebd2', minRatio: 4.5 }
  ],
  reef: [
    { name: 'text on canvas', fg: '#e6f3f7', bg: '#07131f', minRatio: 4.5 },
    { name: 'text on surface-2', fg: '#e6f3f7', bg: '#0e2233', minRatio: 4.5 },
    { name: 'muted on canvas', fg: '#93b6c7', bg: '#07131f', minRatio: 4.5 },
    { name: 'muted on surface-2', fg: '#93b6c7', bg: '#0e2233', minRatio: 4.5 },
    { name: 'primary button text on brand', fg: '#05131c', bg: '#3fd5c8', minRatio: 4.5 },
    { name: 'brand on canvas', fg: '#3fd5c8', bg: '#07131f', minRatio: 4.5 },
    { name: 'brand on surface-2', fg: '#3fd5c8', bg: '#0e2233', minRatio: 4.5 },
    { name: 'brand on brand-soft', fg: '#3fd5c8', bg: '#0e323d', minRatio: 4.5 },
    { name: 'coral accent on canvas', fg: '#ff7a66', bg: '#07131f', minRatio: 4.5 },
    { name: 'coral accent on surface-2', fg: '#ff7a66', bg: '#0e2233', minRatio: 4.5 },
    { name: 'coral accent on accent-soft', fg: '#ff7a66', bg: '#3a1d22', minRatio: 4.5 },
    { name: 'success on success-soft', fg: '#5ce0b6', bg: '#0e322a', minRatio: 4.5 },
    { name: 'danger on danger-soft', fg: '#ff7a66', bg: '#3a1d22', minRatio: 4.5 },
    { name: 'warn on warn-soft', fg: '#f0c56c', bg: '#302714', minRatio: 4.5 },
    { name: 'info on info-soft', fg: '#76ccf0', bg: '#0f2c3d', minRatio: 4.5 },
    { name: 'blocked on blocked-soft', fg: '#c4a9e8', bg: '#261e38', minRatio: 4.5 },
    { name: 'stock on stock-soft', fg: '#e6cc78', bg: '#2d2815', minRatio: 4.5 }
  ],
  pop: [
    { name: 'text on canvas', fg: '#111111', bg: '#fffdf5', minRatio: 4.5 },
    { name: 'text on surface-2', fg: '#111111', bg: '#ffffff', minRatio: 4.5 },
    { name: 'muted on canvas', fg: '#4d4d4d', bg: '#fffdf5', minRatio: 4.5 },
    { name: 'muted on surface-2', fg: '#4d4d4d', bg: '#ffffff', minRatio: 4.5 },
    { name: 'primary button text on electric yellow', fg: '#111111', bg: '#ffd400', minRatio: 4.5 },
    { name: 'cobalt brand on canvas', fg: '#1f4fff', bg: '#fffdf5', minRatio: 4.5 },
    { name: 'cobalt brand on surface-2', fg: '#1f4fff', bg: '#ffffff', minRatio: 4.5 },
    { name: 'cobalt brand on brand-soft', fg: '#1f4fff', bg: '#fff2a6', minRatio: 4.5 },
    { name: 'hot pink accent on canvas', fg: '#c4006b', bg: '#fffdf5', minRatio: 4.5 },
    { name: 'hot pink accent on surface-2', fg: '#c4006b', bg: '#ffffff', minRatio: 4.5 },
    { name: 'hot pink accent on accent-soft', fg: '#c4006b', bg: '#fde6f2', minRatio: 4.5 },
    { name: 'success on success-soft', fg: '#0d6b3d', bg: '#e0f7eb', minRatio: 4.5 },
    { name: 'danger on danger-soft', fg: '#b81d18', bg: '#ffe6e5', minRatio: 4.5 },
    { name: 'warn on warn-soft', fg: '#7d4d00', bg: '#fff2cc', minRatio: 4.5 },
    { name: 'info on info-soft', fg: '#14499e', bg: '#e5efff', minRatio: 4.5 },
    { name: 'blocked on blocked-soft', fg: '#5d348a', bg: '#f1e6ff', minRatio: 4.5 },
    { name: 'stock on stock-soft', fg: '#695200', bg: '#f7f0cc', minRatio: 4.5 }
  ]
};
