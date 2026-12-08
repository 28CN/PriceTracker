import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

import type { APIRequestContext, Browser, Page } from '@playwright/test';

import { BLOCKED, expect, gotoWithRetry } from './fixtures';

// Helpers for signed-in E2E tests (e2e/signed-clickthrough.spec.ts, e2e/smoke.spec.ts).
// Credentials come from the environment only and never reach a file, a log line or an error message.

export const PREFIX = 'ptbot-test-';
const CACHE = 'node_modules/.cache/pricetracker-e2e';
export const SIGNED_STATE = `${CACHE}/signed-state.json`;
const REGISTRY = `${CACHE}/signed-registry.json`;
const NOTES = `${CACHE}/signed-notes.jsonl`;

export const THEME_LABEL = {
  system: 'Auto',
  light: 'Light',
  dark: 'Dark',
  pop: 'Pop',
  paper: 'Paper',
  console: 'Console',
  bento: 'Bento'
} as const;
export type ThemeKey = keyof typeof THEME_LABEL;

/** What the account looked like before the run, and what the run created. */
type Registry = {
  theme: string | null;
  currency: string | null;
  productIds: string[];
  partnerLinkCreated?: boolean;
};

function ensureDir(file: string) {
  mkdirSync(dirname(file), { recursive: true });
}

/** Keeps the saved sign-in file readable even when nothing has signed in yet (non-desktop projects). */
export function ensureStateFile() {
  ensureDir(SIGNED_STATE);
  if (!existsSync(SIGNED_STATE)) writeFileSync(SIGNED_STATE, '{"cookies":[],"origins":[]}');
}

function scrub(text: string): string {
  let out = text.replace(/\u001b\[[0-9;]*m/g, '');
  for (const secret of [process.env.E2E_USER, process.env.E2E_PASSWORD]) {
    if (secret && secret.length > 2) out = out.split(secret).join('***');
  }
  return out;
}

export function errorText(error: unknown, max = 500): string {
  const message = error instanceof Error ? error.message : String(error);
  return scrub(message).replace(/\s+/g, ' ').trim().slice(0, max);
}

/** One line of findings per call, for run summaries. No credentials. */
export function note(kind: 'issue' | 'note' | 'pass', where: string, text: string) {
  ensureDir(NOTES);
  appendFileSync(NOTES, `${JSON.stringify({ kind, where, text: scrub(text) })}\n`);
}

export function resetNotes() {
  ensureDir(NOTES);
  rmSync(NOTES, { force: true });
}

function readRegistry(): Registry | null {
  try {
    return JSON.parse(readFileSync(REGISTRY, 'utf8')) as Registry;
  } catch {
    return null;
  }
}

function writeRegistry(registry: Registry) {
  ensureDir(REGISTRY);
  writeFileSync(REGISTRY, JSON.stringify(registry));
}

export function registerProduct(id: string) {
  const registry = readRegistry();
  if (registry && !registry.productIds.includes(id)) {
    writeRegistry({ ...registry, productIds: [...registry.productIds, id] });
  }
}

export function unregisterProduct(id: string) {
  const registry = readRegistry();
  if (registry) {
    writeRegistry({ ...registry, productIds: registry.productIds.filter((x) => x !== id) });
  }
}

export function markPartnerLinkCreated(active: boolean) {
  const registry = readRegistry();
  if (registry) {
    writeRegistry({ ...registry, partnerLinkCreated: active });
  }
}

async function signIn(browser: Browser, baseURL: string) {
  const user = process.env.E2E_USER ?? '';
  const password = process.env.E2E_PASSWORD ?? '';
  const context = await browser.newContext({ baseURL, reducedMotion: 'reduce' });
  await context.route(BLOCKED, (route) => route.abort());
  try {
    const page = await context.newPage();
    await gotoWithRetry(page, '/login');
    await page.getByRole('textbox', { name: 'Username' }).fill(user);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.locator('form.auth-form button[type="submit"]').click();
    await expect(page).not.toHaveURL(/\/login/, { timeout: 30_000 });
    await context.storageState({ path: SIGNED_STATE });
  } catch (error) {
    // The call log of a failed fill can echo the value, so never rethrow the original.
    throw new Error(`Sign-in failed: ${errorText(error, 160)}`);
  } finally {
    await context.close();
  }
}

/**
 * One sign-in per run: reuse the saved session while it still works, otherwise sign in once.
 * Also records the account's theme and currency the first time, so the run can put them back.
 */
export async function prepareSession(browser: Browser, baseURL: string) {
  ensureStateFile();
  let valid = false;
  const probe = await browser.newContext({ baseURL, storageState: SIGNED_STATE });
  try {
    const res = await probe.request.get('/api/preferences/theme').catch(() => null);
    valid = Boolean(res?.ok());
    if (valid) await probe.storageState({ path: SIGNED_STATE });
  } finally {
    await probe.close();
  }
  if (!valid) await signIn(browser, baseURL);

  if (!readRegistry()) {
    const context = await browser.newContext({ baseURL, storageState: SIGNED_STATE });
    try {
      const theme = (await (await context.request.get('/api/preferences/theme')).json().catch(() => null)) as {
        theme?: string | null;
      } | null;
      const currency = (await (await context.request.get('/api/preferences/currency')).json().catch(() => null)) as {
        currency?: string | null;
      } | null;
      writeRegistry({
        theme: theme?.theme ?? null,
        currency: currency?.currency ?? null,
        productIds: [],
        partnerLinkCreated: false
      });
    } finally {
      await context.close();
    }
  }
}

export function originals(): { theme: string | null; currency: string | null } {
  const registry = readRegistry();
  return { theme: registry?.theme ?? null, currency: registry?.currency ?? null };
}

/** Remove disposable items through the app's own undo route (products without price history, under 15 minutes old). */
export async function undoProducts(request: APIRequestContext, ids: string[]): Promise<{ removed: string[]; kept: string[] }> {
  if (ids.length === 0) return { removed: [], kept: [] };
  const res = await request.post('/api/catalogue/undo', { data: { productIds: ids } });
  const body = (await res.json().catch(() => null)) as { removed?: string[]; kept?: string[] } | null;
  const removed = body?.removed ?? [];
  for (const id of removed) unregisterProduct(id);
  return { removed, kept: body?.kept ?? ids.filter((id) => !removed.includes(id)) };
}

/** After the run: put theme and currency back, remove leftovers, revoke any test Partner link, and clear registry. */
export async function restoreAccount(browser: Browser, baseURL: string, opts: { keepSession?: boolean } = {}) {
  const registry = readRegistry();
  if (!registry) return;
  const context = await browser.newContext({ baseURL, storageState: SIGNED_STATE });
  try {
    const request = context.request;
    const theme = registry.theme ?? 'system';
    const currency = registry.currency ?? 'AUD';
    await request.put('/api/preferences/theme', { data: { theme } });
    await request.put('/api/preferences/currency', { data: { currency } });
    for (const id of registry.productIds) {
      await request.delete(`/api/collection?productId=${encodeURIComponent(id)}`).catch(() => null);
    }
    const { kept } = await undoProducts(request, registry.productIds);
    if (kept.length > 0) {
      note('issue', 'cleanup', `${kept.length} disposable item(s) could not be removed (older than 15 minutes or has price history).`);
    }
    await request.delete('/api/trip-run?group=toys').catch(() => null);
    if (registry.partnerLinkCreated) {
      await request.delete('/api/account/share-link').catch(() => null);
    }
  } finally {
    await context.close();
  }
  rmSync(REGISTRY, { force: true });
  if (!opts.keepSession) rmSync(SIGNED_STATE, { force: true });
}

export async function pickTheme(page: Page, id: ThemeKey) {
  const saved = page
    .waitForResponse((r) => r.url().includes('/api/preferences/theme') && r.request().method() === 'PUT', { timeout: 15_000 })
    .catch(() => null);
  await page.getByRole('button', { name: /^Theme:/ }).click();
  await page.getByRole('menuitemradio', { name: THEME_LABEL[id], exact: true }).click();
  await saved;
  const root = page.locator('html');
  const palette = id === 'pop' || id === 'paper' || id === 'console' || id === 'bento' ? id : null;
  if (palette) await expect(root).toHaveAttribute('data-palette', palette);
  else await expect(root).toHaveAttribute('data-theme', id);
}

export async function currentTheme(page: Page): Promise<string> {
  return page.evaluate(() => {
    const root = document.documentElement;
    return root.dataset.palette ?? root.dataset.theme ?? 'system';
  });
}

/** Adds a disposable item through the Add form. It gets a shop link, so Collection and trips can use it. */
export async function addDisposableProduct(page: Page, name: string, url: string): Promise<string> {
  await gotoWithRetry(page, '/add');
  const category = page.locator('#category');
  await expect(category).toBeVisible();
  const labels = await category.locator('option').allTextContents();
  if (labels.some((label) => label.trim() === PREFIX)) {
    await category.selectOption({ label: PREFIX });
  } else {
    await category.selectOption('');
    await page.locator('#new-category').fill(PREFIX);
  }
  await page.locator('#product-name').fill(name);
  await page.getByLabel('Shop link 1').fill(url);
  const created = page.waitForResponse(
    (r) => new URL(r.url()).pathname === '/api/products' && r.request().method() === 'POST',
    { timeout: 30_000 }
  );
  await page.getByRole('button', { name: 'Save product' }).click();
  const response = await created;
  const body = (await response.json().catch(() => null)) as { productId?: string; error?: string } | null;
  if (!response.ok() || !body?.productId) {
    throw new Error(`Add form answered ${response.status()}: ${body?.error ?? 'no product id'}`);
  }
  registerProduct(body.productId);
  return body.productId;
}
