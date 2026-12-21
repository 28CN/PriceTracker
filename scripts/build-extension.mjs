// Builds public/pricetracker-extension-<version>.zip and public/pricetracker-extension.zip
// from extension/, and syncs the shared panel UI into userscript/pricetracker.user.js and
// public/pricetracker.user.js.
// PT_EXT_SITE=http://localhost:3101 builds a copy for local testing in a temp folder
// (never the shipped zip). PT_EXT_OUT=<file> writes the zip somewhere else (the unit test uses it).
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateRawSync } from 'node:zlib';

import sharp from 'sharp';

const DEFAULT_SITE = 'https://pricetracker-au.vercel.app';
const BEGIN_MARKER = '  // === BEGIN SHARED PANEL UI ===';
const END_MARKER = '  // === END SHARED PANEL UI ===';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'extension');
const site = process.env.PT_EXT_SITE;
const manifest = JSON.parse(readFileSync(path.join(src, 'manifest.json'), 'utf8'));
const version = manifest.version || '1.1.0';

// Toolbar icons come from the site's own icon.
mkdirSync(path.join(src, 'icons'), { recursive: true });
for (const size of [16, 32, 48, 128]) {
  const file = path.join(src, 'icons', `icon-${size}.png`);
  if (!existsSync(file) || process.env.PT_EXT_ICONS === '1') {
    await sharp(path.join(root, 'public', 'icon-512.png')).resize(size, size).png().toFile(file);
  }
}

function listFiles(dir, base = '') {
  return readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((entry) =>
      entry.isDirectory()
        ? listFiles(path.join(dir, entry.name), `${base}${entry.name}/`)
        : [`${base}${entry.name}`]
    );
}

function rewriteSiteEverywhere(dir, targetSite) {
  const normalizedTarget = targetSite.replace(/\/+$/, '');
  // Chrome MV3 match patterns forbid port numbers; strip any port for manifest.json.
  let manifestSitePattern = `${normalizedTarget}/*`;
  try {
    const parsed = new URL(normalizedTarget);
    manifestSitePattern = `${parsed.protocol}//${parsed.hostname}/*`;
  } catch {
    /* keep normalizedTarget */
  }
  for (const rel of listFiles(dir)) {
    if (!rel.endsWith('.js') && !rel.endsWith('.json')) continue;
    const full = path.join(dir, rel);
    const original = readFileSync(full, 'utf8');
    let updated = original.replaceAll(`const SITE = '${DEFAULT_SITE}';`, `const SITE = '${normalizedTarget}';`);
    if (rel === 'manifest.json') {
      updated = updated.replaceAll(`${DEFAULT_SITE}/*`, manifestSitePattern);
    }
    if (updated !== original) {
      writeFileSync(full, updated);
    }
  }
}

function syncUserscript() {
  const userscriptSrc = path.join(root, 'userscript', 'pricetracker.user.js');
  const panelUiPath = path.join(src, 'panel-ui.js');
  if (!existsSync(userscriptSrc) || !existsSync(panelUiPath)) return;

  const template = readFileSync(userscriptSrc, 'utf8');
  const startIdx = template.indexOf(BEGIN_MARKER);
  const endIdx = template.indexOf(END_MARKER);
  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
    throw new Error('userscript/pricetracker.user.js is missing shared panel UI markers');
  }
  const panelBody = readFileSync(panelUiPath, 'utf8')
    .trimEnd()
    .split('\n')
    .map((line) => (line ? `  ${line}` : ''))
    .join('\n');

  const synced =
    `${template.slice(0, startIdx + BEGIN_MARKER.length)}\n` +
    `${panelBody}\n` +
    `${template.slice(endIdx)}`;

  if (synced !== template) {
    writeFileSync(userscriptSrc, synced);
  }
  const publicDest = path.join(root, 'public', 'pricetracker.user.js');
  writeFileSync(publicDest, synced);
  console.log(`wrote ${path.relative(root, publicDest)}`);
}

const work = mkdtempSync(path.join(tmpdir(), 'pt-ext-'));
const staged = path.join(work, 'PriceTracker-extension');
cpSync(src, staged, { recursive: true });
if (site) {
  rewriteSiteEverywhere(staged, site);
  console.log(`local build for ${site}: ${staged}`);
  process.exit(0);
}

// A small zip writer (deflate), so the build needs no zip tool. Fixed timestamps keep it reproducible.
function zipFiles(dir, prefix) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  const DOS_TIME = 0;
  const DOS_DATE = (46 << 9) | (1 << 5) | 1; // 2026-01-01
  for (const rel of listFiles(dir)) {
    const name = Buffer.from(`${prefix}/${rel}`);
    const data = readFileSync(path.join(dir, rel));
    const packed = deflateRawSync(data, { level: 9 });
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(DOS_TIME, 10);
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(DOS_TIME, 12);
    central.writeUInt16LE(DOS_DATE, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, name, packed);
    centrals.push(central, name);
    offset += local.length + name.length + packed.length;
  }
  const centralBuf = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(centrals.length / 2, 8);
  end.writeUInt16LE(centrals.length / 2, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralBuf, end]);
}

const zipData = zipFiles(staged, 'PriceTracker-extension');
rmSync(work, { recursive: true, force: true });

if (process.env.PT_EXT_OUT) {
  writeFileSync(process.env.PT_EXT_OUT, zipData);
  console.log(`wrote ${path.relative(root, process.env.PT_EXT_OUT)}`);
} else {
  const unversioned = path.join(root, 'public', 'pricetracker-extension.zip');
  const versioned = path.join(root, 'public', `pricetracker-extension-${version}.zip`);
  writeFileSync(unversioned, zipData);
  writeFileSync(versioned, zipData);
  console.log(`wrote ${path.relative(root, unversioned)} and ${path.relative(root, versioned)}`);
  syncUserscript();
}
