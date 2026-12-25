// Checks the Track button and shop panel in a real Chromium, with no real shop and no real site.
//
//   node scripts/test-extension-panel.mjs                 (checks only)
//   PT_SHOTS_DIR=/some/dir node scripts/test-extension-panel.mjs   (also saves 1280x800 and 390x844 PNGs)
//   E2E_CHROME=/usr/bin/google-chrome node scripts/test-extension-panel.mjs   (use an installed Chrome)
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

const writes = { track: [], attach: [], products: [] };
const OWN_PRODUCTS = [
  { id: 'a1', name: 'Wooden Train Set', shops: ['Target'], suggested: false, sameShop: false },
  { id: 'a2', name: 'Dinosaur Backpack Large', shops: ['Big W', 'Kmart'], suggested: true, sameShop: true },
  { id: 'a3', name: 'Laundry Powder 4kg', shops: [], suggested: false, sameShop: false }
];

const readBody = (req) =>
  new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => resolve(raw ? JSON.parse(raw) : {}));
  });

const mockSite = createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://127.0.0.1');
  if (url.pathname === '/extension/connect') {
    res.setHeader('content-type', 'text/html');
    res.end('<!doctype html><title>connect</title><p>connect page</p>');
    return;
  }
  res.setHeader('content-type', 'application/json');
  const authed = req.headers.authorization === `Bearer ${TOKEN}`;
  const unauthorised = () => {
    res.statusCode = 401;
    res.end('{"error":"Sign in required."}');
  };

  if (url.pathname === '/api/extension/lookup') {
    lookups.push(url.searchParams.get('url'));
    if (!authed) return unauthorised();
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
    return;
  }
  if (url.pathname === '/api/extension/products') {
    if (!authed) return unauthorised();
    const query = (url.searchParams.get('q') || '').toLowerCase();
    writes.products.push({ q: url.searchParams.get('q'), url: url.searchParams.get('url') });
    res.end(
      JSON.stringify({
        ok: true,
        products: OWN_PRODUCTS.filter((p) => !query || p.name.toLowerCase().includes(query))
      })
    );
    return;
  }
  if (url.pathname === '/api/extension/track' && req.method === 'POST') {
    if (!authed) return unauthorised();
    const body = await readBody(req);
    writes.track.push(body);
    res.end(
      JSON.stringify({
        ok: true,
        tracked: tracked(body.title, [{ d: '2026-12-25', p: Number(body.price) || 15 }])
      })
    );
    return;
  }
  if (url.pathname === '/api/extension/attach' && req.method === 'POST') {
    if (!authed) return unauthorised();
    const body = await readBody(req);
    writes.attach.push(body);
    const product = OWN_PRODUCTS.find((p) => p.id === body.productId);
    res.end(
      JSON.stringify({
        ok: true,
        tracked: tracked(product ? product.name : 'Unknown', [{ d: '2026-12-25', p: 18 }])
      })
    );
    return;
  }
  res.statusCode = 404;
  res.end('{}');
});
await new Promise((resolve) => mockSite.listen(0, '127.0.0.1', resolve));
const site = `http://127.0.0.1:${mockSite.address().port}`;

const out = execFileSync('node', ['scripts/build-extension.mjs'], {
  env: { ...process.env, PT_EXT_SITE: site },
  encoding: 'utf8'
});
const extensionDir = out.trim().split(': ').pop();

const standIn = (title, price, variant = 'plain') => `<!doctype html><meta charset="utf-8"><title>${title} | Australian Shop</title>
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
  @media(max-width:640px){header{padding:12px 16px}.nav{display:none}main{grid-template-columns:1fr;gap:16px;margin:16px auto;padding:0 16px}.img{width:100%;height:180px}h1{font-size:22px}.p{font-size:28px}}
</style>
<header><span class="brand">Example Shop AU</span><span class="nav"><span>Toys</span><span>Home</span><span>Specials</span></span></header>
<main>
  <div class="img">Product photo</div>
  <div>
    <p class="crumb">Home / Toys / Featured</p>
    ${variant === 'bare' ? '' : `<h1>${title}</h1>`}
    ${
      variant === 'bare'
        ? ''
        : variant === 'title-only'
          ? ''
          : variant === 'decoy'
            ? `<div class="p" id="shop-price"><s style="font-size:20px;color:#7a8599">$${price + 10}.00</s> <span id="now-price">$${price}.00</span></div>`
            : `<div class="p" id="shop-price">$${price}.00</div>`
    }
    <p class="meta">In stock · Delivery or Click &amp; Collect</p>
    <span class="cta">Add to cart</span>
    <p class="desc">Stand-in product page used to verify and preview the PriceTracker browser extension panel.</p>
  </div>
</main>
${
  variant === 'decoy'
    ? `<section class="related" style="max-width:960px;margin:0 auto;padding:0 32px"><h2>You may also like</h2><div style="font-size:30px;font-weight:800">$7.00</div></section><div style="margin:500px 0 0 40px;font-size:60px;font-weight:800">$5.00</div>`
    : ''
}`;


// Chromium: the Playwright one by default, or an installed Chrome with E2E_CHROME=/path.
const launchBrowser = process.env.E2E_CHROME
  ? { executablePath: process.env.E2E_CHROME }
  : { channel: 'chromium' };

const profile = mkdtempSync(path.join(tmpdir(), 'pt-panel-profile-'));
const context = await chromium.launchPersistentContext(profile, {
  ...launchBrowser,
  headless: true,
  viewport: { width: 1280, height: 800 },
  args: [
    `--disable-extensions-except=${extensionDir}`,
    `--load-extension=${extensionDir}`,
    '--disable-features=DisableLoadExtensionCommandLineSwitch'
  ]
});

let failed = false;
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failed = true;
};

const SHOP = 'https://www.kmart.com.au';
const VARIANTS = {
  'bare-': 'bare',
  'title-only-': 'title-only',
  'decoy-': 'decoy'
};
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
    const variant = Object.entries(VARIANTS).find(([key]) => url.pathname.includes(`/product/${key}`))?.[1];
    return route.fulfill({ status: 200, contentType: 'text/html', body: standIn(title, price, variant) });
  }
  return route.abort();
});

// The one visible control: the button next to the price, or the tab on the right edge.
const INLINE = '#pt-ext-inline .pt-inline';
const FAB = '#pt-ext-root .pt-fab';
const PANEL = '#pt-ext-root .pt-panel';
const control = (page) => page.locator(`${INLINE}, ${FAB}`).filter({ visible: true });
const labelOf = (page) => control(page).locator('span').innerText();
const settle = (page, ms = 1200) => page.waitForTimeout(ms);
const waitControl = async (page) => {
  await control(page).first().waitFor({ timeout: 15000 });
};
const shot = async (page, name) => {
  if (!shotsDir) return;
  await settle(page, 250);
  await page.screenshot({ path: path.join(shotsDir, name), animations: 'disabled' });
};
const setToken = (worker, token) =>
  worker.evaluate(
    (value) =>
      value
        ? chrome.storage.local.set({ pt_token: value, pt_username: 'tester' })
        : chrome.storage.local.remove(['pt_token', 'pt_username']),
    token
  );

try {
  let [worker] = context.serviceWorkers();
  if (!worker) worker = await context.waitForEvent('serviceworker');
  const page = await context.newPage();

  // 1. Not connected: nothing is asked, the button stays plain.
  await page.goto(`${SHOP}/product/one-price-43000001/`);
  await waitControl(page);
  await settle(page);
  check((await labelOf(page)) === 'Track', 'not connected: button says Track');
  check(lookups.length === 0, 'not connected: no lookup request is made before a click');

  // 1b. Where the button sits: right after the price, one control only.
  check((await page.locator(INLINE).count()) === 1, 'button is placed next to the product price');
  check((await page.locator(`${FAB}`).filter({ visible: true }).count()) === 0, 'the right-edge tab is hidden while the button shows');
  const geometry = await page.evaluate(() => {
    const price = document.querySelector('#shop-price').getBoundingClientRect();
    const host = document.getElementById('pt-ext-inline');
    const button = host.shadowRoot.querySelector('.pt-inline').getBoundingClientRect();
    return {
      previousIsPrice: host.previousElementSibling === document.querySelector('#shop-price'),
      gap: button.top - price.bottom,
      inView: button.top >= 0 && button.bottom <= window.innerHeight
    };
  });
  check(geometry.previousIsPrice, 'the button follows the price element in the page');
  check(geometry.gap >= -4 && geometry.gap < 40 && geometry.inView, `the button is right under the price (gap ${Math.round(geometry.gap)}px)`);
  await shot(page, 'button-desktop-1280x800.png');

  // 1c. Signed out: Sign in opens connect with next = the /track path for this product.
  await control(page).first().click();
  await page.locator(PANEL).waitFor({ state: 'visible' });
  const signInBtn = page.locator(`${PANEL} .pt-btn`, { hasText: 'Sign in to PriceTracker' });
  await signInBtn.waitFor({ timeout: 5000 });
  await shot(page, 'panel-signed-out-1280x800.png');
  const connectTab = context.waitForEvent('page');
  await signInBtn.click();
  const connect = await connectTab;
  const connectUrl = new URL(connect.url());
  const nextPath = connectUrl.searchParams.get('next') || '';
  const nextUrl = new URL(nextPath, site);
  check(connectUrl.pathname === '/extension/connect', 'sign in opens the connect page');
  check(
    nextUrl.pathname === '/track' && nextUrl.searchParams.get('url') === `${SHOP}/product/one-price-43000001/`,
    'sign in carries the /track path for this exact product link'
  );
  check(nextUrl.searchParams.get('title') === 'Bluey Plush' && nextUrl.searchParams.get('price') === '19', 'sign in carries name and price');
  check(!nextUrl.searchParams.has('from'), 'the return path is a normal tab, not the small popup');
  await connect.close();

  // 1d. Signed in elsewhere: coming back to this tab picks it up, no reload needed.
  await worker.evaluate((token) => chrome.storage.local.set({ pt_token: token, pt_username: 'tester' }), TOKEN);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.locator(`${PANEL} .pt-badge-good`).waitFor({ timeout: 8000 });
  check(true, 'back from sign in: the open panel shows this product without a reload');
  await page.locator(`${PANEL} .pt-close`).click();

  // 2. Connected: the button shows the state before any click.
  await page.goto(`${SHOP}/product/one-price-43000001/`);
  await waitControl(page);
  await page.locator(`${INLINE} span, ${FAB} span`).filter({ hasText: 'Tracked' }).first().waitFor({ timeout: 10000 });
  check((await labelOf(page)) === '✓ Tracked', 'connected: an already tracked page shows ✓ Tracked before any click');

  // 3. One price so far: the note is shown and the price stays.
  const lookupsBefore = lookups.length;
  await control(page).first().click();
  await page.locator(PANEL).waitFor({ state: 'visible' });
  check(lookups.length === lookupsBefore, 'opening the panel reuses the earlier answer (no second lookup)');
  const panelText = await page.locator(PANEL).innerText();
  check(panelText.includes('Only one price so far.'), 'one price point: note is shown');
  check(/Current\s*\$19\.00/.test(panelText), 'one price point: the current price is still shown');
  check((await page.locator('#pt-ext-root .pt-spark-dot').count()) === 1, 'one price point: the dot is still drawn');
  const panelBox = await page.locator(PANEL).boundingBox();
  const btnBox = await control(page).first().boundingBox();
  check(
    panelBox && btnBox && panelBox.y >= btnBox.y + btnBox.height - 2 && Math.abs(panelBox.x - btnBox.x) < 400,
    'the panel opens just under the button'
  );
  await shot(page, 'panel-tracked-one-price-1280x800.png');

  // 4. Several prices: no note.
  const many = await context.newPage();
  await many.goto(`${SHOP}/product/many-prices-43000002/`);
  await waitControl(many);
  await many.locator(`${INLINE} span, ${FAB} span`).filter({ hasText: 'Tracked' }).first().waitFor({ timeout: 10000 });
  await control(many).first().click();
  await many.locator(PANEL).waitFor({ state: 'visible' });
  const manyText = await many.locator(PANEL).innerText();
  check(!manyText.includes('Only one price so far.'), 'several prices: no note');
  check((await many.locator('#pt-ext-root .pt-spark-line').count()) === 1, 'several prices: the line is drawn');
  await shot(many, 'panel-tracked-1280x800.png');

  // 5. Not tracked: add as a new product.
  const fresh = await context.newPage();
  const before = lookups.length;
  await fresh.goto(`${SHOP}/product/dinosaur-backpack-43000003/`);
  await waitControl(fresh);
  await settle(fresh);
  check(lookups.length === before + 1, 'not tracked: the page was checked once');
  check((await labelOf(fresh)) === 'Track', 'not tracked: button still says Track');
  await control(fresh).first().click();
  await fresh.locator(`${PANEL} button[type=submit]`).waitFor({ timeout: 5000 });
  check(lookups.length === before + 1, 'not tracked: opening the panel does not look again');
  const tabs = await fresh.locator(`${PANEL} [role=tab]`).allInnerTexts();
  check(tabs.join('|') === 'New product|Add to existing', 'not tracked: choose New product or Add to existing');
  await shot(fresh, 'panel-untracked-1280x800.png');
  await fresh.locator(`${PANEL} #pt-ext-goal`).fill('12');
  await fresh.locator(`${PANEL} button[type=submit]`).click();
  await fresh.locator(`${PANEL} .pt-badge-good`).waitFor({ timeout: 5000 });
  check(writes.track.length === 1 && writes.track[0].url === `${SHOP}/product/dinosaur-backpack-43000003`, 'new product: POST /api/extension/track with this page');
  check(writes.track[0].targetPrice === 12 && writes.track[0].title === 'Dinosaur Backpack', 'new product: name and Goal are sent');
  check((await labelOf(fresh)) === '✓ Tracked', 'new product: the button now says ✓ Tracked');

  // 5b. Not tracked: attach this shop link to a product the user already has.
  const attach = await context.newPage();
  await attach.goto(`${SHOP}/product/dinosaur-backpack-43000099/`);
  await waitControl(attach);
  await settle(attach, 600);
  await control(attach).first().click();
  await attach.locator(`${PANEL} [role=tab]`, { hasText: 'Add to existing' }).click();
  await attach.locator(`${PANEL} .pt-result`).first().waitFor({ timeout: 5000 });
  check((await attach.locator(`${PANEL} .pt-result`).count()) === 3, 'existing: your products are listed');
  check(writes.products[0] && writes.products[0].url === `${SHOP}/product/dinosaur-backpack-43000099`, 'existing: the list is asked for with this page link');
  const confirm = attach.locator(`${PANEL} .pt-btn`, { hasText: 'Add to this product' });
  check(await confirm.isDisabled(), 'existing: nothing is added until a product is picked');
  await attach.locator(`${PANEL} #pt-ext-search`).fill('train');
  await attach.waitForFunction(
    () => document.querySelector('#pt-ext-root').shadowRoot.querySelectorAll('.pt-result').length === 1,
    null,
    { timeout: 5000 }
  );
  check(writes.products.some((p) => p.q === 'train'), 'existing: typing searches your products');
  await attach.locator(`${PANEL} .pt-result`).first().click();
  check(await confirm.isEnabled(), 'existing: picking a product enables Add');
  await shot(attach, 'panel-existing-1280x800.png');
  await confirm.click();
  await attach.locator(`${PANEL} .pt-badge-good`).waitFor({ timeout: 5000 });
  check(
    writes.attach.length === 1 &&
      writes.attach[0].productId === 'a1' &&
      writes.attach[0].url === `${SHOP}/product/dinosaur-backpack-43000099`,
    'existing: POST /api/extension/attach with the product and this page link'
  );
  check((await attach.locator(`${PANEL} .pt-title`).innerText()) === 'Wooden Train Set', 'existing: the panel then shows that product as tracked');
  check(writes.track.length === 1, 'existing: no new product is created');

  // 6. A listing page gets no button and no lookup.
  const listing = await context.newPage();
  const beforeListing = lookups.length;
  await listing.goto(`${SHOP}/search/?q=bluey`);
  await settle(listing, 1500);
  check(lookups.length === beforeListing, 'listing page: no lookup');
  check((await listing.locator(`${INLINE}, ${FAB}`).filter({ visible: true }).count()) === 0, 'listing page: no button and no tab');

  // 7. Placement rules: title when there is no price, the real price among look-alikes,
  //    and the edge tab only when there is nowhere better.
  const titleOnly = await context.newPage();
  await titleOnly.goto(`${SHOP}/product/title-only-43000004/`);
  await waitControl(titleOnly);
  check(
    await titleOnly.evaluate(() => document.getElementById('pt-ext-inline')?.previousElementSibling?.tagName === 'H1'),
    'no price on the page: the button goes after the title'
  );

  const decoy = await context.newPage();
  await decoy.goto(`${SHOP}/product/decoy-43000005/`);
  await waitControl(decoy);
  check(
    await decoy.evaluate(() => document.getElementById('pt-ext-inline')?.previousElementSibling?.id === 'shop-price' ||
      document.getElementById('pt-ext-inline')?.previousElementSibling?.id === 'now-price'),
    'struck-through, related-product and far-down prices are not picked'
  );

  const bare = await context.newPage();
  await bare.goto(`${SHOP}/product/bare-43000006/`);
  await bare.locator(FAB).waitFor({ state: 'visible', timeout: 15000 });
  check((await bare.locator(INLINE).count()) === 0, 'no price and no title: the right-edge tab is used instead');
  await bare.locator(FAB).click();
  await bare.locator(PANEL).waitFor({ state: 'visible' });
  check(true, 'the right-edge tab still opens the panel');
  await shot(bare, 'tab-fallback-1280x800.png');

  // 8. A narrow window (about 390px): the button is there and the panel is a sheet at the bottom.
  const phone = await context.newPage();
  await phone.setViewportSize({ width: 390, height: 844 });
  await phone.goto(`${SHOP}/product/dinosaur-backpack-43000007/`);
  await waitControl(phone);
  await settle(phone, 600);
  await shot(phone, 'button-390x844.png');
  await control(phone).first().click();
  await phone.locator(`${PANEL} button[type=submit]`).waitFor({ timeout: 5000 });
  const sheet = await phone.locator(PANEL).boundingBox();
  check(sheet && sheet.x >= 0 && sheet.x + sheet.width <= 390 && sheet.y + sheet.height <= 844, 'narrow window: the panel fits inside 390px');
  await shot(phone, 'panel-new-390x844.png');
  await phone.locator(`${PANEL} [role=tab]`, { hasText: 'Add to existing' }).click();
  await phone.locator(`${PANEL} .pt-result`).first().waitFor({ timeout: 5000 });
  await shot(phone, 'panel-existing-390x844.png');

  // 8b. Dark mode check at 390px and desktop width.
  await phone.emulateMedia({ colorScheme: 'dark' });
  await shot(phone, 'panel-existing-dark-390x844.png');
  await phone.setViewportSize({ width: 1280, height: 800 });
  await shot(phone, 'panel-existing-dark-1280x800.png');
  await phone.emulateMedia({ colorScheme: 'light' });
  await phone.setViewportSize({ width: 390, height: 844 });

  await setToken(worker, '');
  await phone.reload();
  await waitControl(phone);
  await control(phone).first().click();
  await phone.locator(`${PANEL} .pt-btn`, { hasText: 'Sign in to PriceTracker' }).waitFor({ timeout: 5000 });
  await shot(phone, 'panel-signed-out-390x844.png');
} finally {
  await context.close();
  mockSite.close();
  rmSync(profile, { recursive: true, force: true });
  rmSync(path.dirname(extensionDir), { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
