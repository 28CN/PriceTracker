// Loads the Chrome extension into a real Chromium and checks that the toolbar click and the
// right-click menu open the /track picker window with the page's link and title.
//
//   scripts/local-test.sh start            (or PT_PORT=3101 ...)
//   PT_PORT=3101 node scripts/test-extension.mjs
//
// It builds a local copy of the extension that points at http://localhost:$PT_PORT, serves a
// tiny fake shop page from this process, and never touches the live site.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { chromium } from '@playwright/test';

const port = process.env.PT_PORT || '3100';
const site = `http://localhost:${port}`;
const out = execFileSync('node', ['scripts/build-extension.mjs'], {
  env: { ...process.env, PT_EXT_SITE: site },
  encoding: 'utf8'
});
const extensionDir = out.trim().split(': ').pop();

const product = {
  '@context': 'https://schema.org',
  '@type': 'Product',
  name: 'Bluey Plush',
  image: 'https://example.com/bluey.jpg',
  offers: { '@type': 'Offer', price: '19.00', priceCurrency: 'AUD' }
};
const shop = createServer((_req, res) => {
  res.setHeader('content-type', 'text/html');
  res.end(`<!doctype html><title>Bluey Plush | Kmart</title>
<script type="application/ld+json">${JSON.stringify(product)}</script><h1>Bluey Plush</h1>`);
}).listen(0);
const shopUrl = `http://127.0.0.1:${shop.address().port}/product/bluey-plush-43000000/`;

const profile = mkdtempSync(path.join(tmpdir(), 'pt-ext-profile-'));
const context = await chromium.launchPersistentContext(profile, {
  channel: 'chromium',
  headless: true,
  args: [`--disable-extensions-except=${extensionDir}`, `--load-extension=${extensionDir}`]
});
let failed = false;
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failed = true;
};

try {
  let [worker] = context.serviceWorkers();
  if (!worker) worker = await context.waitForEvent('serviceworker');
  const page = await context.newPage();
  await page.goto(shopUrl);

  // 1. Toolbar button
  const popup1 = context.waitForEvent('page', { timeout: 15000 });
  // Without the "tabs" permission the worker cannot read tab links, so hand it the tab like Chrome does on a click.
  await worker.evaluate(async (shopLink) => {
    const [tab] = await chrome.tabs.query({ active: true });
    chrome.action.onClicked.dispatch({ id: tab.id, url: shopLink, title: 'Bluey Plush | Kmart' });
  }, shopUrl);
  const first = await popup1;
  await first.waitForLoadState('domcontentloaded');
  const u1 = new URL(first.url());
  check(u1.origin === site, 'toolbar click opens the site');
  const params1 = u1.pathname === '/login' ? new URL(u1.searchParams.get('next') || '', site) : u1;
  check(params1.pathname === '/track', 'goes to /track (or login, then back to /track)');
  check(params1.searchParams.get('url') === shopUrl, 'carries the page link');
  check(params1.searchParams.get('title') === 'Bluey Plush | Kmart', 'carries the page title');
  check(params1.searchParams.get('from') === 'ext', 'marks the popup mode');
  const popups = await worker.evaluate(() => chrome.windows.getAll({ windowTypes: ['popup'] }));
  // Headless Chromium ignores the requested size, so only the window type is checked.
  check(popups.length > 0, 'opens a popup-type window (420x640 is requested in background.js)');
  await first.close();

  // 2. Right-click menu on the page and on a link
  const menus = await worker.evaluate(
    () => new Promise((resolve) => chrome.contextMenus.onClicked.hasListeners() && resolve(true))
  );
  check(menus === true, 'context-menu handler registered');
  const popup2 = context.waitForEvent('page', { timeout: 15000 });
  await worker.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ active: true });
    chrome.contextMenus.onClicked.dispatch(
      { menuItemId: 'track-in-pricetracker', linkUrl: 'https://www.bigw.com.au/product/x/p/123456' },
      { id: tab.id }
    );
  });
  const second = await popup2;
  await second.waitForLoadState('domcontentloaded');
  const u2 = new URL(second.url());
  const params2 = u2.pathname === '/login' ? new URL(u2.searchParams.get('next') || '', site) : u2;
  check(params2.searchParams.get('url') === 'https://www.bigw.com.au/product/x/p/123456', 'link menu carries the link');
  await second.close();

  // 3. The page reader (runs inside shop pages)
  const details = await page.evaluate(`(${(await worker.evaluate(() => pageDetails.toString()))})()`);
  check(details.price === '19.00' && details.image === 'https://example.com/bluey.jpg', 'reads picture and price from the page');
} finally {
  await context.close();
  shop.close();
  rmSync(profile, { recursive: true, force: true });
  rmSync(path.dirname(extensionDir), { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
