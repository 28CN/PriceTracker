import AxeBuilder from '@axe-core/playwright';
import { expect, test as base, type Page, type TestInfo } from '@playwright/test';

export const THEMES = ['system', 'light', 'dark', 'pop', 'paper', 'console', 'bento'] as const;
export type Theme = (typeof THEMES)[number];
/** Axe is slow, so only these themes get it. Every theme gets the overflow and console checks. */
export const AXE_THEMES: readonly Theme[] = ['light', 'dark', 'pop'];

export const SAMPLE_STATE = 'node_modules/.cache/pricetracker-e2e/sample-state.json';

// Never load these hosts. The Deals page lists their items, served by our own site.
export const BLOCKED = /^https?:\/\/([^/]*\.)?(ozbargain\.com\.au|mitre10\.com\.au)(\/|$)/;
const NOISE =
  /favicon|vercel\.live|tiles\.openfreemap\.org|\/tiles?\/|\.pbf|\.mvt|maplibre|ozbargain\.com\.au|mitre10\.com\.au|shop\.coles\.com\.au/i;
// Transient network flakes against the public site; real HTTP/app errors are not retried.
const TRANSIENT_NAV_ERROR =
  /ERR_TIMED_OUT|ERR_CONNECTION_TIMED_OUT|ERR_CONNECTION_RESET|ERR_NETWORK_CHANGED|Timeout \d+ms exceeded/i;

export async function gotoWithRetry(page: Page, url: string, options?: Parameters<Page['goto']>[1]) {
  try {
    return await page.goto(url, options);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!TRANSIENT_NAV_ERROR.test(message)) throw error;
    return await page.goto(url, options);
  }
}

type Options = { theme: Theme | null };
type Fixtures = {
  /** Fails the test on console errors and page errors (map tiles and favicon excluded). */
  errors: string[];
  audit: (name: string, opts?: { axe?: boolean }) => Promise<void>;
};

export const test = base.extend<Fixtures & Options>({
  theme: [null, { option: true }],

  page: async ({ page, theme }, run) => {
    await page.route(BLOCKED, (route) => route.abort());
    if (theme) {
      // Only seed the saved theme once, so choosing another theme and reloading still works.
      await page.addInitScript((id) => {
        try {
          if (!localStorage.getItem('pricetracker.theme')) localStorage.setItem('pricetracker.theme', id);
        } catch {
          // Opaque origins (such as Chrome's error page after a transient timeout) block localStorage.
        }
      }, theme);
    }
    const rawGoto = page.goto.bind(page);
    page.goto = (async (url, options) => {
      try {
        return await rawGoto(url, options);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (!TRANSIENT_NAV_ERROR.test(message)) throw error;
        return await rawGoto(url, options);
      }
    }) as Page['goto'];
    await run(page);
  },

  errors: [
    async ({ page }, run) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => {
        if (!NOISE.test(error.message)) errors.push(`pageerror: ${error.message}`);
      });
      page.on('console', (msg) => {
        if (msg.type() !== 'error') return;
        const where = msg.location().url;
        if (NOISE.test(msg.text()) || NOISE.test(where)) return;
        // The not-found page is meant to answer 404; the browser logs that for the page itself.
        if (where === page.url() && /status of 404/.test(msg.text())) return;
        // /api/thumb intentionally answers 404 for retailer CDNs that block datacentre IPs
        // (Big W, Woolworths) so ProductThumb falls back to its placeholder.
        if (/\/api\/thumb\?/.test(where) && /status of 404/.test(msg.text())) return;
        // External retailer image CDNs (e.g. Shopify, Coles) occasionally drop connections;
        // ProductThumb falls back to the placeholder, so ignore third-party network resets.
        if (
          /Failed to load resource: net::ERR_(CONNECTION_CLOSED|CONNECTION_RESET|TIMED_OUT|FAILED)/i.test(msg.text()) &&
          where &&
          page.url()
        ) {
          try {
            if (new URL(where).origin !== new URL(page.url()).origin) return;
          } catch {
            // Keep unparseable URLs as real errors.
          }
        }
        errors.push(`console: ${msg.text()} (${where})`);
      });
      await run(errors);
      expect(errors, 'console and page errors').toEqual([]);
    },
    { auto: true }
  ],

  audit: async ({ page, theme }, run, testInfo) => {
    await run(async (name, opts) => {
      await page.waitForLoadState('load');
      // Skeletons are a loading state, not the page; wait for the real content.
      await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 25_000 });
      await expectNoSideScroll(page);
      if (opts?.axe ?? (theme !== null && AXE_THEMES.includes(theme))) await expectAccessible(page, name, testInfo);
    });
  }
});

export { expect };

export async function expectNoSideScroll(page: Page) {
  const extra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(extra, 'horizontal overflow in px').toBeLessThanOrEqual(0);
}

/** Fails on serious or critical WCAG A/AA violations; every violation is attached to the report. */
export async function expectAccessible(page: Page, name: string, testInfo: TestInfo) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  const summary = violations.map((v) => ({
    id: v.id,
    impact: v.impact,
    help: v.help,
    nodes: v.nodes.slice(0, 5).map((n) => `${n.target.join(' ')} — ${(n.any[0]?.message ?? n.html).slice(0, 200)}`)
  }));
  await testInfo.attach(`axe-${name}.json`, { body: JSON.stringify(summary, null, 2), contentType: 'application/json' });
  const blocking = summary.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(blocking, 'serious or critical accessibility violations').toEqual([]);
}
