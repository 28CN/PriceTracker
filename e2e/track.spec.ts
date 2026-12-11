import { BLOCKED, expect, expectNoSideScroll, gotoWithRetry, test } from './fixtures';
import {
  PREFIX,
  addDisposableProduct,
  ensureStateFile,
  prepareSession,
  registerProduct,
  restoreAccount,
  SIGNED_STATE,
  undoProducts,
  unregisterProduct
} from './signed-helpers';

test.describe('track signed-out and layout', () => {
  test('signed-out visitor opening /track lands on /login with next preserving url', async ({
    browser
  }, testInfo) => {
    const baseURL = String(testInfo.project.use.baseURL);
    const context = await browser.newContext({
      baseURL,
      storageState: { cookies: [], origins: [] },
      reducedMotion: 'reduce'
    });
    await context.route(BLOCKED, (route) => route.abort());

    try {
      const page = await context.newPage();
      const targetUrl = 'https://www.kmart.com.au/product/ptbot-anon-43000002/';
      await gotoWithRetry(
        page,
        `/track?url=${encodeURIComponent(targetUrl)}&title=${encodeURIComponent('Anon Item | Kmart')}&from=ext`
      );

      await expect(page).toHaveURL(/\/login\?next=/);
      const current = new URL(page.url());
      const next = current.searchParams.get('next') ?? '';
      expect(next.startsWith('/track?')).toBe(true);
      const nextUrl = new URL(next, 'https://pt.invalid');
      expect(nextUrl.searchParams.get('url')).toBe(targetUrl);
      expect(nextUrl.searchParams.get('title')).toBe('Anon Item | Kmart');
      expect(nextUrl.searchParams.get('from')).toBe('ext');
    } finally {
      await context.close();
    }
  });

  test('picker preview has no horizontal scroll at 390px and passes accessibility checks', async ({
    page,
    audit
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoWithRetry(page, '/preview/track');
    await expect(page.getByRole('heading', { name: 'Track in PriceTracker' })).toBeVisible();
    await audit('track-preview-new', { axe: true });

    await page.getByRole('tab', { name: /Add to existing/ }).click();
    await expect(page.getByText('Suggested')).toBeVisible();
    await page.getByRole('button', { name: /Hot Wheels 5-Pack Cars/ }).click();
    await expect(page.getByText(/Already has a Kmart link/).first()).toBeVisible();
    await audit('track-preview-existing', { axe: true });
  });

  test('popup mode (from=ext) hides top bar and bottom nav with no horizontal scroll at 420px', async ({
    page,
    audit
  }) => {
    await gotoWithRetry(page, '/preview/track?from=ext');
    await expect(page.getByRole('heading', { name: 'Track in PriceTracker' })).toBeVisible();
    await expect(page.locator('header.topbar')).toBeHidden();
    await expect(page.locator('nav.main-nav-bottom')).toBeHidden();

    await page.setViewportSize({ width: 420, height: 640 });
    await expect(page.locator('header.topbar')).toBeHidden();
    await expect(page.locator('nav.main-nav-bottom')).toBeHidden();
    await expectNoSideScroll(page);
    await audit('track-preview-popup-ext', { axe: true });

    await page.getByRole('tab', { name: /Add to existing/ }).click();
    await expect(page.getByText('Suggested')).toBeVisible();
    await expectNoSideScroll(page);
  });
});

test.describe('track signed-in flows', () => {
  const user = process.env.E2E_USER;
  const password = process.env.E2E_PASSWORD;
  test.skip(
    !user || !password,
    'Needs E2E_USER and E2E_PASSWORD (a throwaway test account). Nothing is written without them.'
  );
  ensureStateFile();
  test.use({ storageState: SIGNED_STATE });
  test.describe.configure({ mode: 'serial', timeout: 120_000, retries: 0 });

  test.beforeAll(async ({ browser }, testInfo) => {
    test.setTimeout(120_000);
    await prepareSession(browser, String(testInfo.project.use.baseURL));
  });

  test.afterAll(async ({ browser }, testInfo) => {
    await restoreAccount(browser, String(testInfo.project.use.baseURL), { keepSession: true });
  });

  test('creates a new disposable product from /track, verifies it appears, and cleans up', async ({
    page
  }, testInfo) => {
    const tag = `${testInfo.project.name}-${Date.now().toString(36)}`;
    const productName = `${PREFIX}Track New ${tag}`;
    const productUrl = `https://www.kmart.com.au/product/ptbot-track-test-${tag}-43000000/`;
    let createdId: string | null = null;

    try {
      await gotoWithRetry(
        page,
        `/track?url=${encodeURIComponent(productUrl)}&title=${encodeURIComponent(`${productName} | Kmart Australia`)}&price=19.95`
      );

      await expect(page.getByRole('heading', { name: 'Track in PriceTracker' })).toBeVisible();
      await expect(page.getByText('$19.95')).toBeVisible();

      const nameInput = page.getByLabel('Product name');
      await expect(nameInput).toHaveValue(productName);

      const created = page.waitForResponse(
        (r) => new URL(r.url()).pathname === '/api/products' && r.request().method() === 'POST',
        { timeout: 30_000 }
      );
      await page.getByRole('button', { name: 'Save product' }).click();

      const response = await created;
      const body = (await response.json().catch(() => null)) as {
        ok?: boolean;
        productId?: string;
        error?: string;
      } | null;
      expect(response.ok(), `POST /api/products failed: ${body?.error ?? response.status()}`).toBe(
        true
      );
      expect(body?.productId).toBeTruthy();
      createdId = body!.productId!;
      registerProduct(createdId);

      await expect(page.getByRole('heading', { name: 'Saved to your list' })).toBeVisible();
      const openLink = page.getByRole('link', { name: 'Open my list' });
      await expect(openLink).toHaveAttribute('href', '/');

      await gotoWithRetry(page, '/');
      await expect(page.getByText(productName)).toBeVisible({ timeout: 20_000 });
    } finally {
      if (createdId) {
        await undoProducts(page.request, [createdId]);
        unregisterProduct(createdId);
      }
    }
  });

  test('attaches an Android-style shared URL to an existing disposable product via search', async ({
    page
  }, testInfo) => {
    const tag = `${testInfo.project.name}-${Date.now().toString(36)}`;
    const existingName = `${PREFIX}Track Attach ${tag}`;
    const initialUrl = `https://www.toymate.com.au/ptbot-track-base-${tag}-123456`;
    const sharedUrl = `https://www.kmart.com.au/product/ptbot-track-attach-${tag}-43000001/`;
    const shareText = `Bluey plush toy ${sharedUrl} via Chrome`;

    const existingId = await addDisposableProduct(page, existingName, initialUrl);

    try {
      await gotoWithRetry(page, `/track?text=${encodeURIComponent(shareText)}`);

      await expect(page.getByRole('heading', { name: 'Track in PriceTracker' })).toBeVisible();

      await page.getByRole('tab', { name: /Add to existing/ }).click();
      const search = page.getByRole('searchbox', { name: 'Search your list' });
      await expect(search).toBeVisible();
      await search.fill(existingName);

      const rowBtn = page.getByRole('button', { name: new RegExp(existingName) });
      await expect(rowBtn).toBeVisible();
      await rowBtn.click();

      const attached = page.waitForResponse(
        (r) => new URL(r.url()).pathname === '/api/links' && r.request().method() === 'POST',
        { timeout: 30_000 }
      );
      await page.getByRole('button', { name: `Add to ${existingName}` }).click();

      const response = await attached;
      const body = (await response.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;
      expect(response.ok(), `POST /api/links failed: ${body?.error ?? response.status()}`).toBe(
        true
      );
      expect(body?.ok).toBe(true);

      await expect(page.getByRole('heading', { name: 'Shop link added' })).toBeVisible();

      // Opening the same URL again should show Already tracked.
      await gotoWithRetry(page, `/track?url=${encodeURIComponent(sharedUrl)}`);
      await expect(page.getByRole('heading', { name: 'Already tracked' })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Open on my list' })).toHaveAttribute(
        'href',
        `/#p-${existingId}`
      );
    } finally {
      await undoProducts(page.request, [existingId]);
      unregisterProduct(existingId);
    }
  });

  test('has no horizontal scroll at 390px width in both picker modes', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const testUrl =
      'https://www.kmart.com.au/product/very-long-product-slug-for-mobile-width-testing-43000099/';
    await gotoWithRetry(
      page,
      `/track?url=${encodeURIComponent(testUrl)}&title=${encodeURIComponent('Super Long Product Name For Checking Mobile Layout Wrapping At 390px | Kmart Australia')}&price=49.00`
    );

    await expect(page.getByRole('heading', { name: 'Track in PriceTracker' })).toBeVisible();
    await expectNoSideScroll(page);

    await page.getByRole('tab', { name: /Add to existing/ }).click();
    await expectNoSideScroll(page);
  });
});
