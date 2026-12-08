import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';

import { BLOCKED, expect, expectNoSideScroll, gotoWithRetry, test } from './fixtures';
import {
  PREFIX,
  addDisposableProduct,
  currentTheme,
  ensureStateFile,
  errorText,
  markPartnerLinkCreated,
  note,
  originals,
  pickTheme,
  prepareSession,
  restoreAccount,
  SIGNED_STATE,
  THEME_LABEL,
  undoProducts,
  unregisterProduct,
  type ThemeKey
} from './signed-helpers';

// Signed-in click-through on a throwaway account (docs/E2E.md). Run it with workers=1:
//   E2E_USER=… E2E_PASSWORD=… npx playwright test e2e/signed-clickthrough.spec.ts --project=desktop --workers=1
// One sign-in per run (the session is saved and reused, because /login is rate limited).
// Everything it creates is named `ptbot-test-…` and removed again; theme, currency,
// collection marks, saved trip, and Partner link are restored afterwards.

const user = process.env.E2E_USER;
const password = process.env.E2E_PASSWORD;
test.skip(
  !user || !password,
  'Needs E2E_USER and E2E_PASSWORD (a throwaway test account). Nothing is written without them.'
);
ensureStateFile();
test.use({ storageState: SIGNED_STATE });

const DISPOSABLE_NAME = `${PREFIX} Hot Wheels Case A Mix 2`;
// Use a real Toy shops domain so Plan my trip can list the disposable item.
const DISPOSABLE_URL = `https://www.toymate.com.au/${PREFIX}hot-wheels-case-a-mix-2`;

const VIEWPORTS = [
  { label: 'phone', width: 390, height: 844 },
  { label: 'desktop', width: 1280, height: 900 }
] as const;

const KEY_PAGES = [
  { path: '/', name: 'dashboard' },
  { path: '/watch', name: 'price watch' },
  { path: '/compare', name: 'compare' },
  { path: '/compare?view=trip', name: 'plan my trip' },
  { path: '/today', name: 'at a shop' },
  { path: '/fuel', name: 'perth fuel' },
  { path: '/collection', name: 'collection' },
  { path: '/account', name: 'account' }
] as const;

test.describe.configure({ mode: 'serial', timeout: 360_000, retries: 0 });

test.beforeAll(async ({ browser }, testInfo) => {
  if (testInfo.project.name !== 'desktop') return;
  test.setTimeout(120_000);
  await prepareSession(browser, String(testInfo.project.use.baseURL));
});

test.afterAll(async ({ browser }, testInfo) => {
  if (testInfo.project.name !== 'desktop') return;
  await restoreAccount(browser, String(testInfo.project.use.baseURL), { keepSession: true });
});

let problems: string[] = [];

test.beforeEach(async ({ page }, testInfo) => {
  problems = [];
  test.skip(
    testInfo.project.name !== 'desktop',
    'Signed-in click-through runs once, in the desktop project (it sets its own viewports)'
  );
  page.on('response', (response) => {
    const url = new URL(response.url());
    if (response.status() >= 500 && url.origin === new URL(page.url() || 'http://x').origin) {
      note('issue', 'server error', `${response.status()} ${url.pathname}`);
      problems.push(`HTTP ${response.status()} on ${url.pathname}`);
    }
  });
});

/** Runs one flow; a failure is recorded and the test continues so one broken control does not hide the rest. */
async function flow(where: string, run: () => Promise<void>) {
  try {
    await run();
    note('pass', where, 'ok');
  } catch (error) {
    const text = errorText(error);
    note('issue', where, text);
    problems.push(`${where}: ${text}`);
  }
}

function failIfProblems() {
  expect(problems, 'problems found in this test').toEqual([]);
}

async function ready(page: Page) {
  await page.waitForLoadState('load');
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 25_000 });
}

async function visit(page: Page, path: string) {
  await gotoWithRetry(page, path, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('h1').first()).toBeVisible({ timeout: 30_000 });
  await ready(page);
}

async function inViewport(locator: Locator, page: Page) {
  const box = await locator.boundingBox();
  const width = page.viewportSize()?.width ?? 0;
  expect(box, 'element has a box').not.toBeNull();
  expect(box!.x, 'left edge on screen').toBeGreaterThanOrEqual(-0.5);
  expect(box!.x + box!.width, 'right edge on screen').toBeLessThanOrEqual(width + 0.5);
}

async function openInfoTip(page: Page, name: string, opts: { closeByBlur?: boolean } = {}) {
  const trigger = page.getByRole('button', { name, exact: true }).first();
  await trigger.scrollIntoViewIfNeeded();
  await trigger.click();
  const bubble = trigger.locator('xpath=following-sibling::*[@role="tooltip"]');
  await expect(bubble).toBeVisible();
  await expect(bubble).not.toHaveText('');
  await inViewport(bubble, page);
  await expectNoSideScroll(page);
  if (opts.closeByBlur) {
    await trigger.blur();
  } else {
    await page.keyboard.press('Escape');
  }
}

async function waitForCurrencySave(page: Page) {
  return page
    .waitForResponse(
      (r) => new URL(r.url()).pathname === '/api/preferences/currency' && r.request().method() === 'PUT',
      { timeout: 15_000 }
    )
    .catch(() => null);
}

/** Expands a collapsed category section on the dashboard or Partner List view so its cards mount. */
async function expandCategory(page: Page, categoryName: string) {
  const section = page.locator(`section.category-section[data-category="${categoryName}"]`);
  await expect(section).toBeVisible({ timeout: 30_000 });
  const toggle = section.locator('button.category-toggle');
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') {
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  }
}

for (const vp of VIEWPORTS) {
  test.describe(`signed in · ${vp.label} ${vp.width}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });
    const at = (what: string, extra = '') => `${what} · ${vp.width}${extra}`;

    test(`#106 dashboard sort · ${vp.width}`, async ({ page }) => {
      await visit(page, '/');
      const sort = page.getByRole('group', { name: 'Sort' });
      if ((await sort.count()) === 0) {
        note('note', at('#106 sort'), 'not observed: no sort bar (the account has no tracked items)');
        test.skip(true, 'No tracked items on this account');
      }
      const modes = [
        { label: 'Default', key: null },
        { label: 'Biggest drop', key: 'dropPct' },
        { label: 'Lowest price vs usual', key: 'discountVsUsual' }
      ] as const;

      const overview = (await (await page.request.get('/api/overview')).json().catch(() => null)) as {
        productMetrics?: Record<string, Record<string, number | null>>;
      } | null;
      const metrics = overview?.productMetrics ?? {};

      await flow(at('#106 sort', ' control labelled'), async () => {
        await expect(sort).toBeVisible();
        for (const mode of modes) {
          await expect(sort.getByRole('button', { name: mode.label, exact: true })).toBeVisible();
        }
        await inViewport(sort, page);
        await openInfoTip(page, 'About sorting');
      });

      const counts = new Map<string, { cards: number; stale: number }>();
      for (const mode of modes) {
        await flow(at('#106 sort', ` ${mode.label}`), async () => {
          await sort.getByRole('button', { name: mode.label, exact: true }).click();
          await expect(sort.getByRole('button', { name: mode.label, exact: true })).toHaveAttribute(
            'aria-pressed',
            'true'
          );
          await expectNoSideScroll(page);
          counts.set(mode.label, {
            cards: await page.locator('article.product-card').count(),
            stale: await page.locator('article.product-card .price-last-seen').count()
          });
          if (mode.key) {
            const groups = await page.$$eval('[data-category]', (nodes) =>
              nodes.map((node) => ({
                category: (node as HTMLElement).dataset.category ?? '',
                ids: Array.from(node.querySelectorAll('article.product-card')).map((card) =>
                  card.id.replace(/^p-/, '')
                )
              }))
            );
            for (const group of groups) {
              const scores = group.ids
                .map((id) => metrics[id]?.[mode.key])
                .filter((v): v is number => typeof v === 'number');
              const sorted = [...scores].sort((a, b) => b - a);
              expect(scores, `${mode.label}: order inside "${group.category}"`).toEqual(sorted);
            }
          }
        });
      }

      await flow(at('#106 sort', ' stale items stay visible'), async () => {
        const seen = [...counts.values()];
        expect(new Set(seen.map((c) => c.cards)).size, 'card count is the same in every mode').toBeLessThanOrEqual(1);
        expect(
          new Set(seen.map((c) => c.stale)).size,
          'Last seen count is the same in every mode'
        ).toBeLessThanOrEqual(1);
        if (seen[0]?.stale) await expect(page.locator('article.product-card .price-last-seen').first()).toBeVisible();
        else note('note', at('#106 sort'), 'no stale price on the dashboard for this account');
      });

      await flow(at('#106 sort', ' keyboard'), async () => {
        const first = sort.getByRole('button', { name: 'Default', exact: true });
        const second = sort.getByRole('button', { name: 'Biggest drop', exact: true });
        await first.click();
        await first.focus();
        await page.keyboard.press('Tab');
        await expect(second).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(second).toHaveAttribute('aria-pressed', 'true');
        await page.keyboard.press('Tab');
        await expect(sort.getByRole('button', { name: 'Lowest price vs usual', exact: true })).toBeFocused();
        await page.keyboard.press('Space');
        await expect(sort.getByRole('button', { name: 'Lowest price vs usual', exact: true })).toHaveAttribute(
          'aria-pressed',
          'true'
        );
      });

      await flow(at('#106 sort', ' survives reload'), async () => {
        await page.reload({ waitUntil: 'domcontentloaded' });
        await ready(page);
        await expect(sort.getByRole('button', { name: 'Lowest price vs usual', exact: true })).toHaveAttribute(
          'aria-pressed',
          'true'
        );
        expect(await page.evaluate(() => localStorage.getItem('pt-sort'))).toBe('vs-usual');
        await expectNoSideScroll(page);
      });

      await flow(at('#106 sort', ' back to Default'), async () => {
        await sort.getByRole('button', { name: 'Default', exact: true }).click();
        await expect(sort.getByRole('button', { name: 'Default', exact: true })).toHaveAttribute(
          'aria-pressed',
          'true'
        );
      });
      failIfProblems();
    });

    test(`#100 compare per unit · ${vp.width}`, async ({ page }) => {
      await visit(page, '/compare');
      const by = page.getByRole('navigation', { name: 'Compare by' });
      if ((await by.count()) === 0) {
        note('note', at('#100 compare'), 'not observed: no Compare by switch (no shop group with items)');
        test.skip(true, 'No shop group with items');
      }
      await flow(at('#100 compare', ' Price | Per unit'), async () => {
        await expect(by.getByRole('link', { name: 'Price', exact: true })).toHaveAttribute('aria-current', 'page');
        await by.getByRole('link', { name: 'Per unit', exact: true }).click();
        await expect(page).toHaveURL(/by=unit/);
        await expect(by.getByRole('link', { name: 'Per unit', exact: true })).toHaveAttribute('aria-current', 'page');
        await ready(page);
        await expectNoSideScroll(page);
        await expect(page.getByRole('table').first()).toBeVisible();
        await by.getByRole('link', { name: 'Price', exact: true }).click();
        await expect(page).not.toHaveURL(/by=unit/);
        await expect(by.getByRole('link', { name: 'Price', exact: true })).toHaveAttribute('aria-current', 'page');
      });
      await flow(at('#100 compare', ' keyboard'), async () => {
        const unit = by.getByRole('link', { name: 'Per unit', exact: true });
        await unit.focus();
        await page.keyboard.press('Enter');
        await expect(page).toHaveURL(/by=unit/);
        await visit(page, '/compare');
      });
      failIfProblems();
    });

    test(`#101 at a shop and #103 perth fuel · ${vp.width}`, async ({ page }) => {
      await visit(page, '/');
      await flow(at('#101 /today', ' open from the account menu'), async () => {
        await page.getByRole('button', { name: 'Open account menu' }).click();
        await page.getByRole('link', { name: 'At a shop' }).click();
        await expect(page).toHaveURL(/\/today/);
        await expect(page.getByRole('heading', { level: 1, name: /At a shop/ })).toBeVisible();
        await ready(page);
        await expectNoSideScroll(page);
      });
      await flow(at('#101 /today', ' shop filter and stale prices'), async () => {
        await openInfoTip(page, 'About At a shop');
        const filter = page.getByRole('group', { name: 'Filter by shop' });
        const pills = filter.getByRole('button');
        if ((await pills.count()) === 0) {
          note('note', at('#101 /today'), 'not observed: nothing to show (no items below goal, buy now, restock or wanted)');
          return;
        }
        const count = await pills.count();
        if (count > 1) {
          await pills.nth(1).focus();
          await page.keyboard.press('Enter');
          await expect(pills.nth(1)).toHaveAttribute('aria-pressed', 'true');
          await pills.nth(0).click();
        }
        const stale = page.locator('.pocket-list').getByText(/Last seen/);
        if ((await stale.count()) > 0) await expect(stale.first()).toBeVisible();
        await expectNoSideScroll(page);
      });
      await flow(at('#103 /fuel', ' open from the account menu'), async () => {
        await page.getByRole('button', { name: 'Open account menu' }).click();
        await page.getByRole('link', { name: 'Perth fuel' }).click();
        await expect(page).toHaveURL(/\/fuel/);
        await expect(page.getByRole('heading', { level: 1, name: /Perth fuel/ })).toBeVisible();
        await ready(page);
        await expect(page.getByRole('alert').filter({ hasText: /Could not load/ })).toHaveCount(0);
        const verdict = page.getByRole('region', { name: 'Fill up verdict' });
        await expect(verdict).toBeVisible();
        await expect(verdict.getByRole('heading', { level: 2 })).not.toHaveText('');
        await openInfoTip(page, 'About Perth fuel');
        await expectNoSideScroll(page);
      });
      await flow(at('#103 /fuel', ' controls by keyboard'), async () => {
        const pills = page.getByRole('group', { name: 'Fuel type' }).getByRole('button');
        await expect(pills.first()).toBeVisible();
        await pills.first().focus();
        await expect(pills.first()).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(pills.nth(1)).toBeFocused();
        const tabs = page.getByRole('tablist', { name: 'Fuel price day' });
        if ((await tabs.count()) > 0) {
          const [firstTab] = await tabs.getByRole('tab').all();
          await firstTab.click();
          await expect(firstTab).toHaveAttribute('aria-selected', 'true');
        }
        await inViewport(page.getByRole('group', { name: 'Fuel type' }), page);
      });
      failIfProblems();
    });

    test(`#102 AUD and ~RMB · ${vp.width}`, async ({ page }) => {
      const before = originals().currency ?? 'AUD';
      const openAccountCurrency = async () => {
        const panel = page.locator('.account-menu-panel');
        if (!(await panel.isVisible().catch(() => false))) {
          await page.getByRole('button', { name: 'Open account menu' }).click();
          await expect(panel).toBeVisible();
        }
        return panel.locator('.account-menu-currency');
      };
      const closeAccountMenu = async () => {
        const panel = page.locator('.account-menu-panel');
        if (await panel.isVisible().catch(() => false)) {
          await page.keyboard.press('Escape');
          await expect(panel).toBeHidden();
        }
      };

      try {
        await visit(page, '/');
        await expect(page.locator('header.topbar .currency-toggle-btn, header.topbar .currency-toggle-topbar')).toHaveCount(0);
        const menuCurrency = await openAccountCurrency();
        if ((await menuCurrency.count()) === 0) {
          note('issue', at('#102 currency'), 'no AUD / ~RMB control in the account menu (no usable exchange rate, or hidden)');
          problems.push('no account menu currency toggle');
          failIfProblems();
          return;
        }
        await flow(at('#102 currency', ' account menu to ~RMB on the dashboard'), async () => {
          await expect(menuCurrency).toBeVisible();
          await inViewport(menuCurrency, page);
          const audBtn = menuCurrency.getByRole('button', { name: 'AUD', exact: true });
          const rmbBtn = menuCurrency.getByRole('button', { name: '~RMB', exact: true });
          if ((await rmbBtn.getAttribute('aria-pressed')) === 'true') {
            const savedAud = waitForCurrencySave(page);
            await audBtn.click();
            await savedAud;
          }
          await expect(audBtn).toHaveAttribute('aria-pressed', 'true');
          await expect(rmbBtn).toHaveAttribute('aria-pressed', 'false');

          const savedRmb = waitForCurrencySave(page);
          await rmbBtn.click();
          await savedRmb;
          await expect(rmbBtn).toHaveAttribute('aria-pressed', 'true');
          await expect(audBtn).toHaveAttribute('aria-pressed', 'false');
          await closeAccountMenu();

          // Assert visible card prices (never page-wide getByText, which hits hidden InfoTip bubbles).
          const cardPrices = page.locator('article.product-card .price-rail .price');
          if ((await cardPrices.count()) > 0) {
            await expect(cardPrices.first()).toBeVisible();
            await expect(cardPrices.first()).toHaveText(/≈\s*¥/);
          }
          await expectNoSideScroll(page);
        });

        await flow(at('#102 currency', ' ~RMB follows to /today and survives reload'), async () => {
          await visit(page, '/today');
          const todayMenu = await openAccountCurrency();
          await expect(todayMenu.getByRole('button', { name: '~RMB', exact: true })).toHaveAttribute('aria-pressed', 'true');
          await closeAccountMenu();
          const pocketPrices = page.locator('.pocket-list .pocket-price:not(.is-muted)');
          if ((await pocketPrices.count()) > 0) {
            await expect(pocketPrices.first()).toBeVisible();
            await expect(pocketPrices.first()).toHaveText(/≈\s*¥/);
          }
          await page.reload({ waitUntil: 'domcontentloaded' });
          await ready(page);
          const reloadedMenu = await openAccountCurrency();
          await expect(reloadedMenu.getByRole('button', { name: '~RMB', exact: true })).toHaveAttribute('aria-pressed', 'true');
          await closeAccountMenu();
          await expectNoSideScroll(page);
        });

        await flow(at('#102 currency', ' Account setting and back to AUD'), async () => {
          await visit(page, '/account');
          const section = page.locator('section#currency');
          await expect(section).toBeVisible();
          const audBtn = section.getByRole('button', { name: 'AUD', exact: true });
          const rmbBtn = section.getByRole('button', { name: '~RMB', exact: true });
          await expect(rmbBtn).toHaveAttribute('aria-pressed', 'true');
          await expect(audBtn).toHaveAttribute('aria-pressed', 'false');

          const savedAud = waitForCurrencySave(page);
          await audBtn.click();
          await savedAud;
          await expect(audBtn).toHaveAttribute('aria-pressed', 'true');
          await expect(rmbBtn).toHaveAttribute('aria-pressed', 'false');
          const afterMenu = await openAccountCurrency();
          await expect(afterMenu.getByRole('button', { name: 'AUD', exact: true })).toHaveAttribute('aria-pressed', 'true');
          await closeAccountMenu();
          await openInfoTip(page, 'About exchange rate');

          // Back on the dashboard, visible card prices are AUD again (not RMB).
          await visit(page, '/');
          const dashMenu = await openAccountCurrency();
          await expect(dashMenu.getByRole('button', { name: 'AUD', exact: true })).toHaveAttribute('aria-pressed', 'true');
          await closeAccountMenu();
          const cardPrices = page.locator('article.product-card .price-rail .price');
          if ((await cardPrices.count()) > 0) {
            await expect(cardPrices.first()).toBeVisible();
            await expect(cardPrices.filter({ hasText: /≈\s*¥/ })).toHaveCount(0);
            await expect(cardPrices.first()).toHaveText(/\$/);
          }
        });
      } finally {
        await flow(at('#102 currency', ' restore'), async () => {
          await visit(page, '/account');
          const section = page.locator('section#currency');
          const want = before === 'RMB' ? '~RMB' : 'AUD';
          const btn = section.getByRole('button', { name: want, exact: true });
          if ((await btn.getAttribute('aria-pressed')) !== 'true') {
            const saved = waitForCurrencySave(page);
            await btn.click();
            await saved;
          }
          await expect(btn).toHaveAttribute('aria-pressed', 'true');
        });
      }
      failIfProblems();
    });

    test(`#108 woolworths half-price hint · ${vp.width}`, async ({ page }) => {
      await visit(page, '/watch');
      const hints = page.locator('.watch-ww-hint');
      const count = await hints.count();
      if (count === 0) {
        note('note', at('#108 Woolworths hint'), 'not observed — no qualifying data');
        return;
      }
      await flow(at('#108 Woolworths hint', ` ${count} chip(s)`), async () => {
        const first = hints.first();
        await first.scrollIntoViewIfNeeded();
        await expect(first.locator('.watch-tag')).toContainText(/Half price/);
        await inViewport(first, page);
        await openInfoTip(page, 'About Woolworths half-price cycle');
        const clipped = await hints.evaluateAll(
          (nodes) =>
            nodes.filter(
              (node) => node.scrollWidth > node.clientWidth + 1 || node.getBoundingClientRect().right > window.innerWidth
            ).length
        );
        expect(clipped, 'chips that overflow their row').toBe(0);
      });
      failIfProblems();
    });

    test(`#107 collection · #104 plan my trip · #105 partner view · ${vp.width}`, async ({ page, browser }, testInfo) => {
      const baseURL = String(testInfo.project.use.baseURL);
      let productId = '';
      const started = Date.now();
      let tripSaved = false;
      let partnerOn = false;
      let partnerPath = '';
      try {
        await flow(at('#107 add disposable item'), async () => {
          productId = await addDisposableProduct(page, DISPOSABLE_NAME, `${DISPOSABLE_URL}-${vp.width}`);
        });
        if (!productId) {
          failIfProblems();
          return;
        }

        // Before marking Owned or Wanted, do not assume a brand group exists on /collection
        // and never look up dashboard card ids (#p-<uuid>) on the Collection page.
        await flow(at('#107 collection', ' unmarked item is absent before marking'), async () => {
          await visit(page, '/collection');
          await expect(page.getByRole('heading', { level: 1, name: /^Collection/ })).toBeVisible();
          await expect(page.locator('main a.watch-item-name', { hasText: DISPOSABLE_NAME })).toHaveCount(0);
          await expectNoSideScroll(page);
        });

        await flow(at('#107 collection', ' mark Wanted on dashboard and tap suggestion chip'), async () => {
          await visit(page, '/');
          await expandCategory(page, PREFIX);
          const card = page.locator(`#p-${productId}`);
          await expect(card).toBeVisible({ timeout: 30_000 });
          await card.locator('button.card-open').click();

          const group = page.getByRole('group', { name: `Collection status for ${DISPOSABLE_NAME}` });
          await expect(group).toBeVisible();

          const wantedSaved = page.waitForResponse(
            (r) => new URL(r.url()).pathname === '/api/collection' && r.request().method() === 'PUT',
            { timeout: 20_000 }
          );
          await group.getByRole('button', { name: 'Wanted', exact: true }).click();
          const wantedRes = await wantedSaved;
          expect(wantedRes.ok(), 'PUT /api/collection for Wanted succeeded').toBe(true);
          await expect(group.getByRole('button', { name: 'Wanted', exact: true })).toHaveAttribute(
            'aria-pressed',
            'true'
          );

          const field = page.getByLabel('Case or wave');
          await expect(field).toBeVisible();
          await expect(field).toHaveValue('');
          const chip = page.getByRole('button', { name: /^Use suggestion/ });
          await expect(chip).toBeVisible();
          await expect(chip).toContainText('Case A');
          await inViewport(chip, page);

          let writes = 0;
          const onRequest = (request: import('@playwright/test').Request) => {
            if (new URL(request.url()).pathname === '/api/collection' && request.method() !== 'GET') writes += 1;
          };
          page.on('request', onRequest);
          try {
            await chip.click();
            await expect(field).toHaveValue(/Case A/);
            await page.waitForTimeout(1000);
            expect(writes, 'requests sent by tapping the chip alone').toBe(0);

            const noteSaved = page.waitForResponse(
              (r) => new URL(r.url()).pathname === '/api/collection' && r.request().method() === 'PUT',
              { timeout: 20_000 }
            );
            await field.focus({ timeout: 20_000 });
            await page.keyboard.press('Enter');
            const noteRes = await noteSaved;
            expect(noteRes.ok(), 'PUT /api/collection for note succeeded').toBe(true);
            await expect(page.locator('.collection-saved').first()).toBeVisible();
            expect(writes, 'saves once editing finishes').toBeGreaterThan(0);

            await openInfoTip(page, 'About case and wave suggestions', { closeByBlur: true }).catch(() => undefined);
          } finally {
            page.off('request', onRequest);
          }
          await expectNoSideScroll(page);
        });

        await flow(at('#107 collection', ' appears under Wanted brand and case group'), async () => {
          await visit(page, '/collection');
          const wantedSection = page.locator('section#wanted');
          await expect(wantedSection).toBeVisible();
          const brandGroup = wantedSection
            .locator('.watch-calendar-week')
            .filter({ has: page.getByRole('heading', { level: 3, name: 'Hot Wheels', exact: true }) });
          await expect(brandGroup).toHaveCount(1);
          const itemRow = brandGroup
            .locator('li.watch-row')
            .filter({ has: page.locator(`a.watch-item-name[href="/#p-${productId}"]`, { hasText: DISPOSABLE_NAME }) });
          await expect(itemRow).toBeVisible();
          await expect(brandGroup.locator('.collection-case-label', { hasText: /Case A/ })).toBeVisible();
          await expectNoSideScroll(page);
        });

        await flow(at('#104 plan my trip', ' pick, save, open'), async () => {
          const runs = (await (await page.request.get('/api/trip-run?group=toys')).json().catch(() => null)) as {
            runs?: Array<{ items: unknown[] }>;
          } | null;
          if ((runs?.runs?.length ?? 0) > 0) {
            note('note', at('#104 plan my trip'), 'skipped: the account already has a saved Toy shops trip; saving would replace it');
            return;
          }
          await visit(page, '/compare?group=toys&view=trip');
          await page.getByRole('button', { name: 'Pick items' }).click();
          const row = page.locator('label.trip-pick-row').filter({ hasText: DISPOSABLE_NAME });
          await expect(row).toBeVisible();
          await row.getByRole('checkbox').check();
          await expectNoSideScroll(page);
          await page.getByRole('button', { name: 'Save trip' }).click();
          tripSaved = true;
          await expect(page.getByRole('button', { name: /^This trip \(1\)/ })).toBeVisible();
          await expect(page.locator('.trip-plan').getByText(DISPOSABLE_NAME).first()).toBeVisible();
          await expectNoSideScroll(page);
          await page.reload({ waitUntil: 'domcontentloaded' });
          await ready(page);
          await expect(page.getByRole('button', { name: /^This trip \(1\)/ })).toBeVisible();
        });

        await flow(at('#105 partner view', ' create link, open fresh, check'), async () => {
          await visit(page, '/account');
          const section = page.locator('section#partner-link');
          await expect(section).toBeVisible();
          await expect(section.getByText('Checking link…')).toHaveCount(0, { timeout: 20_000 });
          const rotate = section.getByRole('button', { name: 'New link', exact: true });
          const create = section.getByRole('button', { name: 'Create link', exact: true });
          const created = page.waitForResponse(
            (r) => new URL(r.url()).pathname === '/api/account/share-link' && r.request().method() === 'POST',
            { timeout: 20_000 }
          );
          if ((await rotate.count()) > 0) {
            note('note', at('#105 partner view'), 'a Partner link was already on; replaced with a fresh one and turned off afterwards');
            await rotate.click();
          } else {
            await create.click();
          }
          const createRes = await created;
          expect(createRes.ok(), 'POST /api/account/share-link succeeded').toBe(true);
          partnerOn = true;
          markPartnerLinkCreated(true);

          const input = section.getByRole('textbox', { name: 'Partner link' });
          await expect(input).toBeVisible();
          const href = await input.inputValue();
          partnerPath = new URL(href, baseURL).pathname;
          expect(partnerPath).toMatch(/^\/s\/[^/]+$/);
          await expectNoSideScroll(page);

          const anon = await browser.newContext({
            baseURL,
            viewport: { width: vp.width, height: vp.height },
            reducedMotion: 'reduce'
          });
          await anon.route(BLOCKED, (route) => route.abort());
          try {
            const view = await anon.newPage();
            const bad: string[] = [];
            view.on('response', (response) => {
              const url = new URL(response.url());
              if (
                response.status() >= 400 &&
                url.origin === new URL(baseURL).origin &&
                !/favicon/.test(url.pathname)
              ) {
                bad.push(`${response.status()} ${url.pathname}`);
              }
            });
            await gotoWithRetry(view, partnerPath, { waitUntil: 'domcontentloaded' });
            await expect(view.getByRole('navigation', { name: 'Shared views' })).toBeVisible({ timeout: 30_000 });
            await view.waitForLoadState('load');
            await expect(view.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 25_000 });
            await expandCategory(view, PREFIX);
            await expect(view.getByText(DISPOSABLE_NAME).first()).toBeVisible();
            await view.locator('img').evaluateAll((imgs) =>
              imgs.forEach((img) => {
                (img as HTMLImageElement).loading = 'eager';
              })
            );
            await view.waitForTimeout(1500);
            const images = await view.locator('img').evaluateAll((imgs) =>
              imgs.map((img) => ({
                ok: (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth > 0,
                src: (img as HTMLImageElement).currentSrc.slice(0, 120)
              }))
            );
            const broken = images.filter((img) => !img.ok);
            expect(broken, 'thumbnails that did not load').toEqual([]);
            if (images.length === 0) {
              note('note', at('#105 partner view'), 'no thumbnail images on the shared list (items use the placeholder)');
            }
            await expectNoSideScroll(view);
            const sharedNav = view.getByRole('navigation', { name: 'Shared views' });
            await expect(sharedNav.getByRole('link', { name: /^List\b/ })).toHaveAttribute('aria-current', 'page');

            for (const [tabPattern, expectText] of [
              [/^This trip\b/, tripSaved ? DISPOSABLE_NAME : null],
              [/^Wanted\b/, DISPOSABLE_NAME]
            ] as const) {
              const tabLink = sharedNav.getByRole('link', { name: tabPattern });
              await tabLink.click({ timeout: 20_000 });
              await expect(tabLink).toHaveAttribute('aria-current', 'page');
              await view.waitForLoadState('load');
              if (expectText) await expect(view.getByText(expectText).first()).toBeVisible();
              await expectNoSideScroll(view);
            }
            await sharedNav.getByRole('link', { name: /^List\b/ }).click({ timeout: 20_000 });
            expect(bad, 'failed requests on the shared view (thumbnails 404, etc.)').toEqual([]);

            for (const theme of ['light', 'dark', 'pop'] as const) {
              await view.evaluate((id) => localStorage.setItem('pricetracker.theme', id), theme);
              await view.reload({ waitUntil: 'load' });
              await expect(view.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 25_000 });
              await expectNoSideScroll(view);
              const { violations } = await new AxeBuilder({ page: view }).withTags(['wcag2a', 'wcag2aa']).analyze();
              const blocking = violations
                .filter((v) => v.impact === 'serious' || v.impact === 'critical')
                .map((v) => `${v.id}: ${v.nodes[0]?.target.join(' ')}`);
              expect(blocking, `partner view axe (${theme})`).toEqual([]);
            }
          } finally {
            await anon.close();
          }
        });

        await flow(at('#105 partner view', ' turn the link off and verify revoked'), async () => {
          if (!partnerOn) return;
          await visit(page, '/account');
          const section = page.locator('section#partner-link');
          await expect(section.getByText('Checking link…')).toHaveCount(0, { timeout: 20_000 });

          // PartnerLinkSection confirms via window.confirm('Turn off this link?…').
          const dialogMessage = new Promise<string>((resolve) => {
            page.once('dialog', async (dialog) => {
              const msg = dialog.message();
              await dialog.accept();
              resolve(msg);
            });
          });
          const revoked = page.waitForResponse(
            (r) => new URL(r.url()).pathname === '/api/account/share-link' && r.request().method() === 'DELETE',
            { timeout: 20_000 }
          );
          await section.getByRole('button', { name: 'Turn off', exact: true }).click();
          expect(await dialogMessage, 'confirm dialog prompt').toMatch(/Turn off this link/i);
          const revokeRes = await revoked;
          expect(revokeRes.ok(), 'DELETE /api/account/share-link succeeded').toBe(true);
          await expect(section.getByRole('button', { name: 'Create link', exact: true })).toBeVisible();
          await expect(section.getByRole('button', { name: 'Turn off', exact: true })).toHaveCount(0);

          // Confirm the link is truly off in the API, after reload, and on the old /s/<token> URL.
          const statusRes = await page.request.get('/api/account/share-link');
          expect(statusRes.ok()).toBe(true);
          const statusBody = (await statusRes.json().catch(() => null)) as { active?: boolean } | null;
          expect(statusBody?.active, 'share-link API reports inactive').toBe(false);

          await page.reload({ waitUntil: 'domcontentloaded' });
          await ready(page);
          await expect(section.getByText('Checking link…')).toHaveCount(0, { timeout: 20_000 });
          await expect(section.getByRole('button', { name: 'Create link', exact: true })).toBeVisible();

          if (partnerPath) {
            const anonCheck = await browser.newContext({ baseURL, reducedMotion: 'reduce' });
            try {
              const oldLinkRes = await anonCheck.request.get(partnerPath);
              expect(oldLinkRes.status(), 'revoked partner link returns 404').toBe(404);
            } finally {
              await anonCheck.close();
            }
          }

          partnerOn = false;
          markPartnerLinkCreated(false);
        });
      } finally {
        // Clean up even when a flow above failed.
        await flow(at('cleanup', ' partner link'), async () => {
          if (!partnerOn) return;
          const res = await page.request.delete('/api/account/share-link');
          expect(res.ok(), 'cleanup DELETE /api/account/share-link').toBe(true);
          partnerOn = false;
          markPartnerLinkCreated(false);
        });
        await flow(at('cleanup', ' trip'), async () => {
          if (!tripSaved) return;
          const res = await page.request.delete('/api/trip-run?group=toys');
          expect(res.ok(), 'cleanup DELETE /api/trip-run').toBe(true);
        });
        await flow(at('cleanup', ' collection mark'), async () => {
          if (!productId) return;
          await page.request.delete(`/api/collection?productId=${encodeURIComponent(productId)}`).catch(() => null);
        });
        await flow(at('cleanup', ' disposable item'), async () => {
          if (!productId) return;
          const minutes = (Date.now() - started) / 60_000;
          const { removed, kept } = await undoProducts(page.request, [productId]);
          if (removed.includes(productId)) unregisterProduct(productId);
          expect(kept, `item could not be removed (${minutes.toFixed(1)} min after it was added)`).toEqual([]);
        });
      }
      failIfProblems();
    });

    test(`themes: key pages light, dark and pop · ${vp.width}`, async ({ page, audit }) => {
      const before = (originals().theme ?? 'system') as ThemeKey;
      try {
        await visit(page, '/');
        for (const theme of ['light', 'dark', 'pop'] as const) {
          await flow(at('theme', ` pick ${THEME_LABEL[theme]}`), async () => {
            await pickTheme(page, theme);
          });
          for (const target of KEY_PAGES) {
            await flow(at(`${target.name} (${target.path})`, ` ${theme}`), async () => {
              await visit(page, target.path);
              const seen = await currentTheme(page);
              expect(seen, 'theme still applied after navigation').toBe(theme);
              await audit(`${target.name.replace(/\W+/g, '-')}-${theme}-${vp.width}`, { axe: true });
            });
          }
        }
      } catch (error) {
        const text = errorText(error);
        problems.push(text);
        note('issue', at('themes'), text);
      } finally {
        await flow(at('theme', ' restore'), async () => {
          await visit(page, '/');
          if ((await currentTheme(page)) !== before) await pickTheme(page, before);
        });
      }
      failIfProblems();
    });
  });
}
