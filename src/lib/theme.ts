export type BaseTheme = 'system' | 'light' | 'dark';
export type PaletteId = 'pop' | 'paper' | 'console' | 'bento';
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
  { id: 'pop', label: 'Pop', base: 'light' },
  { id: 'paper', label: 'Paper', base: 'light' },
  { id: 'console', label: 'Console', base: 'dark' },
  { id: 'bento', label: 'Bento', base: 'light' }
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
    { name: 'text on canvas', fg: '#182030', bg: '#eef2f7', minRatio: 4.5 },
    { name: 'text on surface-1', fg: '#182030', bg: '#f7f9fc', minRatio: 4.5 },
    { name: 'text on surface-2', fg: '#182030', bg: '#ffffff', minRatio: 4.5 },
    { name: 'muted on canvas', fg: '#556073', bg: '#eef2f7', minRatio: 4.5 },
    { name: 'muted on surface-1', fg: '#556073', bg: '#f7f9fc', minRatio: 4.5 },
    { name: 'muted on surface-2', fg: '#556073', bg: '#ffffff', minRatio: 4.5 },
    { name: 'muted on bg-accent', fg: '#556073', bg: '#e5ebf4', minRatio: 4.5 },
    { name: 'primary button text on brand', fg: '#ffffff', bg: '#566797', minRatio: 4.5 },
    { name: 'brand on canvas', fg: '#566797', bg: '#eef2f7', minRatio: 4.5 },
    { name: 'brand on brand-soft', fg: '#566797', bg: '#e6eaf5', minRatio: 4.5 },
    { name: 'accent on accent-soft', fg: '#556696', bg: '#e6eaf5', minRatio: 4.5 },
    { name: 'success on success-soft', fg: '#1f6b45', bg: '#e6f4ec', minRatio: 4.5 },
    { name: 'danger on danger-soft', fg: '#b42318', bg: '#fdecea', minRatio: 4.5 },
    { name: 'warn on warn-soft', fg: '#8a5607', bg: '#fcf1dc', minRatio: 4.5 },
    { name: 'info on info-soft', fg: '#1f5278', bg: '#e7f1f8', minRatio: 4.5 },
    { name: 'blocked on blocked-soft', fg: '#634b7d', bg: '#f1ecf7', minRatio: 4.5 },
    { name: 'stock on stock-soft', fg: '#6b5a1f', bg: '#f5f0dd', minRatio: 4.5 },
    { name: 'Eat pin badge text on brand', fg: '#ffffff', bg: '#566797', minRatio: 4.5 },
    { name: 'Eat price ink on price-bg', fg: '#1f6b45', bg: '#e6f4ec', minRatio: 4.5 },
    { name: 'Eat app pill ink on app-bg', fg: '#8a5607', bg: '#fcf1dc', minRatio: 4.5 },
    { name: 'Eat geo ink on geo-bg', fg: '#1f5278', bg: '#e7f1f8', minRatio: 4.5 }
  ],
  dark: [
    { name: 'text on canvas', fg: '#f1f4ed', bg: '#0e1410', minRatio: 4.5 },
    { name: 'text on surface-1', fg: '#f1f4ed', bg: '#141c17', minRatio: 4.5 },
    { name: 'text on surface-2', fg: '#f1f4ed', bg: '#1a241e', minRatio: 4.5 },
    { name: 'muted on canvas', fg: '#a6b0a6', bg: '#0e1410', minRatio: 4.5 },
    { name: 'muted on surface-1', fg: '#a6b0a6', bg: '#141c17', minRatio: 4.5 },
    { name: 'muted on surface-2', fg: '#a6b0a6', bg: '#1a241e', minRatio: 4.5 },
    { name: 'muted on bg-accent', fg: '#a6b0a6', bg: '#222e27', minRatio: 4.5 },
    { name: 'primary button text on brand', fg: '#111713', bg: '#e3a45d', minRatio: 4.5 },
    { name: 'brand on canvas', fg: '#e3a45d', bg: '#0e1410', minRatio: 4.5 },
    { name: 'brand on brand-soft', fg: '#e3a45d', bg: '#33281c', minRatio: 4.5 },
    { name: 'accent on accent-soft', fg: '#cf8f4f', bg: '#33281c', minRatio: 4.5 },
    { name: 'success on success-soft', fg: '#8fcea8', bg: '#1c3527', minRatio: 4.5 },
    { name: 'danger on danger-soft', fg: '#ef9a8d', bg: '#3b211d', minRatio: 4.5 },
    { name: 'warn on warn-soft', fg: '#e3bd72', bg: '#352d1a', minRatio: 4.5 },
    { name: 'info on info-soft', fg: '#8bc1ad', bg: '#192d26', minRatio: 4.5 },
    { name: 'blocked on blocked-soft', fg: '#c4ab91', bg: '#302820', minRatio: 4.5 },
    { name: 'stock on stock-soft', fg: '#dfc47f', bg: '#332d1d', minRatio: 4.5 },
    { name: 'Eat pin badge text on brand', fg: '#111713', bg: '#e3a45d', minRatio: 4.5 },
    { name: 'Eat brand accent on card', fg: '#e3a45d', bg: '#1a241e', minRatio: 4.5 }
  ]
};

/**
 * Key foreground/background pairs for the opt-in palettes.
 * Checked in src/lib/theme.test.ts against WCAG AA thresholds.
 */
export const PALETTE_CONTRAST: Record<PaletteId, readonly ContrastPair[]> = {
  pop: [
    { name: 'text on canvas', fg: '#111111', bg: '#fffdf5', minRatio: 4.5 },
    { name: 'text on surface-2', fg: '#111111', bg: '#ffffff', minRatio: 4.5 },
    { name: 'muted on canvas', fg: '#4d4d4d', bg: '#fffdf5', minRatio: 4.5 },
    { name: 'muted on surface-2', fg: '#4d4d4d', bg: '#ffffff', minRatio: 4.5 },
    { name: 'muted on bg-accent', fg: '#4d4d4d', bg: '#f4f0de', minRatio: 4.5 },
    { name: 'primary button text on electric yellow', fg: '#111111', bg: '#ffd400', minRatio: 4.5 },
    { name: 'white text on cobalt brand', fg: '#ffffff', bg: '#1f4fff', minRatio: 4.5 },
    { name: 'cobalt brand on canvas', fg: '#1f4fff', bg: '#fffdf5', minRatio: 4.5 },
    { name: 'cobalt brand on surface-2', fg: '#1f4fff', bg: '#ffffff', minRatio: 4.5 },
    { name: 'cobalt brand on brand-soft', fg: '#1f4fff', bg: '#fff2a6', minRatio: 4.5 },
    { name: 'hot pink accent on canvas', fg: '#c4006b', bg: '#fffdf5', minRatio: 4.5 },
    { name: 'hot pink accent on surface-2', fg: '#c4006b', bg: '#ffffff', minRatio: 4.5 },
    { name: 'hot pink accent on accent-soft', fg: '#c4006b', bg: '#fde6f2', minRatio: 4.5 },
    { name: 'Eat pin badge text on hot pink accent', fg: '#ffffff', bg: '#c4006b', minRatio: 4.5 },
    { name: 'success on success-soft', fg: '#0d6b3d', bg: '#e0f7eb', minRatio: 4.5 },
    { name: 'danger on danger-soft', fg: '#b81d18', bg: '#ffe6e5', minRatio: 4.5 },
    { name: 'warn on warn-soft', fg: '#7d4d00', bg: '#fff2cc', minRatio: 4.5 },
    { name: 'info on info-soft', fg: '#14499e', bg: '#e5efff', minRatio: 4.5 },
    { name: 'blocked on blocked-soft', fg: '#5d348a', bg: '#f1e6ff', minRatio: 4.5 },
    { name: 'stock on stock-soft', fg: '#695200', bg: '#f7f0cc', minRatio: 4.5 }
  ],
  paper: [
    { name: 'text on canvas', fg: '#1c1a17', bg: '#f1ece0', minRatio: 4.5 },
    { name: 'text on surface-2', fg: '#1c1a17', bg: '#faf6ec', minRatio: 4.5 },
    { name: 'muted on canvas', fg: '#524c42', bg: '#f1ece0', minRatio: 4.5 },
    { name: 'muted on surface-2', fg: '#524c42', bg: '#faf6ec', minRatio: 4.5 },
    { name: 'muted on bg-accent', fg: '#524c42', bg: '#e5decb', minRatio: 4.5 },
    { name: 'primary button text on oxblood brand', fg: '#ffffff', bg: '#8a1c1c', minRatio: 4.5 },
    { name: 'oxblood brand on canvas', fg: '#8a1c1c', bg: '#f1ece0', minRatio: 4.5 },
    { name: 'oxblood brand on surface-2', fg: '#8a1c1c', bg: '#faf6ec', minRatio: 4.5 },
    { name: 'oxblood brand on brand-soft', fg: '#8a1c1c', bg: '#f5e2de', minRatio: 4.5 },
    { name: 'slate accent on canvas', fg: '#24435c', bg: '#f1ece0', minRatio: 4.5 },
    { name: 'slate accent on surface-2', fg: '#24435c', bg: '#faf6ec', minRatio: 4.5 },
    { name: 'slate accent on accent-soft', fg: '#24435c', bg: '#e4ecf2', minRatio: 4.5 },
    { name: 'success on success-soft', fg: '#1f5c3a', bg: '#e3efe6', minRatio: 4.5 },
    { name: 'danger on danger-soft', fg: '#8a1c1c', bg: '#f5e2de', minRatio: 4.5 },
    { name: 'warn on warn-soft', fg: '#754708', bg: '#f4e9cf', minRatio: 4.5 },
    { name: 'info on info-soft', fg: '#24435c', bg: '#e4ecf2', minRatio: 4.5 },
    { name: 'blocked on blocked-soft', fg: '#593e69', bg: '#ede5f2', minRatio: 4.5 },
    { name: 'stock on stock-soft', fg: '#614f14', bg: '#efe8ce', minRatio: 4.5 },
    { name: 'rule hairline on canvas', fg: '#857c6c', bg: '#f1ece0', minRatio: 3.0 }
  ],
  console: [
    { name: 'text on canvas', fg: '#d6ffd9', bg: '#000000', minRatio: 4.5 },
    { name: 'text on surface-2', fg: '#d6ffd9', bg: '#050805', minRatio: 4.5 },
    { name: 'text on surface-3', fg: '#d6ffd9', bg: '#0c170f', minRatio: 4.5 },
    { name: 'muted on canvas', fg: '#7ec489', bg: '#000000', minRatio: 4.5 },
    { name: 'muted on surface-2', fg: '#7ec489', bg: '#050805', minRatio: 4.5 },
    { name: 'muted on surface-3', fg: '#7ec489', bg: '#0c170f', minRatio: 4.5 },
    { name: 'primary button text on phosphor green', fg: '#021208', bg: '#39ff88', minRatio: 4.5 },
    { name: 'phosphor brand on canvas', fg: '#39ff88', bg: '#000000', minRatio: 4.5 },
    { name: 'phosphor brand on surface-2', fg: '#39ff88', bg: '#050805', minRatio: 4.5 },
    { name: 'phosphor brand on brand-soft', fg: '#39ff88', bg: '#0a2614', minRatio: 4.5 },
    { name: 'amber accent on canvas', fg: '#ffc34d', bg: '#000000', minRatio: 4.5 },
    { name: 'amber accent on surface-2', fg: '#ffc34d', bg: '#050805', minRatio: 4.5 },
    { name: 'amber accent on accent-soft', fg: '#ffc34d', bg: '#261d06', minRatio: 4.5 },
    { name: 'success on success-soft', fg: '#39ff88', bg: '#0a2614', minRatio: 4.5 },
    { name: 'danger on canvas', fg: '#ff5d5d', bg: '#000000', minRatio: 4.5 },
    { name: 'danger on danger-soft', fg: '#ff5d5d', bg: '#2b0c0c', minRatio: 4.5 },
    { name: 'warn on warn-soft', fg: '#ffc34d', bg: '#261d06', minRatio: 4.5 },
    { name: 'info on info-soft', fg: '#5ce1ff', bg: '#09222b', minRatio: 4.5 },
    { name: 'blocked on blocked-soft', fg: '#cfa3ff', bg: '#1f1130', minRatio: 4.5 },
    { name: 'stock on stock-soft', fg: '#e8d468', bg: '#24210b', minRatio: 4.5 },
    { name: 'ui border on surface-2', fg: '#2b6e42', bg: '#050805', minRatio: 3.0 }
  ],
  bento: [
    { name: 'text on canvas', fg: '#1b1b2f', bg: '#fbf8f3', minRatio: 4.5 },
    { name: 'text on surface-2', fg: '#1b1b2f', bg: '#ffffff', minRatio: 4.5 },
    { name: 'text on mint tile', fg: '#1b1b2f', bg: '#d8f5e6', minRatio: 4.5 },
    { name: 'text on peach tile', fg: '#1b1b2f', bg: '#ffe3d1', minRatio: 4.5 },
    { name: 'text on sky tile', fg: '#1b1b2f', bg: '#d9ecff', minRatio: 4.5 },
    { name: 'text on butter tile', fg: '#1b1b2f', bg: '#fff2bf', minRatio: 4.5 },
    { name: 'text on lilac tile', fg: '#1b1b2f', bg: '#e6defd', minRatio: 4.5 },
    { name: 'muted on canvas', fg: '#4a4866', bg: '#fbf8f3', minRatio: 4.5 },
    { name: 'muted on surface-2', fg: '#4a4866', bg: '#ffffff', minRatio: 4.5 },
    { name: 'muted on mint tile', fg: '#4a4866', bg: '#d8f5e6', minRatio: 4.5 },
    { name: 'muted on peach tile', fg: '#4a4866', bg: '#ffe3d1', minRatio: 4.5 },
    { name: 'muted on sky tile', fg: '#4a4866', bg: '#d9ecff', minRatio: 4.5 },
    { name: 'muted on butter tile', fg: '#4a4866', bg: '#fff2bf', minRatio: 4.5 },
    { name: 'muted on lilac tile', fg: '#4a4866', bg: '#e6defd', minRatio: 4.5 },
    { name: 'primary button text on violet brand', fg: '#ffffff', bg: '#5b3df5', minRatio: 4.5 },
    { name: 'violet brand on canvas', fg: '#5b3df5', bg: '#fbf8f3', minRatio: 4.5 },
    { name: 'violet brand on surface-2', fg: '#5b3df5', bg: '#ffffff', minRatio: 4.5 },
    { name: 'violet brand on brand-soft', fg: '#5b3df5', bg: '#ede9ff', minRatio: 4.5 },
    { name: 'violet brand on lilac tile', fg: '#5b3df5', bg: '#e6defd', minRatio: 4.5 },
    { name: 'berry accent on canvas', fg: '#b5226a', bg: '#fbf8f3', minRatio: 4.5 },
    { name: 'berry accent on accent-soft', fg: '#b5226a', bg: '#fce6f1', minRatio: 4.5 },
    { name: 'success on success-soft', fg: '#116641', bg: '#d8f5e6', minRatio: 4.5 },
    { name: 'danger on danger-soft', fg: '#b81f38', bg: '#ffe2e7', minRatio: 4.5 },
    { name: 'warn on warn-soft', fg: '#7c4900', bg: '#fff0c4', minRatio: 4.5 },
    { name: 'Eat app pill warn on peach tile', fg: '#7c4900', bg: '#ffe3d1', minRatio: 4.5 },
    { name: 'Eat tomorrow warn on butter tile', fg: '#7c4900', bg: '#fff2bf', minRatio: 4.5 },
    { name: 'info on info-soft', fg: '#185094', bg: '#d9ecff', minRatio: 4.5 },
    { name: 'blocked on blocked-soft', fg: '#5b338a', bg: '#ede4ff', minRatio: 4.5 },
    { name: 'stock on stock-soft', fg: '#664f06', bg: '#f7eec9', minRatio: 4.5 }
  ]
};
