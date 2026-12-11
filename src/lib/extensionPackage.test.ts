import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

const root = process.cwd();

describe('Chrome extension', () => {
  const manifest = JSON.parse(readFileSync(path.join(root, 'extension/manifest.json'), 'utf8'));

  it('is Manifest V3 with only small permissions and no host access', () => {
    expect(manifest.manifest_version).toBe(3);
    expect([...manifest.permissions].sort()).toEqual(['activeTab', 'contextMenus', 'scripting']);
    expect(manifest.host_permissions).toBeUndefined();
    expect(manifest.content_scripts).toBeUndefined();
  });

  it('opens the live site by default', () => {
    const background = readFileSync(path.join(root, 'extension/background.js'), 'utf8');
    expect(background).toContain("const SITE = 'https://pricetracker-au.vercel.app';");
  });

  it('ships a zip that matches the extension folder (run node scripts/build-extension.mjs after editing it)', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'pt-zip-'));
    try {
      const fresh = path.join(dir, 'fresh.zip');
      execFileSync('node', ['scripts/build-extension.mjs'], {
        cwd: root,
        env: { ...process.env, PT_EXT_OUT: fresh }
      });
      const shipped = readFileSync(path.join(root, 'public/pricetracker-extension.zip'));
      expect(shipped.equals(readFileSync(fresh))).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
