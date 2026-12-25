import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { SUPPORTED_RETAILERS } from '@/lib/retailerMeta';

const root = process.cwd();
const SITE_ORIGIN = 'https://pricetracker-au.vercel.app';
// Every shop the site names, including shops without a dedicated price crawler (JB Hi-Fi, Officeworks, ...).
const expectedShopPatterns = Array.from(new Set(SUPPORTED_RETAILERS.map(({ domain }) => domain))).map(
  (domain) => `https://*.${domain}/*`
);
const EXTRA_SHOP_DOMAINS = [
  'amazon.com.au', 'ebay.com.au', 'myer.com.au', 'davidjones.com', 'catch.com.au',
  'jbhifi.com.au', 'officeworks.com.au', 'harveynorman.com.au', 'thegoodguys.com.au',
  'danmurphys.com.au', 'petbarn.com.au', 'toyworld.co.nz', 'amazon.com'
];
for (const domain of EXTRA_SHOP_DOMAINS) {
  if (!expectedShopPatterns.includes(`https://*.${domain}/*`)) expectedShopPatterns.push(`https://*.${domain}/*`);
}

describe('Chrome extension', () => {
  const manifest = JSON.parse(readFileSync(path.join(root, 'extension/manifest.json'), 'utf8'));

  it('is Manifest V3 v1.2.0 with scoped storage, site, and supported-shop permissions', () => {
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.version).toBe('1.2.0');
    expect([...manifest.permissions].sort()).toEqual([
      'activeTab',
      'contextMenus',
      'scripting',
      'storage'
    ]);
    expect([...manifest.host_permissions].sort()).toEqual([`${SITE_ORIGIN}/*`, ...expectedShopPatterns].sort());
    expect(manifest.content_scripts).toHaveLength(2);
    expect(manifest.content_scripts[0]).toMatchObject({
      matches: [`${SITE_ORIGIN}/*`],
      js: ['site-bridge.js'],
      run_at: 'document_idle'
    });
    expect(manifest.content_scripts[1]).toMatchObject({
      matches: expect.arrayContaining(expectedShopPatterns),
      js: ['panel-ui.js', 'shop-panel.js'],
      run_at: 'document_idle'
    });
    expect(manifest.action.default_popup).toBeUndefined();
  });

  it('points at the live site by default across all extension scripts', () => {
    for (const rel of ['extension/background.js', 'extension/site-bridge.js', 'extension/shop-panel.js']) {
      const code = readFileSync(path.join(root, rel), 'utf8');
      expect(code).toContain(`const SITE = '${SITE_ORIGIN}';`);
    }
  });

  it('ships versioned and unversioned zips matching the extension folder', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'pt-zip-'));
    try {
      const fresh = path.join(dir, 'fresh.zip');
      execFileSync('node', ['scripts/build-extension.mjs'], {
        cwd: root,
        env: { ...process.env, PT_EXT_OUT: fresh }
      });
      const freshBytes = readFileSync(fresh);
      const unversioned = readFileSync(path.join(root, 'public/pricetracker-extension.zip'));
      const versioned = readFileSync(
        path.join(root, `public/pricetracker-extension-${manifest.version}.zip`)
      );
      expect(unversioned.equals(freshBytes)).toBe(true);
      expect(versioned.equals(freshBytes)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('Userscript fallback', () => {
  const source = readFileSync(path.join(root, 'userscript/pricetracker.user.js'), 'utf8');
  const shipped = readFileSync(path.join(root, 'public/pricetracker.user.js'), 'utf8');

  it('declares required Tampermonkey/Violentmonkey metadata, @connect, and all supported shop matches', () => {
    expect(source).toContain('@name         PriceTracker — Track from shops');
    expect(source).toContain('@version      1.2.0');
    expect(source).toContain('@license      MIT');
    expect(source).toContain('@grant        GM_xmlhttpRequest');
    expect(source).toContain('@grant        GM_setValue');
    expect(source).toContain('@grant        GM_getValue');
    expect(source).toContain('@grant        GM_deleteValue');
    expect(source).toContain('@connect      pricetracker-au.vercel.app');
    expect(source).toContain('@downloadURL  https://pricetracker-au.vercel.app/pricetracker.user.js');
    expect(source).toContain('@updateURL    https://pricetracker-au.vercel.app/pricetracker.user.js');
    expect(source).toContain(`@match        ${SITE_ORIGIN}/*`);
    for (const pattern of expectedShopPatterns) {
      expect(source).toContain(`@match        ${pattern}`);
    }
  });

  it('matches the copy shipped in public/pricetracker.user.js and embeds extension/panel-ui.js', () => {
    expect(shipped).toBe(source);
    expect(source).toContain('globalThis.__PT_PANEL__ = { mount, looksLikeProductPage };');
    expect(source).toContain('Only one price so far.');
    expect(source).toContain('isConnected()');
  });

  it('wires pre-click tracked state and single-price note in extension scripts', () => {
    const panelUi = readFileSync(path.join(root, 'extension/panel-ui.js'), 'utf8');
    const shopPanel = readFileSync(path.join(root, 'extension/shop-panel.js'), 'utf8');
    expect(panelUi).toContain('Only one price so far.');
    expect(panelUi).toContain('prefetchLookup');
    expect(shopPanel).toContain('isConnected:');
  });
});
