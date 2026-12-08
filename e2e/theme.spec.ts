import { expect, test, THEMES } from './fixtures';

// No saved theme to start with: the picker is the only thing that sets it.
const LABELS = { system: 'Auto', light: 'Light', dark: 'Dark', pop: 'Pop', paper: 'Paper', console: 'Console', bento: 'Bento' };
const PALETTES = ['pop', 'paper', 'console', 'bento'];

for (const id of THEMES) {
  test(`theme picker: ${id} sticks after a reload`, async ({ page, audit }) => {
    await page.goto('/login');
    const html = page.locator('html');
    await page.locator('button.theme-picker-trigger').click();
    await page.getByRole('menuitemradio', { name: LABELS[id] }).click();

    const check = async () => {
      await expect(page.locator('button.theme-picker-trigger')).toHaveAttribute('aria-label', `Theme: ${LABELS[id]}`);
      if (PALETTES.includes(id)) await expect(html).toHaveAttribute('data-palette', id);
      else await expect(html).not.toHaveAttribute('data-palette', /.+/);
      if (id !== 'system') expect(await page.evaluate(() => localStorage.getItem('pricetracker.theme'))).toBe(id);
    };
    await check();
    await page.reload();
    await check();
    await audit(`theme-${id}`, { axe: false });
  });
}
