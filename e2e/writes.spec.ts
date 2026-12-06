import { expect, test } from './fixtures';

// These change the signed-in account, so they run only against a throwaway test
// account whose username and password you pass in. Never a real list.
const user = process.env.E2E_USER;
const password = process.env.E2E_PASSWORD;
test.skip(!user || !password, 'Needs E2E_USER and E2E_PASSWORD (a throwaway test account). Nothing is written without them.');
test.describe.configure({ mode: 'serial' });
test.use({ theme: 'light' });

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'Writes run once, in the desktop project');
  await page.goto('/login');
  await page.getByRole('textbox', { name: 'Username' }).fill(user ?? '');
  await page.getByLabel('Password', { exact: true }).fill(password ?? '');
  await page.locator('form.auth-form button[type="submit"]').click();
  await expect(page).not.toHaveURL(/\/login/);
});

test('starter pack: add a pack, then Undo', async ({ page }) => {
  await page.goto('/add');
  const packs = page.getByRole('region', { name: 'Starter packs' });
  await packs.locator('button').filter({ hasText: /\d/ }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: /^Add \d+/ }).click();
  const status = packs.getByRole('status').filter({ hasText: /^Added/ });
  await expect(status).toBeVisible();
  await status.getByRole('button', { name: 'Undo' }).click();
  await expect(status).toBeHidden();
});

test('search to track: the shop list answers and an item can be tracked', async ({ page }) => {
  await page.goto('/');
  const search = page.getByRole('combobox', { name: 'Search your list or shops' });
  await search.fill('lego');
  const group = page.getByRole('group', { name: /From our shop list/ });
  await expect(group).toBeVisible();
  await group.getByRole('checkbox').first().check();
  await page.getByRole('button', { name: /^Track \d+/ }).click();
  await expect(page.getByText('Tracked').first()).toBeVisible();
});

test('follow a series: follow, then unfollow', async ({ page }) => {
  await page.goto('/add');
  const section = page.locator('section#follow-series');
  await section.getByRole('textbox', { name: 'Series or keyword' }).fill('E2E Test Series');
  await section.getByRole('button', { name: 'Follow', exact: true }).click();
  const unfollow = section.getByRole('button', { name: 'Unfollow E2E Test Series' });
  await expect(unfollow).toBeVisible();
  page.once('dialog', (dialog) => dialog.accept());
  await unfollow.click();
  await expect(unfollow).toBeHidden();
});

test('bought it: log a purchase, then remove it', async ({ page }) => {
  await page.goto('/');
  await page.locator('article.product-card button.card-open').first().click();
  await page.getByRole('button', { name: 'Bought it' }).first().click();
  await page.locator('form.bought-form').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('status').filter({ hasText: /^Saved/ })).toBeVisible();
  await page.goto('/watch#bought');
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: /^Remove purchase of/ }).first().click();
  await expect(page.getByRole('button', { name: /^Remove purchase of/ })).toHaveCount(0);
});
