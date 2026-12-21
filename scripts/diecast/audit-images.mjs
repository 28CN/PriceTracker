import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = process.cwd();
const OUT_DIR = path.resolve(ROOT, 'public/diecast');
const BOARD_PATH = path.resolve(ROOT, 'src/data/diecast-board.json');

export const DIM_P95_THRESHOLD = 205;
export const DIM_MEAN_THRESHOLD = 105;

/**
 * Computes perceived luminance statistics (0–255) across RGB pixels using zero LLM tokens.
 */
export async function measureExposure(input) {
  const image = sharp(input).rotate().ensureAlpha();
  const { data, info } = await image
    .resize({ width: 256, height: 256, fit: 'inside', withoutEnlargement: true })
    .raw()
    .toBuffer({ resolveWithObject: true });

  const histogram = new Uint32Array(256);
  let sum = 0;
  let count = 0;

  for (let i = 0; i < data.length; i += info.channels) {
    const a = info.channels >= 4 ? data[i + 3] : 255;
    if (a < 24) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const lum = Math.min(255, Math.max(0, Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b)));
    histogram[lum] += 1;
    sum += lum;
    count += 1;
  }

  const total = count || 1;
  const mean = sum / total;

  function percentile(p) {
    const target = Math.floor(total * p);
    let acc = 0;
    for (let v = 0; v < 256; v += 1) {
      acc += histogram[v];
      if (acc >= target) return v;
    }
    return 255;
  }

  const p50 = percentile(0.5);
  const p95 = percentile(0.95);
  const p99 = percentile(0.99);

  const meta = await sharp(input).metadata();
  const width = meta.width ?? info.width;
  const height = meta.height ?? info.height;

  return {
    width,
    height,
    mean: Math.round(mean),
    p50,
    p95,
    p99,
    isDim: p95 < DIM_P95_THRESHOLD || (mean < DIM_MEAN_THRESHOLD && p99 < 245)
  };
}

async function main() {
  const boardRaw = await readFile(BOARD_PATH, 'utf8');
  const board = JSON.parse(boardRaw);
  const referenced = new Set();
  const missing = [];

  for (const item of board.items) {
    if (!item.image) continue;
    const base = path.basename(item.image);
    referenced.add(base);
  }

  const files = (await readdir(OUT_DIR))
    .filter((f) => f.endsWith('.webp'))
    .sort();
  const fileSet = new Set(files);

  for (const base of referenced) {
    if (!fileSet.has(base)) missing.push(base);
  }
  const orphans = files.filter((f) => !referenced.has(f));

  const dim = [];
  const aspectOutliers = [];

  for (const file of files) {
    const fullPath = path.join(OUT_DIR, file);
    const stats = await measureExposure(fullPath);
    if (stats.isDim) {
      dim.push({ file, ...stats });
    }
    const ratio = stats.width / (stats.height || 1);
    if (ratio > 2.2 || ratio < 0.45) {
      aspectOutliers.push({ file, width: stats.width, height: stats.height, ratio: ratio.toFixed(2) });
    }
  }

  console.log(`Audited ${files.length} WebPs (${referenced.size} referenced in board)`);
  if (missing.length > 0) {
    console.warn(`MISSING (${missing.length}):`, missing.join(', '));
  }
  if (orphans.length > 0) {
    console.warn(`ORPHAN (${orphans.length}):`, orphans.join(', '));
  }
  if (dim.length > 0) {
    console.warn(`DIM (${dim.length}):`);
    for (const d of dim.sort((a, b) => a.p95 - b.p95)) {
      console.warn(`  [DIM] ${d.file} mean=${d.mean} p50=${d.p50} p95=${d.p95} p99=${d.p99} (${d.width}x${d.height})`);
    }
  } else {
    console.log('Exposure check: 0 dim images.');
  }
  if (aspectOutliers.length > 0) {
    console.log(`Aspect outliers (${aspectOutliers.length}):`);
    for (const o of aspectOutliers) {
      console.log(`  [RATIO] ${o.file} ${o.width}x${o.height} (ratio=${o.ratio})`);
    }
  }

  if (missing.length > 0) {
    process.exitCode = 1;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
