import { expect, test, THEMES, SAMPLE_STATE, type Theme } from './fixtures';

// The sample list is read-only, so everything here only looks.
test.use({ storageState: SAMPLE_STATE });

const PAGES = [
  { name: 'dashboard', path: '/', ready: (p) => p.getByRole('heading', { level: 1, name: 'Your tracked prices' }) },
  { name: 'watch', path: '/watch', ready: (p) => p.getByRole('heading', { level: 1, name: /Price watch/ }) },
  { name: 'compare', path: '/compare', ready: (p) => p.getByRole('heading', { level: 1, name: /Compare shops/ }) },
  { name: 'plan my trip', path: '/compare?view=trip', ready: (p) => p.getByRole('link', { name: 'Plan my trip' }) }
] satisfies { name: string; path: string; ready: (p: import('@playwright/test').Page) => import('@playwright/test').Locator }[];

for (const theme of THEMES) {
  test.describe(`sample list · ${theme}`, () => {
    test.use({ theme: theme as Theme });

    for (const { name, path, ready } of PAGES) {
      test(name, async ({ page, audit }) => {
        await page.goto(path);
        await expect(ready(page).first()).toBeVisible();
        await audit(`${name}-${theme}`);
      });
    }
  });
}

test.describe('sample list details', () => {
  test.use({ theme: 'light' });

  test('navigation: bottom bar on a phone, top bar on a desktop', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Your tracked prices' })).toBeVisible();
    const phone = (page.viewportSize()?.width ?? 0) < 700;
    const bottom = page.locator('nav.main-nav-bottom');
    const top = page.locator('nav.main-nav-top');
    await expect(phone ? bottom : top).toBeVisible();
    await expect(phone ? top : bottom).toBeHidden();
    const links = (phone ? bottom : top).getByRole('link');
    await expect(links.first()).toBeVisible();
    expect(await links.count()).toBeGreaterThanOrEqual(4);
    await expect((phone ? bottom : top).locator('[aria-current="page"]')).toHaveCount(1);
  });

  test('dashboard: a card opens and shows its price chart', async ({ page, audit }) => {
    await page.goto('/');
    await expect(page.locator('header.topbar .currency-toggle-btn, header.topbar .currency-toggle-topbar')).toHaveCount(0);
    const card = page.locator('article.product-card').first();
    await expect(card.locator('.shop-gap-chip')).toHaveCount(0);
    await card.locator('button.card-open').click();
    await expect(card.locator('button.card-open')).toHaveAttribute('aria-expanded', 'true');
    const wide = (page.viewportSize()?.width ?? 0) >= 1200;
    const chart = wide ? page.locator('aside.detail-panel figure.price-chart') : card.locator('figure.price-chart');
    await expect(chart).toBeVisible();
    await expect(chart.locator('.pc-canvas').first()).toBeVisible();
    await audit('dashboard-expanded', { axe: true });

    // Tapping the price half collapses the card again, and tapping it again re-expands it.
    await card.locator('.price-rail').click();
    await expect(card.locator('button.card-open')).toHaveAttribute('aria-expanded', 'false');
    await card.locator('.price-rail').click();
    await expect(card.locator('button.card-open')).toHaveAttribute('aria-expanded', 'true');
  });

  test('dashboard: the detail panel opens beside the list and closes', async ({ page }) => {
    test.skip((page.viewportSize()?.width ?? 0) < 1200, 'The side panel only exists on wide screens');
    await page.goto('/');
    await page.locator('article.product-card button.card-open').first().click();
    const panel = page.locator('aside.detail-panel');
    await expect(panel).toBeVisible();
    await panel.getByRole('button', { name: 'Close details' }).click();
    await expect(panel).toBeHidden();
  });

  test('watch: Price lately, Sale calendar and Buy now rows', async ({ page }) => {
    await page.goto('/watch');
    await page.locator('details.watch-all > summary').click();
    // Under 720px the table is swapped for a list with no columns, so only check it there.
    if ((page.viewportSize()?.width ?? 0) >= 720) await expect(page.getByRole('columnheader', { name: /Price lately/ })).toBeVisible();
    else await expect(page.locator('.watch-all-list')).toBeVisible();
    await expect(page.locator('section#calendar').getByRole('heading', { name: 'Sale calendar' })).toBeVisible();
    const buy = page.locator('section#buy');
    await expect(buy.getByRole('heading', { name: 'Buy now' })).toBeVisible();
    expect(await buy.locator('li.watch-row').count()).toBeGreaterThan(0);
  });

  test('chart: the Buy now or Wait pill shows on an expanded item', async ({ page }) => {
    test.skip((page.viewportSize()?.width ?? 0) < 1200, 'Checked once, in the side panel');
    await page.goto('/watch');
    const name = (await page.locator('section#buy a.watch-item-name').first().innerText()).trim();
    await page.goto('/');
    const card = page.locator('article.product-card').filter({ has: page.locator('.product-name', { hasText: name }) });
    await card.locator('button.card-open').click();
    const pill = page.locator('aside.detail-panel .price-chart-head .verdict-pill').filter({ hasText: /^(Buy now|Wait)$/ });
    await expect(pill).toBeVisible();
  });

  test('compare: Plan my trip tab lists a shop at a time', async ({ page }) => {
    await page.goto('/compare');
    await expect(page.getByRole('table').first()).toBeVisible();
    await page.getByRole('link', { name: 'Plan my trip' }).click();
    await expect(page).toHaveURL(/view=trip/);
    await expect(page.getByRole('link', { name: 'Plan my trip' })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible();
  });
});
