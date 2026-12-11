import { expect, expectNoSideScroll, gotoWithRetry, test } from './fixtures';

// Signed-out visitor checks: run against a local build with no login and no demo session.
test.describe('signed-out visitor regressions', () => {
  test('public profile /demo-shop: heading renders, no Alerts & profile button, no side scroll', async ({
    page,
    audit
  }) => {
    await gotoWithRetry(page, '/demo-shop');
    const heading = page.getByRole('heading', { level: 1 }).first();
    await expect(heading).toBeVisible();
    await expect(heading).not.toBeEmpty();

    // Signed-out visitors must never see the owner's "Alerts & profile" control.
    await expect(page.getByRole('link', { name: /Alerts & profile/i })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Alerts & profile/i })).toHaveCount(0);
    await expect(page.getByText(/Alerts & profile/i)).toHaveCount(0);

    await audit('visitor-demo-shop', { axe: false });
  });

  test('/deals: deal card tag link avoids the phone top-right corner with >= 44px hit area', async ({
    page,
    audit
  }) => {
    await gotoWithRetry(page, '/deals');
    await expect(page.getByRole('heading', { level: 1, name: /Deals/ })).toBeVisible();
    await audit('visitor-deals', { axe: false });

    const isPhone = (page.viewportSize()?.width ?? 0) <= 720;
    if (!isPhone) return;

    const cards = page.locator('li.deal-card');
    const total = await cards.count();
    expect(total, 'expected at least one deal card on /deals').toBeGreaterThan(0);

    const checkCount = Math.min(total, 15);
    for (let i = 0; i < checkCount; i += 1) {
      const card = cards.nth(i);
      const thumb = card.locator('.deal-thumb');
      await expect(thumb).toBeVisible();

      const cardBox = await card.boundingBox();
      const thumbBox = await thumb.boundingBox();
      expect(cardBox, `deal card #${i} bounding box`).not.toBeNull();
      expect(thumbBox, `deal card #${i} tag link bounding box`).not.toBeNull();
      if (!cardBox || !thumbBox) continue;

      expect(thumbBox.width, `deal card #${i} tag link width >= 44px`).toBeGreaterThanOrEqual(44);
      expect(thumbBox.height, `deal card #${i} tag link height >= 44px`).toBeGreaterThanOrEqual(44);

      const rightEdge = thumbBox.x + thumbBox.width;
      const cardMidX = cardBox.x + cardBox.width / 2;
      const cardTopThirdY = cardBox.y + cardBox.height / 3;
      const leftOfRightHalf = rightEdge <= cardMidX;
      const belowTopThird = thumbBox.y >= cardTopThirdY;
      expect(
        leftOfRightHalf || belowTopThird,
        `deal card #${i} tag link should not sit in the top-right corner`
      ).toBe(true);
    }

    await expectNoSideScroll(page);
  });

  test('landing page: theme button visible, no A$/RMB toggle in top bar, no side scroll', async ({
    page,
    audit
  }) => {
    await gotoWithRetry(page, '/');
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();

    const header = page.locator('header.topbar');
    await expect(header.getByRole('button', { name: /^Theme:/ })).toBeVisible();

    // Currency toggle moved into AccountMenu; never in the top bar.
    await expect(
      header.locator('.currency-toggle-btn, .currency-toggle-topbar, [aria-label="Display currency"]')
    ).toHaveCount(0);
    await expect(header.getByRole('button', { name: /\b(AUD|RMB)\b|A\$/i })).toHaveCount(0);

    await audit('visitor-landing', { axe: false });
  });

  test('/login: auth form uses method="post" so passwords never appear in the URL', async ({ page, audit }) => {
    await gotoWithRetry(page, '/login');
    await expect(page.getByRole('heading', { level: 1, name: 'Welcome back' })).toBeVisible();

    const form = page.locator('form.auth-form');
    await expect(form).toBeVisible();
    await expect(form).toHaveAttribute('method', /^post$/i);

    await audit('visitor-login', { axe: false });
  });
});
