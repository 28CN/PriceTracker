export type BaseTheme = 'system' | 'light' | 'dark';
export type PaletteId = 'explore' | 'reef' | 'pop' | 'dusk';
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
  { id: 'pop', label: 'Pop', base: 'light' },
  { id: 'dusk', label: 'Dusk', base: 'dark' }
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
 * Key foreground/background pairs for the Light and Dark base themes.
 * Checked in src/lib/theme.test.ts against WCAG AA thresholds.
 */
export const BASE_CONTRAST: Record<'light' | 'dark', readonly ContrastPair[]> = {
  light: [
    { name: 'text on canvas', fg: '#1d2433', bg: '#f3f5f8', minRatio: 4.5 },
    { name: 'muted on canvas', fg: '#5b6476', bg: '#f3f5f8', minRatio: 4.5 },
    { name: 'muted on bg-accent', fg: '#5b6476', bg: '#e9edf3', minRatio: 4.5 },
    { name: 'primary button text on brand', fg: '#ffffff', bg: '#566797', minRatio: 4.5 },
    { name: 'brand on brand-soft', fg: '#566797', bg: '#e7eaf4', minRatio: 4.5 },
    { name: 'accent on accent-soft', fg: '#556696', bg: '#e7eaf4', minRatio: 4.5 },
    { name: 'success on success-soft', fg: '#437560', bg: '#e7f1ec', minRatio: 4.5 },
    { name: 'danger on danger-soft', fg: '#a9474d', bg: '#f8e9ea', minRatio: 4.5 },
    { name: 'warn on warn-soft', fg: '#8b6326', bg: '#f7f0e2', minRatio: 4.5 },
    { name: 'info on info-soft', fg: '#486b88', bg: '#e9f0f5', minRatio: 4.5 },
    { name: 'blocked on blocked-soft', fg: '#715d88', bg: '#f0ebf5', minRatio: 4.5 },
    { name: 'stock on stock-soft', fg: '#77693a', bg: '#f3efdf', minRatio: 4.5 }
  ],
  dark: [
    { name: 'text on canvas', fg: '#f1f3ec', bg: '#111713', minRatio: 4.5 },
    { name: 'muted on canvas', fg: '#a7b0a6', bg: '#111713', minRatio: 4.5 },
    { name: 'muted on surface-2', fg: '#a7b0a6', bg: '#19221d', minRatio: 4.5 },
    { name: 'brand on brand-soft', fg: '#e3a45d', bg: '#34291d', minRatio: 4.5 },
    { name: 'accent on accent-soft', fg: '#cf8f4f', bg: '#34291d', minRatio: 4.5 },
    { name: 'success on success-soft', fg: '#8fcea8', bg: '#1c3527', minRatio: 4.5 },
    { name: 'danger on danger-soft', fg: '#ef9a8d', bg: '#3b211d', minRatio: 4.5 },
    { name: 'warn on warn-soft', fg: '#e3bd72', bg: '#352d1a', minRatio: 4.5 },
    { name: 'info on info-soft', fg: '#8bc1ad', bg: '#192d26', minRatio: 4.5 },
    { name: 'blocked on blocked-soft', fg: '#c4ab91', bg: '#302820', minRatio: 4.5 },
    { name: 'stock on stock-soft', fg: '#dfc47f', bg: '#332d1d', minRatio: 4.5 }
  ]
};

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
    { name: 'muted on bg-accent', fg: '#4d4d4d', bg: '#f4f0de', minRatio: 4.5 },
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
  ],
  dusk: [
    { name: 'text on canvas', fg: '#f6eefc', bg: '#1a1226', minRatio: 4.5 },
    { name: 'text on surface-2', fg: '#f6eefc', bg: '#241a33', minRatio: 4.5 },
    { name: 'text on surface-3', fg: '#f6eefc', bg: '#2e2242', minRatio: 4.5 },
    { name: 'muted on canvas', fg: '#c3b3d6', bg: '#1a1226', minRatio: 4.5 },
    { name: 'muted on surface-2', fg: '#c3b3d6', bg: '#241a33', minRatio: 4.5 },
    { name: 'muted on surface-3', fg: '#c3b3d6', bg: '#2e2242', minRatio: 4.5 },
    { name: 'primary button text on brand', fg: '#1a1226', bg: '#f2a65a', minRatio: 4.5 },
    { name: 'brand on canvas', fg: '#f2a65a', bg: '#1a1226', minRatio: 4.5 },
    { name: 'brand on surface-2', fg: '#f2a65a', bg: '#241a33', minRatio: 4.5 },
    { name: 'brand on brand-soft', fg: '#f2a65a', bg: '#3b2530', minRatio: 4.5 },
    { name: 'accent on canvas', fg: '#b79cff', bg: '#1a1226', minRatio: 4.5 },
    { name: 'accent on surface-2', fg: '#b79cff', bg: '#241a33', minRatio: 4.5 },
    { name: 'accent on accent-soft', fg: '#b79cff', bg: '#2d2148', minRatio: 4.5 },
    { name: 'success on success-soft', fg: '#7fe0b0', bg: '#193530', minRatio: 4.5 },
    { name: 'danger on danger-soft', fg: '#ff8a8a', bg: '#3f1f2b', minRatio: 4.5 },
    { name: 'warn on warn-soft', fg: '#f5c77a', bg: '#382a1e', minRatio: 4.5 },
    { name: 'info on info-soft', fg: '#8cc8ff', bg: '#1c2c46', minRatio: 4.5 },
    { name: 'blocked on blocked-soft', fg: '#d4b3ff', bg: '#302147', minRatio: 4.5 },
    { name: 'stock on stock-soft', fg: '#ebd384', bg: '#332b1c', minRatio: 4.5 }
  ]
};
