#!/usr/bin/env node
/**
 * Daily series/keyword finder.
 *
 * Searches Australian shops for every distinct followed key in `deal_brand_prefs`,
 * records matching products in `series_finds`, and optionally auto-adds new finds
 * (first seen in the last 3 days, max 5 per user+key per run, never demo accounts)
 * to each user's "Followed" category.
 *
 * Usage:
 *   node scripts/finds/run.mjs
 *   node scripts/finds/run.mjs --dry-run
 *   FINDS_KEYS="hot wheels premium,matchbox moving parts" node scripts/finds/run.mjs --dry-run
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

import { isShopChallenged, searchShop } from '../catalogue/build.mjs';
import { SHOP_DISPLAY_NAMES } from '../catalogue/parse.mjs';
import { includePausedEnv, isPausedShop, loadPausedShops } from '../paused-shops.mjs';
import {
  AUTO_ADD_WINDOW_DAYS,
  MAX_AUTO_ADD_PER_USER_KEY,
  MAX_FOLLOW_KEYS,
  chooseFindChanges,
  filterActiveShops,
  parseFindsKeysEnv,
  pickDistinctFollows,
  planAutoAdds
} from './plan.mjs';

export const FAST_SHOPS = ['woolworths', 'toyworld', 'target', 'bunnings', 'supercheapauto'];
export const LAST_SHOPS = ['coles'];
export const ALL_SHOPS = [...FAST_SHOPS, ...LAST_SHOPS];
const FOLLOWED_CATEGORY_NAME = 'Followed';

function parseArgs(argv) {
  let dryRun = false;
  for (const arg of argv) {
    if (arg === '--dry-run') dryRun = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return { dryRun };
}

function createServiceClient() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.');
  }
  return createClient(url, key, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false
    }
  });
}

export async function searchOneShop(shopKey, label, options = {}) {
  const retailer = SHOP_DISPLAY_NAMES[shopKey] || shopKey;
  const paused =
    options.pausedShops !== undefined
      ? isPausedShop(shopKey, options.pausedShops)
      : !includePausedEnv() && isPausedShop(shopKey);
  if (paused) {
    return { shopKey, retailer, items: [], skipped: true, paused: true, challenged: false, error: null };
  }
  if (isShopChallenged(shopKey)) {
    return { shopKey, retailer, items: [], skipped: true, paused: false, challenged: true, error: null };
  }
  const searchFn = options.searchFn || searchShop;
  try {
    const raw = await searchFn(shopKey, label, { retryColesOnChallenge: false });
    const items = (raw || []).map((item) => ({ ...item, retailer }));
    return { shopKey, retailer, items, skipped: false, paused: false, challenged: false, error: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (isShopChallenged(shopKey)) {
      return { shopKey, retailer, items: [], skipped: true, paused: false, challenged: true, error: message };
    }
    return {
      shopKey,
      retailer,
      items: [],
      skipped: false,
      paused: false,
      challenged: false,
      error: message
    };
  }
}

async function resolveFollowedCategory(supabase, userId, cache) {
  if (cache.has(userId)) return cache.get(userId);
  const { data: existing, error: readError } = await supabase
    .from('categories')
    .select('id')
    .eq('owner_id', userId)
    .ilike('name', FOLLOWED_CATEGORY_NAME)
    .maybeSingle();

  if (readError) throw new Error(`Could not look up category for ${userId}: ${readError.message}`);
  if (existing?.id) {
    cache.set(userId, existing.id);
    return existing.id;
  }

  const { data: created, error: createError } = await supabase
    .from('categories')
    .insert({ name: FOLLOWED_CATEGORY_NAME, owner_id: userId })
    .select('id')
    .single();

  if (createError || !created?.id) {
    throw new Error(`Could not create "${FOLLOWED_CATEGORY_NAME}" category: ${createError?.message || 'unknown'}`);
  }
  cache.set(userId, created.id);
  return created.id;
}

async function main() {
  const { dryRun } = parseArgs(process.argv.slice(2));
  const envKeys = parseFindsKeysEnv(process.env.FINDS_KEYS || '', MAX_FOLLOW_KEYS);
  const useEnvOnly = dryRun && envKeys.length > 0;
  const supabase = useEnvOnly ? null : createServiceClient();

  let prefRows = [];
  let targets = envKeys;

  if (!useEnvOnly) {
    const { data, error } = await supabase
      .from('deal_brand_prefs')
      .select('user_id, brand_key, label, state, auto_add')
      .eq('state', 'follow');

    if (error) {
      throw new Error(`Could not load deal_brand_prefs: ${error.message}`);
    }
    prefRows = data || [];
    targets = envKeys.length > 0 ? envKeys : pickDistinctFollows(prefRows, MAX_FOLLOW_KEYS);
  }

  if (targets.length === 0) {
    console.log('Summary: keys=0 results=0 matched=0 new_finds=0 updated=0 auto_added=0');
    return;
  }

  const existingByKey = new Map();
  if (supabase) {
    const { data: existingRows, error: existingError } = await supabase
      .from('series_finds')
      .select('follow_key, url')
      .in(
        'follow_key',
        targets.map((t) => t.key)
      );

    if (existingError) {
      throw new Error(`Could not load existing series_finds: ${existingError.message}`);
    }
    for (const row of existingRows || []) {
      const set = existingByKey.get(row.follow_key) || new Set();
      set.add(row.url);
      existingByKey.set(row.follow_key, set);
    }
  }

  const nowIso = new Date().toISOString();
  const pausedShops = includePausedEnv() ? [] : loadPausedShops();
  const { active: activeFastShops, paused: pausedFast } = filterActiveShops(FAST_SHOPS, pausedShops);
  const { active: activeLastShops, paused: pausedLast } = filterActiveShops(LAST_SHOPS, pausedShops);
  const pausedInRun = new Set([...pausedFast, ...pausedLast]);
  if (pausedShops.length > 0) {
    console.log(`Paused shops: ${pausedShops.join(', ')} (see paused-shops.json)`);
  }

  const candidatesByKey = new Map(targets.map((t) => [t.key, []]));
  const shopStats = Object.fromEntries(
    ALL_SHOPS.map((s) => [s, { results: 0, errors: 0, challenged: false, paused: pausedInRun.has(s) }])
  );
  let totalRawResults = 0;

  const recordShopFailure = (res, label) => {
    if (res.paused) return;
    if (res.challenged) {
      if (!shopStats[res.shopKey].challenged) {
        shopStats[res.shopKey].challenged = true;
        const statusMatch = res.error?.match(/HTTP \d+/);
        const detail = statusMatch ? ` (${statusMatch[0]})` : '';
        console.warn(`  [${res.shopKey}] blocked by the shop${detail}; skipped for this run.`);
      }
      return;
    }
    if (res.error) {
      shopStats[res.shopKey].errors += 1;
      console.warn(`  [${res.shopKey}] "${label}": ${res.error}`);
    }
  };

  // Phase 1: fast shops (concurrent across shops; build.mjs enforces per-shop serial pacing).
  for (const target of targets) {
    const results = await Promise.all(
      activeFastShops.map((shopKey) => searchOneShop(shopKey, target.label, { pausedShops }))
    );
    const bucket = candidatesByKey.get(target.key);
    for (const res of results) {
      totalRawResults += res.items.length;
      shopStats[res.shopKey].results += res.items.length;
      recordShopFailure(res, target.label);
      bucket.push(...res.items);
    }
  }

  // Phase 2: Coles last, paced as in build.mjs, stops on first challenge.
  for (const target of targets) {
    for (const shopKey of activeLastShops) {
      if (isShopChallenged(shopKey)) {
        shopStats[shopKey].challenged = true;
        continue;
      }
      const res = await searchOneShop(shopKey, target.label, { pausedShops });
      totalRawResults += res.items.length;
      shopStats[shopKey].results += res.items.length;
      recordShopFailure(res, target.label);
      candidatesByKey.get(target.key).push(...res.items);
    }
  }

  let totalMatched = 0;
  let totalNewFinds = 0;
  let totalUpdated = 0;

  for (const target of targets) {
    const candidates = candidatesByKey.get(target.key) || [];
    const { matchedCount, toInsert, toUpdate } = chooseFindChanges({
      followKey: target.key,
      candidates,
      existingUrls: existingByKey.get(target.key) || new Set(),
      nowIso
    });

    totalMatched += matchedCount;
    totalNewFinds += toInsert.length;
    totalUpdated += toUpdate.length;

    console.log(
      `Key "${target.label}" (${target.key}): raw=${candidates.length} matched=${matchedCount} new=${toInsert.length} existing=${toUpdate.length}`
    );
    if (dryRun) {
      for (const item of toInsert.slice(0, 5)) {
        const priceLabel = item.price !== null ? `$${item.price.toFixed(2)}` : 'n/a';
        console.log(`  + [${item.retailer}] ${item.name} (${priceLabel}) ${item.url}`);
      }
      if (toInsert.length > 5) {
        console.log(`  ... and ${toInsert.length - 5} more`);
      }
      continue;
    }

    if (toInsert.length > 0) {
      const { error: insertError } = await supabase
        .from('series_finds')
        .upsert(toInsert, { onConflict: 'follow_key,url', ignoreDuplicates: true });
      if (insertError) {
        throw new Error(`Could not insert series_finds for "${target.key}": ${insertError.message}`);
      }
    }

    for (const row of toUpdate) {
      const { error: updateError } = await supabase
        .from('series_finds')
        .update({
          last_seen_at: row.last_seen_at,
          price: row.price,
          image_url: row.image_url
        })
        .eq('follow_key', row.follow_key)
        .eq('url', row.url);
      if (updateError) {
        console.warn(`  [update] ${row.url}: ${updateError.message}`);
      }
    }
  }

  // Phase 3: Auto-add recent finds (last 3 days) for users who opted in.
  let totalAutoAdded = 0;
  if (supabase) {
    const autoPrefs = prefRows.filter((row) => row.state === 'follow' && row.auto_add === true);
    const autoUserIds = [...new Set(autoPrefs.map((row) => row.user_id).filter(Boolean))];
    const autoKeys = [...new Set(autoPrefs.map((row) => row.brand_key).filter(Boolean))];

    if (autoUserIds.length > 0 && autoKeys.length > 0) {
      const cutoffIso = new Date(Date.now() - AUTO_ADD_WINDOW_DAYS * 86_400_000).toISOString();

      const [profilesRes, recentFindsRes, trackedRes] = await Promise.all([
        supabase.from('profiles').select('id, is_demo').in('id', autoUserIds),
        supabase
          .from('series_finds')
          .select('follow_key, retailer, url, name, image_url, price, first_seen_at')
          .in('follow_key', autoKeys)
          .gte('first_seen_at', cutoffIso)
          .order('first_seen_at', { ascending: false }),
        supabase
          .from('tracked_links')
          .select('url, products!inner(owner_id)')
          .in('products.owner_id', autoUserIds)
      ]);

      if (profilesRes.error) throw new Error(`Could not load profiles: ${profilesRes.error.message}`);
      if (recentFindsRes.error) {
        throw new Error(`Could not load recent finds: ${recentFindsRes.error.message}`);
      }
      if (trackedRes.error) {
        throw new Error(`Could not load tracked_links: ${trackedRes.error.message}`);
      }

      const demoUserIds = new Set(
        (profilesRes.data || []).filter((p) => p.is_demo === true).map((p) => p.id)
      );

      const trackedUrlsByUser = new Map();
      for (const row of trackedRes.data || []) {
        const productRel = row.products;
        const ownerId = Array.isArray(productRel) ? productRel[0]?.owner_id : productRel?.owner_id;
        if (!ownerId || typeof row.url !== 'string') continue;
        const list = trackedUrlsByUser.get(ownerId) || [];
        list.push(row.url);
        trackedUrlsByUser.set(ownerId, list);
      }

      const autoPlan = planAutoAdds({
        prefs: autoPrefs,
        finds: recentFindsRes.data || [],
        trackedUrlsByUser,
        demoUserIds,
        nowMs: Date.now(),
        maxPerUserKey: MAX_AUTO_ADD_PER_USER_KEY,
        windowDays: AUTO_ADD_WINDOW_DAYS
      });

      if (dryRun) {
        totalAutoAdded = autoPlan.length;
        console.log(`Auto-add dry-run plan: ${autoPlan.length} product(s)`);
      } else {
        const categoryCache = new Map();
        for (const entry of autoPlan) {
          try {
            const categoryId = await resolveFollowedCategory(supabase, entry.userId, categoryCache);
            const { data: product, error: prodError } = await supabase
              .from('products')
              .insert({
                name: entry.find.name,
                category_id: categoryId,
                target_price: null,
                owner_id: entry.userId,
                ...(entry.find.image_url ? { image_url: entry.find.image_url } : {})
              })
              .select('id')
              .single();

            if (prodError || !product?.id) {
              console.warn(`  [auto-add] product insert failed: ${prodError?.message || 'unknown'}`);
              continue;
            }

            const { error: linkError } = await supabase.from('tracked_links').insert({
              product_id: product.id,
              url: entry.find.url,
              retailer: entry.find.retailer,
              is_active: true
            });

            if (linkError) {
              console.warn(`  [auto-add] link insert failed: ${linkError.message}`);
              continue;
            }

            totalAutoAdded += 1;
          } catch (error) {
            console.warn(
              `  [auto-add] skipped for ${entry.userId}: ${error instanceof Error ? error.message : String(error)}`
            );
          }
        }
      }
    }
  }

  console.log('\nShop breakdown:');
  for (const shopKey of ALL_SHOPS) {
    const stat = shopStats[shopKey];
    const note = stat.paused
      ? ' (paused, skipped)'
      : stat.challenged
        ? ' (blocked, skipped)'
        : stat.errors > 0
          ? ` (errors=${stat.errors})`
          : '';
    console.log(`  ${(SHOP_DISPLAY_NAMES[shopKey] || shopKey).padEnd(16)} results=${stat.results}${note}`);
  }

  console.log(
    `\nSummary${dryRun ? ' (dry-run)' : ''}: keys=${targets.length} results=${totalRawResults} matched=${totalMatched} new_finds=${totalNewFinds} updated=${totalUpdated} auto_added=${totalAutoAdded}`
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
