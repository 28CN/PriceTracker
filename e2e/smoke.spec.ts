import type { Page } from '@playwright/test';

import { expect, expectNoSideScroll, gotoWithRetry, SAMPLE_STATE, test } from './fixtures';
import { ensureStateFile, prepareSession, SIGNED_STATE } from './signed-helpers';

// Regression smoke for signed-in pages: catches blank/crashed renders (like a
// Server Component calling a client hook) before they can ship unnoticed.
// The demo suite runs in CI without any secrets; the real-account suite skips
// unless E2E_USER and E2E_PASSWORD are set.

const SIGNED_IN_PAGES = [
  { path: '/', heading: /^Your tracked prices/ },
  { path: '/watch', heading: /^Price watch/ },
  { path: '/collection', heading: /^Collection/ },
  { path: '/compare', heading: /^Compare shops/ },
  { path: '/today', heading: /^At a shop/ },
  { path: '/fuel', heading: /^Perth fuel/ }
] as const;

async function assertSignedInPageRendered(page: Page, path: string, heading: RegExp) {
  await gotoWithRetry(page, path, { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { level: 1, name: heading }).first()).toBeVisible({
    timeout: 30_000
  });
  await page.waitForLoadState('load');
  // Never stuck on Next.js loading.tsx or a skeleton.
  await expect(page.locator('main[aria-label="Loading price tracker"]')).toHaveCount(0);
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 25_000 });

  const main = page.locator('main').first();
  await expect(main).toBeVisible();
  const mainText = (await main.innerText()).trim();
  expect(mainText.length, `${path}: <main> has visible content`).toBeGreaterThan(0);
  expect(mainText, `${path}: not stuck on Loading…`).not.toMatch(/^loading(?:\.\.\.|…)?$/i);

  await expectNoSideScroll(page);
}

test.describe('signed-in smoke (sample session)', () => {
  test.use({ storageState: SAMPLE_STATE, theme: 'light' });

  for (const { path, heading } of SIGNED_IN_PAGES) {
    test(`${path} renders heading and non-empty main`, async ({ page }) => {
      await assertSignedInPageRendered(page, path, heading);
    });
  }
});

const hasAccountCreds = Boolean(process.env.E2E_USER && process.env.E2E_PASSWORD);
ensureStateFile();

test.describe('signed-in smoke (real account)', () => {
  test.skip(
    !hasAccountCreds,
    'Needs E2E_USER and E2E_PASSWORD (a throwaway test account). Demo smoke above runs without secrets.'
  );
  test.describe.configure({ mode: 'serial' });
  test.use({ storageState: SIGNED_STATE });

  test.beforeAll(async ({ browser }, testInfo) => {
    if (testInfo.project.name !== 'desktop') return;
    test.setTimeout(120_000);
    await prepareSession(browser, String(testInfo.project.use.baseURL));
  });

  test.beforeEach(async ({}, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Real-account smoke runs once in desktop to keep /login rare');
  });

  for (const { path, heading } of SIGNED_IN_PAGES) {
    test(`${path} renders heading and non-empty main`, async ({ page }) => {
      await assertSignedInPageRendered(page, path, heading);
    });
  }
});
