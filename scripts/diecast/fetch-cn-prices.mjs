import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { estimateCnPrice } from '../../src/lib/diecastCnPrice.ts';

const ROOT = process.cwd();
const BOARD_PATH = path.resolve(ROOT, 'src/data/diecast-board.json');
const QUERIES_PATH = path.resolve(ROOT, 'scripts/diecast/cn-price-queries.json');

const ACTOR_ID = 'unitbytes~goofish-xianyu-search-scraper';
const BATCH_SIZE = 32;
const MAX_ITEMS_PER_KEYWORD = 10;
const MAX_CHARGE_PER_BATCH_USD = 0.75;

function getArgValue(prefix) {
  const match = process.argv.find((a) => a.startsWith(prefix));
  return match ? match.slice(prefix.length) : null;
}

function normalizeRow(row) {
  const kw = row.searchKeyword || row.keyword || row.searchQuery || row.searchedAs || '';
  const price = row.priceCny ?? row.price;
  return {
    searchKeyword: String(kw).trim(),
    title: String(row.title ?? '').trim(),
    priceCny: Number(price),
    wantCount: Number(row.wantCount ?? row.wants ?? 0),
    isAuction: Boolean(row.isAuction),
    url: typeof row.url === 'string' ? row.url : undefined
  };
}

async function runApifyBatch(token, keywords, batchIndex) {
  const input = {
    keywords,
    detailLevel: 'summary',
    sortBy: 'relevance',
    maxItemsPerKeyword: MAX_ITEMS_PER_KEYWORD,
    maxItems: keywords.length * MAX_ITEMS_PER_KEYWORD,
    excludeAuctions: true
  };

  console.log(`\n[Batch ${batchIndex + 1}] Starting ${keywords.length} keywords on Xianyu (unitbytes)...`);
  const startRes = await fetch(
    `https://api.apify.com/v2/acts/${ACTOR_ID}/runs?maxTotalChargeUsd=${MAX_CHARGE_PER_BATCH_USD}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(input)
    }
  );
  if (!startRes.ok) {
    throw new Error(`Apify start failed (HTTP ${startRes.status}): ${await startRes.text()}`);
  }
  const startJson = await startRes.json();
  const runId = startJson.data.id;
  const datasetId = startJson.data.defaultDatasetId;
  console.log(`  runId=${runId} datasetId=${datasetId}`);

  let status = 'READY';
  let usageUsd = 0;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 8000));
    const pollRes = await fetch(`https://api.apify.com/v2/actor-runs/${runId}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!pollRes.ok) continue;
    const pollJson = await pollRes.json();
    status = pollJson.data.status;
    usageUsd = pollJson.data.usageTotalUsd ?? 0;
    process.stdout.write(`  poll ${attempt + 1}: ${status} ($${usageUsd.toFixed(4)})\n`);
    if (['SUCCEEDED', 'FAILED', 'ABORTED', 'TIMED-OUT'].includes(status)) {
      break;
    }
  }

  if (status !== 'SUCCEEDED' && status !== 'TIMED-OUT') {
    throw new Error(`Batch ${batchIndex + 1} ended with status ${status}`);
  }

  const dataRes = await fetch(
    `https://api.apify.com/v2/datasets/${datasetId}/items?clean=true`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (!dataRes.ok) {
    throw new Error(`Dataset fetch failed (HTTP ${dataRes.status})`);
  }
  const items = await dataRes.json();
  console.log(`  downloaded ${items.length} rows (cost=$${usageUsd.toFixed(4)})`);
  return { items, usageUsd, runId, status };
}

async function main() {
  const fromCacheDir = getArgValue('--from-cache=');
  const cacheDir = getArgValue('--cache=') || '/tmp/diecast-cn-cache';
  const idsArg = getArgValue('--ids=');
  const targetIds = idsArg
    ? new Set(idsArg.split(',').map((s) => s.trim()).filter(Boolean))
    : null;
  const dryRun = process.argv.includes('--dry-run');
  const checkedAt = new Date().toISOString().slice(0, 10);

  const allRules = JSON.parse(await readFile(QUERIES_PATH, 'utf8'));
  const rules = targetIds ? allRules.filter((r) => targetIds.has(r.id)) : allRules;
  const board = JSON.parse(await readFile(BOARD_PATH, 'utf8'));

  if (targetIds && rules.length === 0) {
    throw new Error(`No rules matched --ids=${idsArg}`);
  }

  let allRows = [];
  let totalCostUsd = 0;

  if (fromCacheDir) {
    console.log(`Loading cached Xianyu rows from ${fromCacheDir}...`);
    const mergedPath = path.join(fromCacheDir, 'merged-rows.json');
    const allPath = path.join(fromCacheDir, 'all-rows.json');
    let rawCache;
    try {
      rawCache = await readFile(mergedPath, 'utf8');
    } catch {
      rawCache = await readFile(allPath, 'utf8');
    }
    allRows = JSON.parse(rawCache);
    console.log(`Loaded ${allRows.length} cached rows ($0.00 Apify spend).`);
  } else {
    const token = process.env.APIFY_TOKEN;
    if (!token) {
      throw new Error('APIFY_TOKEN is required (or pass --from-cache=<dir>).');
    }
    await mkdir(cacheDir, { recursive: true });

    const keywords = [...new Set(rules.map((r) => r.query))];
    const batches = [];
    for (let i = 0; i < keywords.length; i += BATCH_SIZE) {
      batches.push(keywords.slice(i, i + BATCH_SIZE));
    }

    for (let b = 0; b < batches.length; b += 1) {
      const result = await runApifyBatch(token, batches[b], b);
      allRows.push(...result.items);
      totalCostUsd += result.usageUsd;
      await writeFile(
        path.join(cacheDir, `batch-${b + 1}.json`),
        JSON.stringify(result.items, null, 2)
      );
      if (totalCostUsd >= 1.5 && b < batches.length - 1) {
        console.warn(`Stopping early at $${totalCostUsd.toFixed(4)} safety cap.`);
        break;
      }
    }
    await writeFile(path.join(cacheDir, 'all-rows.json'), JSON.stringify(allRows, null, 2));
    console.log(`\nTotal Apify spend: $${totalCostUsd.toFixed(4)} across ${allRows.length} rows.`);
  }

  const byKeyword = new Map();
  for (const rawRow of allRows) {
    const row = normalizeRow(rawRow);
    const list = byKeyword.get(row.searchKeyword) ?? [];
    list.push(row);
    byKeyword.set(row.searchKeyword, list);
  }

  const ruleMap = new Map(rules.map((r) => [r.id, r]));
  let highCount = 0;
  let medCount = 0;
  let lowCount = 0;
  let nullCount = 0;
  let keptCount = 0;

  console.log('\n=== XIANYU PRICE AUDIT ===');
  for (const item of board.items) {
    const rule = ruleMap.get(item.id);
    if (!rule) continue;

    // On partial --ids runs or caches missing this keyword, keep existing verified value untouched.
    if (!byKeyword.has(rule.query) && (targetIds || fromCacheDir) && item.cnPriceRef) {
      keptCount += 1;
      continue;
    }

    const listings = byKeyword.get(rule.query) ?? [];
    const { ref, valid } = estimateCnPrice(listings, rule, checkedAt);

    if (ref) {
      if (ref.confidence === 'high') highCount += 1;
      else if (ref.confidence === 'medium') medCount += 1;
      else lowCount += 1;
      const sampleStr = valid
        .slice(0, 2)
        .map((v) => `¥${v.priceCny} ${v.title.replace(/\s+/g, ' ').slice(0, 28)}`)
        .join(' | ');
      console.log(
        `[${ref.confidence.toUpperCase().padEnd(6)}] ${item.id.padEnd(26)} ${String(valid.length).padStart(2)}/${String(listings.length).padStart(2)}  ¥${ref.priceCny} (${ref.lowCny}–${ref.highCny})  ${sampleStr}`
      );
    } else {
      nullCount += 1;
      console.log(
        `[NONE  ] ${item.id.padEnd(26)} ${String(valid.length).padStart(2)}/${String(listings.length).padStart(2)}  insufficient clean listings (${rule.query})`
      );
    }

    item.cnPriceRef = ref;
  }

  console.log(
    `\nSummary: high=${highCount}, medium=${medCount}, low=${lowCount}, none=${nullCount}, kept=${keptCount} (rules run=${rules.length})`
  );

  if (!dryRun) {
    await writeFile(BOARD_PATH, JSON.stringify(board, null, 2) + '\n');
    console.log(`Wrote verified cnPriceRef values to ${BOARD_PATH}`);
  } else {
    console.log('Dry run: did not modify diecast-board.json');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
