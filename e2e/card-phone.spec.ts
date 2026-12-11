import type { Page } from '@playwright/test';

import { expect, expectNoSideScroll, gotoWithRetry, SAMPLE_STATE, test } from './fixtures';

// Phone (390px) regression checks for product cards, currency toggle, and theme menu.
// Uses the read-only sample session (SAMPLE_STATE); runs in CI / local runs with demo secrets.
test.use({ storageState: SAMPLE_STATE });

async function openFirstCategory(page: Page) {
  const section = page.locator('section.category-section').first();
  await expect(section).toBeVisible();
  const toggle = section.locator('button.category-toggle');
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') {
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  }
  const card = section.locator('article.product-card').first();
  await expect(card).toBeVisible();
  return card;
}

test.describe('phone card and header interactions (390px)', () => {
  test.beforeEach(async ({ page }) => {
    test.skip((page.viewportSize()?.width ?? 0) >= 720, 'Phone layout checks run at 390px');
  });

  test('tapping the price half expands and collapses a product card, with no comparison chips when collapsed', async ({
    page,
    audit
  }) => {
    await gotoWithRetry(page, '/');
    await expect(page.getByRole('heading', { level: 1, name: 'Your tracked prices' })).toBeVisible();
    await audit('card-phone-dashboard', { axe: false });

    const card = await openFirstCategory(page);
    const openBtn = card.locator('button.card-open');
    await expect(openBtn).toHaveAttribute('aria-expanded', 'false');

    // Collapsed phone cards do not show other-shop "+$" / "-$" comparison chips.
    await expect(card.locator('.shop-gap-chip')).toHaveCount(0);
    await expect(card.locator('.price-rail')).not.toContainText(/[+-]\$\d/);

    // Tap the price half to expand.
    await card.locator('.price-rail').click();
    await expect(openBtn).toHaveAttribute('aria-expanded', 'true');
    const chart = card.locator('.price-chart');
    await expect(chart).toBeVisible();

    // Tap the price half again to collapse.
    await card.locator('.price-rail').click();
    await expect(openBtn).toHaveAttribute('aria-expanded', 'false');
    await expect(chart).toBeHidden();
    await expectNoSideScroll(page);
  });

  test('Edit control is a >= 44px button left of card centre and below the name', async ({ page, audit }) => {
    // The sample dashboard is read-only (hides Edit), so /preview/cards exercises the same
    // ProductCard component with readOnly=false without needing real-account credentials.
    await gotoWithRetry(page, '/preview/cards');
    await expect(page.getByRole('heading', { level: 1, name: 'Examples' })).toBeVisible();
    await audit('card-phone-edit', { axe: false });

    const card = page.locator('main > .product-list-container article.product-card').first();
    await expect(card).toBeVisible();

    const editBtn = card.getByRole('button', { name: 'Edit' });
    await expect(editBtn).toBeVisible();
    await expect(editBtn).toHaveAttribute('aria-label', 'Edit');
    expect(await editBtn.evaluate((el) => el.tagName)).toBe('BUTTON');

    const name = card.locator('.product-name');
    await expect(name).toBeVisible();

    const cardBox = await card.boundingBox();
    const editBox = await editBtn.boundingBox();
    const nameBox = await name.boundingBox();
    expect(cardBox).not.toBeNull();
    expect(editBox).not.toBeNull();
    expect(nameBox).not.toBeNull();
    if (!cardBox || !editBox || !nameBox) return;

    expect(editBox.width, 'Edit button width >= 44px').toBeGreaterThanOrEqual(44);
    expect(editBox.height, 'Edit button height >= 44px').toBeGreaterThanOrEqual(44);
    expect(
      editBox.x + editBox.width / 2,
      'Edit button centre should sit left of card centre'
    ).toBeLessThan(cardBox.x + cardBox.width / 2);
    expect(
      editBox.y,
      'Edit button should sit below the product name'
    ).toBeGreaterThanOrEqual(nameBox.y + nameBox.height - 1);

    // Collapsed card shows no "+$" / "-$" comparison chips.
    await expect(card.locator('.shop-gap-chip')).toHaveCount(0);
    await expect(card.locator('.price-rail')).not.toContainText(/[+-]\$\d/);
  });

  test('account menu Currency AUD/~RMB converts prices to ≈ ¥, survives reload, and restores AUD', async ({
    page
  }) => {
    await gotoWithRetry(page, '/');
    await expect(page.getByRole('heading', { level: 1, name: 'Your tracked prices' })).toBeVisible();
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 25_000 });

    const accountBtn = page.getByRole('button', { name: 'Open account menu' });

    try {
      await accountBtn.click();
      const currencyGroup = page.getByRole('group', { name: 'Display currency' });
      await expect(currencyGroup).toBeVisible();

      const rmbBtn = currencyGroup.getByRole('button', { name: '~RMB', exact: true });
      const audBtn = currencyGroup.getByRole('button', { name: 'AUD', exact: true });
      await expect(audBtn).toBeVisible();
      await expect(rmbBtn).toBeVisible();

      await rmbBtn.click();
      await expect(rmbBtn).toHaveAttribute('aria-pressed', 'true');
      await page.keyboard.press('Escape');

      await openFirstCategory(page);
      const rmbPrice = page.locator('article.product-card .price').filter({ hasText: /≈\s*¥/ }).first();
      await expect(rmbPrice).toBeVisible();

      await page.reload();
      await expect(page.getByRole('heading', { level: 1, name: 'Your tracked prices' })).toBeVisible();
      await openFirstCategory(page);
      await expect(page.locator('article.product-card .price').filter({ hasText: /≈\s*¥/ }).first()).toBeVisible();
    } finally {
      if ((await accountBtn.getAttribute('aria-expanded')) !== 'true') {
        await accountBtn.click();
      }
      const audBtn = page.getByRole('group', { name: 'Display currency' }).getByRole('button', {
        name: 'AUD',
        exact: true
      });
      if (await audBtn.isVisible()) {
        await audBtn.click();
        await expect(audBtn).toHaveAttribute('aria-pressed', 'true');
      }
    }
  });

  test('theme button opens menu, Dark sets html[data-theme="dark"], then restores Auto', async ({ page }) => {
    await gotoWithRetry(page, '/');
    await expect(page.getByRole('heading', { level: 1, name: 'Your tracked prices' })).toBeVisible();
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 25_000 });

    const themeBtn = page.locator('header.topbar').getByRole('button', { name: /^Theme:/ });
    await expect(themeBtn).toBeVisible();

    try {
      await themeBtn.click();
      const menu = page.getByRole('menu', { name: 'Theme' });
      await expect(menu).toBeVisible();

      await menu.getByRole('menuitemradio', { name: 'Dark', exact: true }).click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    } finally {
      if ((await themeBtn.getAttribute('aria-expanded')) !== 'true') {
        await themeBtn.click();
      }
      const autoOption = page.getByRole('menu', { name: 'Theme' }).getByRole('menuitemradio', {
        name: 'Auto',
        exact: true
      });
      if (await autoOption.isVisible()) {
        await autoOption.click();
        await expect(page.locator('html')).toHaveAttribute('data-theme', 'system');
      }
    }
  });
});
