#!/usr/bin/env node
/**
 * Build src/data/catalogue.json from scripts/catalogue/packs.json.
 * Usage:
 *   node scripts/catalogue/build.mjs
 *   node scripts/catalogue/build.mjs --pack dairy
 *   node scripts/catalogue/build.mjs --shop coles --merge
 *   node scripts/catalogue/build.mjs --images
 *   node scripts/catalogue/build.mjs --images-only
 */

import { access, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

import {
  SHOP_DISPLAY_NAMES,
  parseAutobarn,
  parseBunnings,
  parseColes,
  parseKmart,
  parseRejectShopProduct,
  parseRejectShopSitemap,
  parseSupercheap,
  parseTarget,
  parseToyworld,
  parseWoolworths,
  pickMatch
} from './parse.mjs';
import { includePausedEnv, isPausedShop, loadPausedShops } from '../paused-shops.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const PACKS_PATH = path.join(__dirname, 'packs.json');
const OUT_PATH = path.join(ROOT, 'src/data/catalogue.json');
const IMAGES_DIR = path.join(ROOT, 'public/catalogue');

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const PAUSE_MS = 1500;
const IMAGE_PAUSE_MS = 1000;
const IMAGE_SIZE = 160;
const IMAGE_MAX_BYTES = 12 * 1024;
const IMAGE_WHITE = { r: 255, g: 255, b: 255, alpha: 1 };
const MAX_RETRIES = 2;
const COLES_CHALLENGE_WAIT_MS = 90_000;

const SHOP_PACING = {
  coles: { minMs: 6000, maxMs: 12000 },
  kmart: { minMs: 250, maxMs: 450 },
  rejectshop: { minMs: 200, maxMs: 350 }
};

const CHROME_HTML_HEADERS = {
  'User-Agent': USER_AGENT,
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
  'Accept-Language': 'en-AU,en-GB;q=0.9,en-US;q=0.8,en;q=0.7'
};

const RETAILER_TO_SHOP_KEY = Object.fromEntries(
  Object.entries(SHOP_DISPLAY_NAMES).map(([key, name]) => [name, key])
);

const BLOCKED_HOSTS = [
  'www.kmart.com.au',
  'kmart.com.au',
  'bigw.com.au',
  'repco.com.au',
  'ozbargain.com.au',
  'mitre10.com.au'
];

const BROWSER_BLOCKED_IMAGE_HOST = /(^|\.)woolworths\.media$|(^|\.)woolworths\.com\.au$|(^|\.)bigw\.com\.au$/i;

function isBlockedHost(url) {
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host === 'assets.kmart.com.au') return false;
    return BLOCKED_HOSTS.some((blocked) => host === blocked || host.endsWith(`.${blocked}`));
  } catch {
    return true;
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Per-shop serial queue enforcing per-shop pacing (no parallel requests per shop).
const shopQueues = new Map();
const shopLastAt = new Map();

function getShopPauseMs(shopKey) {
  const pacing = SHOP_PACING[shopKey];
  if (pacing) {
    return pacing.minMs + Math.floor(Math.random() * (pacing.maxMs - pacing.minMs + 1));
  }
  return PAUSE_MS;
}

function scheduleForShop(shopKey, task) {
  const prev = shopQueues.get(shopKey) || Promise.resolve();
  const next = prev.then(async () => {
    const last = shopLastAt.get(shopKey) || 0;
    if (last > 0) {
      const wait = getShopPauseMs(shopKey) - (Date.now() - last);
      if (wait > 0) await sleep(wait);
    }
    try {
      return await task();
    } finally {
      shopLastAt.set(shopKey, Date.now());
    }
  });
  shopQueues.set(shopKey, next.catch(() => {}));
  return next;
}

async function fetchText(url, headers = {}) {
  if (isBlockedHost(url)) {
    throw new Error(`Refusing to fetch blocked host: ${url}`);
  }
  let lastError = null;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    if (attempt > 0) await sleep(PAUSE_MS * attempt);
    try {
      const response = await fetch(url, {
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-AU,en;q=0.9',
          ...headers
        },
        signal: AbortSignal.timeout(20000)
      });
      if (!response.ok) {
        lastError = new Error(`HTTP ${response.status} for ${url}`);
        if (response.status === 403 || response.status === 404) break;
        continue;
      }
      return await response.text();
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error(`Failed to fetch ${url}`);
}

let woolworthsCookie = null;
let woolworthsCookiePromise = null;

async function getWoolworthsCookie() {
  if (woolworthsCookie) return woolworthsCookie;
  if (!woolworthsCookiePromise) {
    woolworthsCookiePromise = scheduleForShop('woolworths', async () => {
      const response = await fetch('https://www.woolworths.com.au/', {
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'text/html,application/xhtml+xml,*/*;q=0.8',
          'Accept-Language': 'en-AU,en;q=0.9'
        },
        signal: AbortSignal.timeout(20000)
      });
      const cookies = response.headers.getSetCookie?.() || [];
      woolworthsCookie = cookies.map((c) => c.split(';')[0]).join('; ');
      return woolworthsCookie;
    });
  }
  return woolworthsCookiePromise;
}

const colesCookies = new Map();
let colesQueryCount = 0;

function storeCookies(jar, response) {
  const setCookies = response.headers.getSetCookie?.() || [];
  for (const raw of setCookies) {
    const pair = raw.split(';')[0]?.trim();
    if (!pair) continue;
    const eq = pair.indexOf('=');
    if (eq <= 0) continue;
    const name = pair.slice(0, eq).trim();
    const value = pair.slice(eq + 1).trim();
    if (name) jar.set(name, value);
  }
}

function formatCookieHeader(jar) {
  return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
}

async function fetchColesHtml(url) {
  if (isBlockedHost(url)) {
    throw new Error(`Refusing to fetch blocked host: ${url}`);
  }
  const headers = { ...CHROME_HTML_HEADERS };
  const cookieHeader = formatCookieHeader(colesCookies);
  if (cookieHeader) headers.Cookie = cookieHeader;

  const response = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(20000)
  });
  storeCookies(colesCookies, response);
  const html = await response.text();
  return { status: response.status, ok: response.ok, html };
}

const searchCache = new Map();
const challengedShops = new Set();

function looksLikeBotChallenge(html) {
  return (
    /<title[^>]*>\s*(?:Pardon Our Interruption|Just a moment|Access Denied)/i.test(html) ||
    /_Incapsula_Resource/i.test(html)
  );
}

export function isShopChallenged(shopKey) {
  return challengedShops.has(shopKey);
}

export function isBlockedStatusError(error) {
  if (!(error instanceof Error)) return false;
  return /^HTTP (?:403|429|503)\b/.test(error.message);
}

export async function searchShop(shopKey, query, options = {}) {
  const paused =
    options.pausedShops !== undefined
      ? isPausedShop(shopKey, options.pausedShops)
      : !includePausedEnv() && isPausedShop(shopKey);
  if (paused) {
    return [];
  }
  const retryColesOnChallenge = options.retryColesOnChallenge !== false;
  if (challengedShops.has(shopKey)) {
    throw new Error(`${SHOP_DISPLAY_NAMES[shopKey] || shopKey} returned an anti-bot challenge; skipping remaining searches`);
  }
  const cacheKey = `${shopKey}:${query.toLowerCase().trim()}`;
  if (searchCache.has(cacheKey)) return searchCache.get(cacheKey);

  const promise = (async () => {
    const q = encodeURIComponent(query);
    if (shopKey === 'woolworths') {
      const cookie = await getWoolworthsCookie();
      return scheduleForShop('woolworths', async () => {
        if (challengedShops.has(shopKey)) throw new Error('Skipped after anti-bot challenge');
        const text = await fetchText(
          `https://www.woolworths.com.au/apis/ui/Search/products?searchTerm=${q}&pageSize=10`,
          { Cookie: cookie, Accept: 'application/json' }
        );
        return parseWoolworths(JSON.parse(text));
      });
    }
    if (shopKey === 'coles') {
      return scheduleForShop('coles', async () => {
        if (challengedShops.has(shopKey)) throw new Error('Skipped after anti-bot challenge');
        colesQueryCount += 1;
        const seq = colesQueryCount;
        const url = `https://www.coles.com.au/search/products?q=${q}`;
        let res = await fetchColesHtml(url);
        let challenged = res.status === 403 || looksLikeBotChallenge(res.html);

        if (challenged && retryColesOnChallenge) {
          console.warn(
            `  [coles #${seq}] challenge page for "${query}" (HTTP ${res.status}); waiting ${COLES_CHALLENGE_WAIT_MS / 1000}s before retrying once...`
          );
          await sleep(COLES_CHALLENGE_WAIT_MS);
          res = await fetchColesHtml(url);
          challenged = res.status === 403 || looksLikeBotChallenge(res.html);
        }

        if (challenged) {
          challengedShops.add('coles');
          throw new Error(`Coles returned anti-bot challenge page (HTTP ${res.status})`);
        }
        if (!res.ok) {
          throw new Error(`HTTP ${res.status} for ${url}`);
        }
        const parsed = parseColes(res.html);
        console.log(`  [coles #${seq}] "${query}" -> ${parsed.length} results (cookies: ${colesCookies.size})`);
        return parsed;
      });
    }
    if (shopKey === 'bunnings') {
      return scheduleForShop('bunnings', async () => {
        if (challengedShops.has(shopKey)) throw new Error('Skipped after anti-bot challenge');
        let html;
        try {
          html = await fetchText(`https://www.bunnings.com.au/search/products?q=${q}`);
        } catch (error) {
          if (isBlockedStatusError(error)) {
            challengedShops.add('bunnings');
            const status = error.message.match(/^HTTP (\d+)/)?.[1] || '403';
            throw new Error(`Bunnings blocked the search (HTTP ${status})`);
          }
          throw error;
        }
        if (looksLikeBotChallenge(html)) {
          challengedShops.add('bunnings');
          throw new Error('Bunnings returned anti-bot challenge page');
        }
        return parseBunnings(html);
      });
    }
    if (shopKey === 'supercheapauto') {
      return scheduleForShop('supercheapauto', async () => {
        if (challengedShops.has(shopKey)) throw new Error('Skipped after anti-bot challenge');
        const html = await fetchText(`https://www.supercheapauto.com.au/search?q=${q}`);
        if (looksLikeBotChallenge(html)) {
          challengedShops.add('supercheapauto');
          throw new Error('Supercheap Auto returned anti-bot challenge page');
        }
        return parseSupercheap(html);
      });
    }
    if (shopKey === 'autobarn') {
      return scheduleForShop('autobarn', async () => {
        if (challengedShops.has(shopKey)) throw new Error('Skipped after anti-bot challenge');
        const html = await fetchText(`https://autobarn.com.au/ab/search/?text=${q}`);
        if (looksLikeBotChallenge(html)) {
          challengedShops.add('autobarn');
          throw new Error('Autobarn returned anti-bot challenge page');
        }
        return parseAutobarn(html);
      });
    }
    if (shopKey === 'toyworld') {
      return scheduleForShop('toyworld', async () => {
        if (challengedShops.has(shopKey)) throw new Error('Skipped after anti-bot challenge');
        const text = await fetchText(
          `https://www.toyworld.com.au/search/suggest.json?q=${q}&resources[type]=product&resources[limit]=10`,
          { Accept: 'application/json' }
        );
        return parseToyworld(JSON.parse(text));
      });
    }
    if (shopKey === 'target') {
      return scheduleForShop('target', async () => {
        if (challengedShops.has(shopKey)) throw new Error('Skipped after anti-bot challenge');
        const html = await fetchText(`https://www.target.com.au/search?text=${q}`);
        if (looksLikeBotChallenge(html)) {
          challengedShops.add('target');
          throw new Error('Target returned anti-bot challenge page');
        }
        return parseTarget(html);
      });
    }
    if (shopKey === 'kmart') {
      return scheduleForShop('kmart', async () => {
        if (challengedShops.has(shopKey)) throw new Error('Skipped after anti-bot challenge');
        const text = await fetchText(
          `https://ac.cnstrc.com/search/${q}?key=key_GZTqlLr41FS2p7AY&num_results_per_page=12&section=Products`,
          { Accept: 'application/json' }
        );
        return parseKmart(JSON.parse(text));
      });
    }
    if (shopKey === 'rejectshop') {
      const sitemapEntries = await getRejectShopSitemap();
      const qTokens = query
        .toLowerCase()
        .replace(/['’]/g, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim()
        .split(/\s+/)
        .filter((t) => t.length >= 2);
      if (qTokens.length === 0 || sitemapEntries.length === 0) return [];

      const ranked = [];
      for (const entry of sitemapEntries) {
        const slugWords = new Set(entry.slug.split('-'));
        let score = 0;
        let matched = 0;
        for (const token of qTokens) {
          if (slugWords.has(token)) {
            score += 3;
            matched += 1;
          } else if (entry.slug.includes(token)) {
            score += 1;
            matched += 1;
          }
        }
        if (matched > 0) {
          ranked.push({ entry, matched, score });
        }
      }
      ranked.sort((a, b) => {
        if (b.matched !== a.matched) return b.matched - a.matched;
        if (b.score !== a.score) return b.score - a.score;
        return a.entry.slug.length - b.entry.slug.length;
      });

      const results = [];
      for (const candidate of ranked.slice(0, 4)) {
        const parsed = await scheduleForShop('rejectshop', async () => {
          const html = await fetchText(candidate.entry.url, CHROME_HTML_HEADERS);
          return parseRejectShopProduct(html, candidate.entry.url);
        }).catch(() => null);
        if (parsed) results.push(parsed);
      }
      return results;
    }
    throw new Error(`Unsupported searchable shop: ${shopKey}`);
  })();

  searchCache.set(cacheKey, promise);
  return promise;
}

let rejectShopSitemapPromise = null;
async function getRejectShopSitemap() {
  if (!rejectShopSitemapPromise) {
    rejectShopSitemapPromise = scheduleForShop('rejectshop', async () => {
      const xml = await fetchText('https://www.rejectshop.com.au/api/sitemap/products.xml', CHROME_HTML_HEADERS);
      return parseRejectShopSitemap(xml);
    });
  }
  return rejectShopSitemapPromise;
}

function preferBrowserImage(images) {
  const valid = images.filter((u) => {
    if (typeof u !== 'string') return false;
    if (u.startsWith('/catalogue/')) return true;
    return u.startsWith('https://') && !isBlockedHost(u);
  });
  const friendly = valid.find((u) => {
    if (u.startsWith('/catalogue/')) return true;
    try {
      return !BROWSER_BLOCKED_IMAGE_HOST.test(new URL(u).hostname);
    } catch {
      return false;
    }
  });
  return friendly || valid[0] || null;
}

async function fileExists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function encodeCatalogueThumb(inputBuffer) {
  const qualities = [70, 58, 46, 35];
  let output = null;
  for (const quality of qualities) {
    output = await sharp(inputBuffer, { animated: false })
      .rotate()
      .resize(IMAGE_SIZE, IMAGE_SIZE, { fit: 'contain', background: IMAGE_WHITE })
      .flatten({ background: IMAGE_WHITE })
      .webp({ quality })
      .toBuffer();
    if (output.length <= IMAGE_MAX_BYTES) {
      return output;
    }
  }
  return output;
}

async function downloadCatalogueImages(items, { packFilter = null } = {}) {
  await mkdir(IMAGES_DIR, { recursive: true });

  let saved = 0;
  let existingCount = 0;
  let failed = 0;
  let skippedBlocked = 0;
  let noImage = 0;
  let fetchedAny = false;

  for (const item of items) {
    if (packFilter && !(item.packIds || []).includes(packFilter)) {
      continue;
    }

    const rawImage = typeof item.image === 'string' ? item.image.trim() : '';
    if (!rawImage) {
      item.image = null;
      noImage += 1;
      continue;
    }

    if (!/^[a-z0-9_-]+$/i.test(item.id)) {
      console.warn(`  [images] skipping invalid item id "${item.id}"`);
      item.image = null;
      failed += 1;
      continue;
    }

    const relPath = `/catalogue/${item.id}.webp`;
    const destPath = path.join(IMAGES_DIR, `${item.id}.webp`);

    if (rawImage.startsWith('/catalogue/')) {
      if (await fileExists(destPath)) {
        item.image = relPath;
        existingCount += 1;
      } else {
        item.image = null;
        failed += 1;
      }
      continue;
    }

    if (!rawImage.startsWith('https://') && !rawImage.startsWith('http://')) {
      item.image = null;
      failed += 1;
      continue;
    }

    if (!includePausedEnv() && isPausedShop(rawImage)) {
      skippedBlocked += 1;
      continue;
    }

    if (isBlockedHost(rawImage)) {
      console.warn(`  [images] skipping blocked host for ${item.id}: ${rawImage}`);
      item.image = null;
      skippedBlocked += 1;
      continue;
    }

    if (fetchedAny) {
      await sleep(IMAGE_PAUSE_MS);
    }
    fetchedAny = true;

    try {
      const response = await fetch(rawImage, {
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
          'Accept-Language': 'en-AU,en;q=0.9'
        },
        signal: AbortSignal.timeout(20000)
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      if (contentType && !contentType.startsWith('image/') && !contentType.includes('octet-stream')) {
        throw new Error(`Unexpected content-type: ${contentType}`);
      }

      const inputBuffer = Buffer.from(await response.arrayBuffer());
      if (inputBuffer.length === 0) {
        throw new Error('Empty image body');
      }

      const output = await encodeCatalogueThumb(inputBuffer);
      await writeFile(destPath, output);
      item.image = relPath;
      saved += 1;
      console.log(`  [images] ${item.id}.webp (${(output.length / 1024).toFixed(1)} KB)`);
    } catch (error) {
      console.warn(
        `  [images] failed ${item.id} (${rawImage}): ${error instanceof Error ? error.message : String(error)}`
      );
      item.image = null;
      failed += 1;
    }
  }

  let totalBytes = 0;
  let totalFiles = 0;
  for (const item of items) {
    if (typeof item.image === 'string' && item.image.startsWith('/catalogue/')) {
      const filePath = path.join(ROOT, 'public', item.image.replace(/^\/+/, ''));
      try {
        const info = await stat(filePath);
        totalBytes += info.size;
        totalFiles += 1;
      } catch {
        // Ignore missing file during summary.
      }
    }
  }

  console.log(
    `\nImages: saved=${saved}, existing=${existingCount}, failed=${failed}, blocked=${skippedBlocked}, none=${noImage}; hosted=${totalFiles} (${(totalBytes / 1024).toFixed(1)} KB)`
  );
  return { saved, existingCount, failed, skippedBlocked, noImage, totalFiles, totalBytes };
}

function parseArgs(argv) {
  let packFilter = null;
  const shopKeys = [];
  let merge = false;
  let images = false;
  let imagesOnly = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--pack') {
      const val = argv[i + 1];
      if (!val || val.startsWith('--')) {
        throw new Error('--pack requires a pack id');
      }
      packFilter = val;
      i += 1;
    } else if (arg === '--shop') {
      const val = argv[i + 1];
      if (!val || val.startsWith('--')) {
        throw new Error('--shop requires a shop key');
      }
      shopKeys.push(val.toLowerCase());
      i += 1;
    } else if (arg === '--merge') {
      merge = true;
    } else if (arg === '--images') {
      images = true;
    } else if (arg === '--images-only') {
      imagesOnly = true;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  for (const key of shopKeys) {
    if (!SHOP_DISPLAY_NAMES[key]) {
      throw new Error(
        `Unknown shop key "${key}". Valid keys: ${Object.keys(SHOP_DISPLAY_NAMES).join(', ')}`
      );
    }
  }

  return {
    packFilter,
    shopFilter: shopKeys.length > 0 ? new Set(shopKeys) : null,
    merge,
    images,
    imagesOnly
  };
}

async function resolveShopEntry(shopKey, spec, pausedShops) {
  const retailer = SHOP_DISPLAY_NAMES[shopKey];
  if (!retailer) {
    throw new Error(`Unknown shop key: ${shopKey}`);
  }
  if (spec.url) {
    return {
      link: {
        retailer,
        url: spec.url,
        price: null,
        size: null
      },
      image: null
    };
  }
  if (!spec.query) return null;
  if (isPausedShop(shopKey, pausedShops)) {
    return { paused: true, shopKey, retailer };
  }
  try {
    const candidates = await searchShop(shopKey, spec.query, { pausedShops });
    const chosen = pickMatch(candidates, spec.must || [], spec.exclude || []);
    if (!chosen) {
      return { missed: { shopKey, retailer, query: spec.query, must: spec.must || [], count: candidates.length } };
    }
    return {
      link: {
        retailer,
        url: chosen.url,
        price: chosen.price ?? null,
        size: chosen.size ?? null
      },
      image: chosen.image ?? null
    };
  } catch (error) {
    return {
      missed: {
        shopKey,
        retailer,
        query: spec.query,
        error: error instanceof Error ? error.message : String(error)
      }
    };
  }
}

async function buildPack(pack, misses, { shopFilter, merge, existingItemsById, pausedShops }) {
  const builtItems = [];

  for (const item of pack.items) {
    const existingItem = existingItemsById.get(item.id) || null;
    const allEntries = Object.entries(item.shops || {});
    const targetEntries = shopFilter
      ? allEntries.filter(([shopKey]) => shopFilter.has(shopKey))
      : allEntries;

    if (merge && shopFilter && targetEntries.length === 0) {
      if (existingItem) {
        builtItems.push({ dropped: false, item: existingItem });
      } else {
        builtItems.push({ dropped: true, id: item.id, name: item.name });
      }
      continue;
    }

    const resolved = await Promise.all(
      targetEntries.map(([shopKey, spec]) => resolveShopEntry(shopKey, spec, pausedShops))
    );

    const resolvedByRetailer = new Map();
    const newImages = [];

    for (const res of resolved) {
      if (!res || res.paused) continue;
      if (res.missed) {
        misses.push({ packId: pack.id, itemId: item.id, ...res.missed });
        continue;
      }
      if (res.link && !resolvedByRetailer.has(res.link.retailer)) {
        resolvedByRetailer.set(res.link.retailer, res.link);
      }
      if (res.image) newImages.push(res.image);
    }

    const links = [];
    const seenUrls = new Set();
    const addLink = (link) => {
      if (!link || seenUrls.has(link.url)) return;
      seenUrls.add(link.url);
      links.push(link);
    };

    const existingByRetailer = new Map();
    for (const link of existingItem?.links || []) {
      if (!existingByRetailer.has(link.retailer)) {
        existingByRetailer.set(link.retailer, link);
      }
    }

    if (merge && existingItem) {
      for (const [shopKey] of allEntries) {
        const retailer = SHOP_DISPLAY_NAMES[shopKey];
        if (!retailer) continue;
        if (resolvedByRetailer.has(retailer)) {
          addLink(resolvedByRetailer.get(retailer));
        } else if (existingByRetailer.has(retailer)) {
          addLink(existingByRetailer.get(retailer));
        }
      }

      // Preserve any existing links for retailers outside the requested shops.
      for (const link of existingItem.links || []) {
        const shopKey = RETAILER_TO_SHOP_KEY[link.retailer];
        if (!shopFilter || !shopKey || !shopFilter.has(shopKey)) {
          addLink(link);
        }
      }
    } else {
      for (const [shopKey] of targetEntries) {
        const retailer = SHOP_DISPLAY_NAMES[shopKey];
        if (!retailer) continue;
        if (resolvedByRetailer.has(retailer)) {
          addLink(resolvedByRetailer.get(retailer));
        } else if (isPausedShop(shopKey, pausedShops) && existingByRetailer.has(retailer)) {
          addLink(existingByRetailer.get(retailer));
        }
      }
    }

    if (links.length === 0) {
      builtItems.push({ dropped: true, id: item.id, name: item.name });
      continue;
    }

    const candidateImages = [
      ...(merge && existingItem?.image?.startsWith('/catalogue/') ? [existingItem.image] : []),
      ...newImages,
      ...(merge && existingItem?.image ? [existingItem.image] : [])
    ];
    const packIds = merge && existingItem?.packIds
      ? Array.from(new Set([...existingItem.packIds, pack.id]))
      : [pack.id];

    builtItems.push({
      dropped: false,
      item: {
        id: item.id,
        name: item.name,
        packIds,
        image: preferBrowserImage(candidateImages),
        links
      }
    });
  }

  return builtItems;
}

async function main() {
  const { packFilter, shopFilter, merge, images, imagesOnly } = parseArgs(process.argv.slice(2));

  if (imagesOnly) {
    const existing = JSON.parse(await readFile(OUT_PATH, 'utf8'));
    await downloadCatalogueImages(existing.items || [], { packFilter });
    const json = `${JSON.stringify(existing, null, 2)}\n`;
    await writeFile(OUT_PATH, json, 'utf8');
    console.log(`Wrote ${OUT_PATH} (${(Buffer.byteLength(json) / 1024).toFixed(1)} KB)`);
    return;
  }

  const source = JSON.parse(await readFile(PACKS_PATH, 'utf8'));
  const targetPacks = packFilter
    ? source.packs.filter((p) => p.id === packFilter)
    : source.packs;

  if (packFilter && targetPacks.length === 0) {
    console.error(`Pack "${packFilter}" not found in packs.json`);
    process.exit(1);
  }

  const pausedShops = includePausedEnv() ? [] : loadPausedShops();
  if (pausedShops.length > 0) {
    console.log(`Paused shops: ${pausedShops.join(', ')} (see paused-shops.json)`);
  }

  let existing = null;
  if (packFilter || merge || pausedShops.length > 0) {
    try {
      existing = JSON.parse(await readFile(OUT_PATH, 'utf8'));
    } catch {
      existing = null;
    }
  }

  const existingItemsById = new Map((existing?.items || []).map((item) => [item.id, item]));
  const misses = [];
  const dropped = [];
  const itemsById = new Map();
  const packsOut = [];

  if (existing && packFilter) {
    for (const item of existing.items || []) {
      const remainingPacks = (item.packIds || []).filter((id) => id !== packFilter);
      if (remainingPacks.length > 0) {
        itemsById.set(item.id, { ...item, packIds: remainingPacks });
      }
    }
  }

  // Run packs concurrently; per-shop queues guarantee serial per-shop pacing.
  const results = await Promise.all(
    targetPacks.map(async (pack) => {
      console.log(`Building pack: ${pack.id} (${pack.items.length} items)...`);
      const built = await buildPack(pack, misses, { shopFilter, merge, existingItemsById, pausedShops });
      return { pack, built };
    })
  );

  const builtPackMap = new Map();
  for (const { pack, built } of results) {
    const itemIds = [];
    for (const entry of built) {
      if (entry.dropped) {
        dropped.push({ packId: pack.id, id: entry.id, name: entry.name });
        continue;
      }
      const prev = itemsById.get(entry.item.id);
      if (prev) {
        const mergedPackIds = Array.from(new Set([...prev.packIds, ...entry.item.packIds, pack.id]));
        itemsById.set(entry.item.id, { ...entry.item, packIds: mergedPackIds });
      } else {
        itemsById.set(entry.item.id, entry.item);
      }
      itemIds.push(entry.item.id);
    }
    builtPackMap.set(pack.id, {
      id: pack.id,
      name: pack.name,
      icon: pack.icon,
      category: pack.category,
      itemIds
    });
  }

  for (const pack of source.packs) {
    if (builtPackMap.has(pack.id)) {
      packsOut.push(builtPackMap.get(pack.id));
    } else if (existing) {
      const prevPack = (existing.packs || []).find((p) => p.id === pack.id);
      if (prevPack) packsOut.push(prevPack);
    }
  }

  const nowIso = new Date().toISOString();
  const builtAtByShop = {};

  if ((merge || packFilter || pausedShops.length > 0) && existing) {
    if (existing.builtAtByShop && typeof existing.builtAtByShop === 'object') {
      Object.assign(builtAtByShop, existing.builtAtByShop);
    } else if (existing.builtAt) {
      for (const item of existing.items || []) {
        for (const link of item.links || []) {
          const shopKey = RETAILER_TO_SHOP_KEY[link.retailer];
          if (shopKey && !builtAtByShop[shopKey]) {
            builtAtByShop[shopKey] = existing.builtAt;
          }
        }
      }
    }
  }

  const shopsBuiltThisRun = shopFilter
    ? [...shopFilter]
    : [...new Set(targetPacks.flatMap((p) => p.items.flatMap((it) => Object.keys(it.shops || {}))))];
  for (const shopKey of shopsBuiltThisRun) {
    if (isPausedShop(shopKey, pausedShops)) continue;
    builtAtByShop[shopKey] = nowIso;
  }

  const output = {
    builtAt: nowIso,
    builtAtByShop,
    packs: packsOut,
    items: [...itemsById.values()]
  };

  if (images) {
    await downloadCatalogueImages(output.items, { packFilter });
  }

  await mkdir(path.dirname(OUT_PATH), { recursive: true });
  const json = `${JSON.stringify(output, null, 2)}\n`;
  await writeFile(OUT_PATH, json, 'utf8');

  console.log(`\nWrote ${OUT_PATH} (${(Buffer.byteLength(json) / 1024).toFixed(1)} KB)`);
  for (const pack of output.packs) {
    const counts = {};
    for (const id of pack.itemIds) {
      const item = itemsById.get(id);
      for (const link of item?.links || []) {
        counts[link.retailer] = (counts[link.retailer] || 0) + 1;
      }
    }
    console.log(`  ${pack.id.padEnd(12)} items=${String(pack.itemIds.length).padStart(2)}  ${JSON.stringify(counts)}`);
  }

  if (misses.length > 0) {
    console.warn(`\nMissed shop lookups (${misses.length}):`);
    for (const m of misses) {
      console.warn(
        `  - [${m.packId}/${m.itemId}] ${m.retailer}: "${m.query}" ${
          m.error ? `ERROR: ${m.error}` : `(0/${m.count} matched must=${JSON.stringify(m.must)})`
        }`
      );
    }
  }

  if (dropped.length > 0) {
    console.warn(`\nWARNING: Dropped items with zero links (${dropped.length}):`);
    for (const d of dropped) {
      console.warn(`  - [${d.packId}] ${d.id} (${d.name})`);
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
