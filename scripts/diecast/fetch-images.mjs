import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = process.cwd();
const SOURCES_PATH = path.resolve(ROOT, 'scripts/diecast/image-sources.json');
const OUT_DIR = path.resolve(ROOT, 'public/diecast');
const FORCE = process.argv.includes('--force');
const MAX_DIM = 800;
const CONCURRENCY = 4;

async function isNonEmptyFile(filePath) {
  try {
    const info = await stat(filePath);
    return info.isFile() && info.size > 1024;
  } catch {
    return false;
  }
}

export async function safeTrim(input) {
  const rotated = sharp(input).rotate();
  const meta = await rotated.metadata();
  try {
    const trimmedBuf = await sharp(input)
      .rotate()
      .trim({ threshold: 25 })
      .toBuffer();
    const tMeta = await sharp(trimmedBuf).metadata();
    if (
      tMeta.width &&
      tMeta.height &&
      meta.width &&
      meta.height &&
      tMeta.width >= meta.width * 0.35 &&
      tMeta.height >= meta.height * 0.35
    ) {
      return trimmedBuf;
    }
  } catch {
    // Keep untrimmed buffer if trim fails or detects uniform image.
  }
  return sharp(input).rotate().toBuffer();
}

async function fetchAndConvert(id, url) {
  const outPath = path.join(OUT_DIR, `${id}.webp`);
  if (!FORCE && (await isNonEmptyFile(outPath))) {
    return { id, status: 'skipped' };
  }

  const response = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; PriceTrackerDiecastSync/1.0)',
      Accept: 'image/avif,image/webp,image/png,image/jpeg,*/*;q=0.8'
    },
    signal: AbortSignal.timeout(15000)
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} for ${url}`);
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.startsWith('image/')) {
    throw new Error(`Non-image content-type "${contentType}" for ${url}`);
  }

  const input = Buffer.from(await response.arrayBuffer());
  if (input.length < 1024) {
    throw new Error(`Image too small (${input.length} bytes) for ${url}`);
  }

  const trimmed = await safeTrim(input);
  const output = await sharp(trimmed)
    .resize({
      width: MAX_DIM,
      height: MAX_DIM,
      fit: 'inside',
      withoutEnlargement: true
    })
    .webp({ quality: 80 })
    .toBuffer();

  if (output.length < 1024) {
    throw new Error(`Converted WebP too small (${output.length} bytes) for ${id}`);
  }

  await writeFile(outPath, output);
  return { id, status: 'fetched', bytes: output.length };
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  const raw = await readFile(SOURCES_PATH, 'utf8');
  const sources = JSON.parse(raw);
  const entries = Object.entries(sources).filter(([, url]) => typeof url === 'string' && url.startsWith('https://'));

  let fetched = 0;
  let skipped = 0;
  const failed = [];
  let cursor = 0;

  async function worker() {
    while (cursor < entries.length) {
      const idx = cursor++;
      const [id, url] = entries[idx];
      try {
        const res = await fetchAndConvert(id, url);
        if (res.status === 'fetched') {
          fetched += 1;
          console.log(`OK   ${id} (${Math.round(res.bytes / 1024)} kB)`);
        } else {
          skipped += 1;
        }
      } catch (err) {
        failed.push({ id, url, error: err instanceof Error ? err.message : String(err) });
        console.warn(`FAIL ${id}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

  console.log(`\nSummary: ${fetched} fetched, ${skipped} skipped, ${failed.length} failed (total ${entries.length})`);
  if (failed.length > 0) {
    process.exitCode = 1;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
