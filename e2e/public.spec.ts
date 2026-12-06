import { expect, test, THEMES, type Theme } from './fixtures';

// Pages anyone can open. Each one is checked in every theme and both viewports.
const PAGES = [
  { name: 'home', path: '/', ready: (p) => p.getByRole('heading', { level: 1 }) },
  { name: 'deals', path: '/deals', ready: (p) => p.getByRole('heading', { level: 1, name: /Deals/ }) },
  { name: 'eat', path: '/eat', ready: (p) => p.getByRole('tab', { selected: true }) },
  { name: 'install', path: '/install', ready: (p) => p.getByRole('heading', { level: 1, name: /Install/ }) },
  { name: 'login', path: '/login', ready: (p) => p.getByRole('heading', { level: 1, name: 'Welcome back' }) },
  { name: 'register', path: '/register', ready: (p) => p.getByRole('heading', { level: 1, name: 'Create your account' }) },
  { name: 'bad share link', path: '/s/not-a-real-token-0000000000000000', ready: (p) => p.getByRole('heading', { level: 1, name: 'Page not found' }) }
] satisfies { name: string; path: string; ready: (p: import('@playwright/test').Page) => import('@playwright/test').Locator }[];

for (const theme of THEMES) {
  test.describe(`public pages · ${theme}`, () => {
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

test.describe('public page details', () => {
  test('home: the example button is a form that posts to /demo', async ({ page }) => {
    await page.goto('/');
    const form = page.locator('form[action="/demo"]');
    await expect(form).toHaveAttribute('method', /post/i);
    await expect(form.locator('button[type="submit"]')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Sign in' }).first()).toBeVisible();
  });

  test('eat: the old address lands on the Deals page', async ({ page }) => {
    await page.goto('/eat');
    await expect(page).toHaveURL(/\/deals\?tab=eat/);
  });

  test('deals: switching tabs keeps one tab selected', async ({ page }) => {
    await page.goto('/deals');
    const tabs = page.getByRole('tab');
    await expect(tabs.first()).toBeVisible();
    await tabs.nth(1).click();
    await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tab', { selected: true })).toHaveCount(1);
  });

  test('install: explains how to add the app', async ({ page }) => {
    await page.goto('/install');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Install PriceTracker');
  });

  test('bad share link: not found and kept out of search', async ({ page }) => {
    const response = await page.goto('/s/not-a-real-token-0000000000000000');
    expect(response?.status()).toBe(404);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  });

  test('login: the form renders', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByRole('textbox', { name: 'Username' })).toBeVisible();
    await expect(page.getByLabel('Password', { exact: true })).toBeVisible();
    await expect(page.locator('form.auth-form button[type="submit"]')).toBeEnabled();
  });

  test('register: the form renders', async ({ page }) => {
    await page.goto('/register');
    await expect(page.getByRole('textbox', { name: 'Username' })).toBeVisible();
    await expect(page.getByLabel('Password', { exact: true })).toBeVisible();
    await expect(page.locator('form.auth-form button[type="submit"]')).toBeVisible();
  });
});
