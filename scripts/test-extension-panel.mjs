// Checks the floating shop panel in a real Chromium, with no real shop and no real site.
//
//   node scripts/test-extension-panel.mjs                 (checks only)
//   PT_SHOTS_DIR=/some/dir node scripts/test-extension-panel.mjs   (also saves 1280x800 PNGs)
//
// It builds a local copy of the extension that points at a throwaway mock of the
// PriceTracker lookup API on 127.0.0.1, answers kmart.com.au requests with a small
// stand-in page (nothing reaches the real shop) and aborts every other request.
// The fake token lives only in the temporary browser profile.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { chromium } from '@playwright/test';

const shotsDir = process.env.PT_SHOTS_DIR || '';
if (shotsDir) mkdirSync(shotsDir, { recursive: true });

const TOKEN = 'ptx_local_test_token';
const lookups = [];

const tracked = (name, history, extra = {}) => ({
  productId: 'p1',
  name,
  categoryName: 'Toys',
  goal: 15,
  current: history[history.length - 1].p,
  lowest: Math.min(...history.map((h) => h.p)),
  usual: history[history.length - 1].p,
  currency: 'AUD',
  history,
  linkId: 'l1',
  retailer: 'Kmart',
  openUrl: 'http://127.0.0.1/',
  ...extra
});

const PRODUCTS = {
  '/product/one-price-43000001': tracked('Bluey Plush', [{ d: '2026-12-16', p: 19 }]),
  '/product/many-prices-43000002': tracked(
    'Wooden Train Set',
    [
      { d: '2026-11-20', p: 34 },
      { d: '2026-11-27', p: 29 },
      { d: '2026-12-04', p: 29 },
      { d: '2026-12-11', p: 24 },
      { d: '2026-12-16', p: 22 }
    ],
    { usual: 29 }
  )
};

const mockSite = createServer((req, res) => {
  const url = new URL(req.url || '/', 'http://127.0.0.1');
  res.setHeader('content-type', 'application/json');
  if (url.pathname !== '/api/extension/lookup') {
    res.statusCode = 404;
    res.end('{}');
    return;
  }
  lookups.push(url.searchParams.get('url'));
  if (req.headers.authorization !== `Bearer ${TOKEN}`) {
    res.statusCode = 401;
    res.end('{"error":"Sign in required."}');
    return;
  }
  const shopPath = new URL(url.searchParams.get('url') || '').pathname.replace(/\/+$/, '');
  res.end(
    JSON.stringify({
      ok: true,
      signedIn: true,
      readOnly: false,
      categories: [{ id: 'c1', name: 'Toys' }],
      tracked: PRODUCTS[shopPath] || null,
      shopPaused: false
    })
  );
});
await new Promise((resolve) => mockSite.listen(0, '127.0.0.1', resolve));
const site = `http://127.0.0.1:${mockSite.address().port}`;

const out = execFileSync('node', ['scripts/build-extension.mjs'], {
  env: { ...process.env, PT_EXT_SITE: site },
  encoding: 'utf8'
});
const extensionDir = out.trim().split(': ').pop();

const standIn = (title, price) => `<!doctype html><meta charset="utf-8"><title>${title} | Australian Shop</title>
<script type="application/ld+json">${JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'Product',
  name: title,
  offers: { '@type': 'Offer', price: String(price), priceCurrency: 'AUD' }
})}</script>
<style>
  *{box-sizing:border-box}
  body{font:16px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;margin:0;color:#1e2430;background:#f8f9fb}
  header{display:flex;align-items:center;justify-content:space-between;padding:16px 40px;background:#ffffff;border-bottom:1px solid #e5e8ef}
  .brand{font-weight:800;font-size:18px;letter-spacing:-0.01em;color:#1e2430}
  .nav{display:flex;gap:20px;font-size:14px;color:#5a6478}
  main{max-width:960px;margin:36px auto;padding:0 32px;display:grid;grid-template-columns:360px 1fr;gap:40px;align-items:start}
  .img{width:360px;height:360px;background:linear-gradient(145deg,#eef1f6,#e2e7f0);border:1px solid #dde2ec;border-radius:14px;display:flex;align-items:center;justify-content:center;color:#7a8599;font-size:14px;font-weight:600}
  .crumb{font-size:13px;color:#687387;margin:0 0 8px}
  h1{margin:0 0 12px;font-size:28px;line-height:1.25}
  .p{font-size:34px;font-weight:800;margin:0 0 14px;font-variant-numeric:tabular-nums}
  .meta{font-size:14px;color:#1f6b45;font-weight:600;margin:0 0 20px}
  .cta{display:inline-block;padding:12px 28px;border-radius:10px;background:#1e2430;color:#fff;font-weight:600;font-size:15px}
  .desc{margin-top:20px;font-size:14px;color:#5a6478;max-width:42ch}
</style>
<header><span class="brand">Example Shop AU</span><span class="nav"><span>Toys</span><span>Home</span><span>Specials</span></span></header>
<main>
  <div class="img">Product photo</div>
  <div>
    <p class="crumb">Home / Toys / Featured</p>
    <h1>${title}</h1>
    <div class="p">$${price}.00</div>
    <p class="meta">In stock · Delivery or Click &amp; Collect</p>
    <span class="cta">Add to cart</span>
    <p class="desc">Stand-in product page used to verify and preview the PriceTracker browser extension panel.</p>
  </div>
</main>`;

const profile = mkdtempSync(path.join(tmpdir(), 'pt-panel-profile-'));
const context = await chromium.launchPersistentContext(profile, {
  channel: 'chromium',
  headless: true,
  viewport: { width: 1280, height: 800 },
  args: [`--disable-extensions-except=${extensionDir}`, `--load-extension=${extensionDir}`]
});

let failed = false;
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failed = true;
};

const SHOP = 'https://www.kmart.com.au';
await context.route('**/*', (route) => {
  const url = new URL(route.request().url());
  if (url.origin === site) {
    return route.continue();
  }
  if (url.origin === SHOP) {
    const title = url.pathname.includes('one-price')
      ? 'Bluey Plush'
      : url.pathname.includes('many-prices')
        ? 'Wooden Train Set'
        : 'Dinosaur Backpack';
    const price = url.pathname.includes('one-price') ? 19 : url.pathname.includes('many-prices') ? 22 : 15;
    return route.fulfill({ status: 200, contentType: 'text/html', body: standIn(title, price) });
  }
  return route.abort();
});

const fabText = (page) => page.locator('#pt-ext-root .pt-fab span').innerText();
const settle = (page, ms = 1200) => page.waitForTimeout(ms);

try {
  let [worker] = context.serviceWorkers();
  if (!worker) worker = await context.waitForEvent('serviceworker');
  const page = await context.newPage();

  // 1. Not connected: nothing is asked, the button stays plain.
  await page.goto(`${SHOP}/product/one-price-43000001/`);
  await page.locator('#pt-ext-root .pt-fab').waitFor({ timeout: 15000 });
  await settle(page);
  check((await fabText(page)) === 'Track', 'not connected: button says Track');
  check(lookups.length === 0, 'not connected: no lookup request is made before a click');

  // 2. Connected: the button shows the state before any click.
  await worker.evaluate(
    (token) => chrome.storage.local.set({ pt_token: token, pt_username: 'tester' }),
    TOKEN
  );
  await page.goto(`${SHOP}/product/one-price-43000001/`);
  await page.locator('#pt-ext-root .pt-fab').waitFor({ timeout: 15000 });
  await page.locator('#pt-ext-root .pt-fab span', { hasText: 'Tracked' }).waitFor({ timeout: 10000 });
  check((await fabText(page)) === '✓ Tracked', 'connected: an already tracked page shows ✓ Tracked before any click');
  check(lookups.length === 1, 'connected: exactly one lookup for the page load');

  // 3. One price so far: the note is shown and the price stays.
  await page.locator('#pt-ext-root .pt-fab').click();
  await page.locator('#pt-ext-root .pt-panel').waitFor({ state: 'visible' });
  check(lookups.length === 1, 'opening the panel reuses the earlier answer (no second lookup)');
  const panelText = await page.locator('#pt-ext-root .pt-panel').innerText();
  check(panelText.includes('Only one price so far.'), 'one price point: note is shown');
  check(/Current\s*\$19\.00/.test(panelText), 'one price point: the current price is still shown');
  check((await page.locator('#pt-ext-root .pt-spark-dot').count()) === 1, 'one price point: the dot is still drawn');
  if (shotsDir) {
    await settle(page, 250);
    await page.screenshot({
      path: path.join(shotsDir, 'panel-tracked-one-price-1280x800.png'),
      animations: 'disabled'
    });
  }

  // 4. Several prices: no note.
  const many = await context.newPage();
  await many.goto(`${SHOP}/product/many-prices-43000002/`);
  await many.locator('#pt-ext-root .pt-fab span', { hasText: 'Tracked' }).waitFor({ timeout: 10000 });
  await many.locator('#pt-ext-root .pt-fab').click();
  await many.locator('#pt-ext-root .pt-panel').waitFor({ state: 'visible' });
  const manyText = await many.locator('#pt-ext-root .pt-panel').innerText();
  check(!manyText.includes('Only one price so far.'), 'several prices: no note');
  check((await many.locator('#pt-ext-root .pt-spark-line').count()) === 1, 'several prices: the line is drawn');
  if (shotsDir) {
    await settle(many, 250);
    await many.screenshot({
      path: path.join(shotsDir, 'panel-tracked-1280x800.png'),
      animations: 'disabled'
    });
  }

  // 5. Not tracked: the button stays Track and the form is the same as before.
  const fresh = await context.newPage();
  const before = lookups.length;
  await fresh.goto(`${SHOP}/product/dinosaur-backpack-43000003/`);
  await fresh.locator('#pt-ext-root .pt-fab').waitFor({ timeout: 15000 });
  await settle(fresh);
  check(lookups.length === before + 1, 'not tracked: the page was checked once');
  check((await fresh.locator('#pt-ext-root .pt-fab span').innerText()) === 'Track', 'not tracked: button still says Track');
  await fresh.locator('#pt-ext-root .pt-fab').click();
  await fresh.locator('#pt-ext-root .pt-panel button[type=submit]').waitFor({ timeout: 5000 });
  check(lookups.length === before + 1, 'not tracked: opening the panel does not look again');
  if (shotsDir) {
    await settle(fresh, 250);
    await fresh.screenshot({
      path: path.join(shotsDir, 'panel-untracked-1280x800.png'),
      animations: 'disabled'
    });
  }

  // 6. A listing page gets no panel and no lookup.
  const listing = await context.newPage();
  const beforeListing = lookups.length;
  await listing.goto(`${SHOP}/search/?q=bluey`);
  await settle(listing, 1500);
  check(lookups.length === beforeListing, 'listing page: no lookup');
} finally {
  await context.close();
  mockSite.close();
  rmSync(profile, { recursive: true, force: true });
  rmSync(path.dirname(extensionDir), { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
