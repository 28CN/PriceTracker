#!/usr/bin/env node
// Automated Diecast AU Release Watcher (V2.1 — Free Google News AU Search + Free-Tier Gemini + Auto-Promote).
// Pure Node 22 ESM (zero npm dependencies). Safe to run on GitHub Actions or locally.
//
// Usage:
//   node scripts/diecast/watch-au-releases.mjs [--dry-run] [--send-test] [--state path]

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  applyComingPromotions,
  buildGeminiPrompt,
  buildWatchlist,
  classifySignal,
  dedupeKeyForItem,
  estimateGeminiCostUsd,
  extractInteractionResult,
  filterAlertableSightings,
  filterNewItems,
  normalizeWaveKey,
  parseGeminiResponse,
  parseRssFeed,
  pruneSeenState,
  recordAlertedWaves,
  renderAlertEmail,
  renderStepSummary,
  validateBoardJson
} from './watcherCore.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');
const BOARD_PATH = path.join(REPO_ROOT, 'src/data/diecast-board.json');
const DEFAULT_STATE_PATH = path.join(__dirname, 'au-watcher-state.json');

const RSS_FEEDS = [
  { name: 'HWheadline', url: 'https://hwheadline.com/rss/' },
  { name: 'T-Hunted', url: 'https://t-hunted.blogspot.com/feeds/posts/default?alt=rss' },
  { name: 'HotWheels-Labo', url: 'https://hotwheels-labo.xyz/feed' },
  { name: 'Orange Track Diecast', url: 'https://orangetrackdiecast.com/feed/' }
];

const GOOGLE_NEWS_SEARCH_QUERIES = [
  {
    name: 'GoogleNews: r/HotWheels AU',
    q: 'site:reddit.com/r/HotWheels ("Kmart" OR "Big W" OR "Toymate" OR "Toyworld" OR "Reject Shop" OR "Perth" OR "Melbourne" OR "Sydney" OR "Brisbane" OR "Australia") when:14d'
  },
  {
    name: 'GoogleNews: r/HotWheels 2027 AU',
    q: 'site:reddit.com/r/HotWheels ("Kmart" OR "Big W" OR "Australia" OR "Perth" OR "Melbourne" OR "NZ") ("2027" OR "Pantone" OR "Superstar Speeders" OR "RacerVerse" OR "Pop Culture" OR "Car Culture") when:30d'
  },
  {
    name: 'GoogleNews: r/matchbox AU',
    q: 'site:reddit.com/r/matchbox ("Kmart" OR "Big W" OR "Woolworths" OR "Coles" OR "Australia" OR "Perth" OR "Melbourne" OR "NZ") when:30d'
  },
  {
    name: 'GoogleNews: YouTube AU Diecast',
    q: 'site:youtube.com ("Hot Wheels" OR "Matchbox") ("Kmart" OR "Big W" OR "Toymate" OR "Australia" OR "Perth" OR "Melbourne") ("case" OR "hunt" OR "pegs" OR "haul") when:14d'
  }
];

const DEFAULT_GEMINI_MODELS = [
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.5-flash',
  'gemini-3.1-flash-lite'
];
const FETCH_TIMEOUT_MS = 10_000;

function parseArgs(argv) {
  let dryRun = false;
  let sendTest = false;
  let statePath = DEFAULT_STATE_PATH;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') dryRun = true;
    else if (arg === '--send-test') sendTest = true;
    else if (arg === '--state' && argv[i + 1]) {
      statePath = path.resolve(argv[i + 1]);
      i += 1;
    } else if (arg.startsWith('--state=')) {
      statePath = path.resolve(arg.slice('--state='.length));
    }
  }
  return { dryRun, sendTest, statePath };
}

function loadState(statePath) {
  try {
    const raw = fs.readFileSync(statePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return {
        version: 1,
        updatedAt: parsed.updatedAt || null,
        alertedWaves: parsed.alertedWaves && typeof parsed.alertedWaves === 'object' ? parsed.alertedWaves : {},
        seenUrls: parsed.seenUrls && typeof parsed.seenUrls === 'object' ? parsed.seenUrls : {}
      };
    }
  } catch {
    // Missing or unreadable state starts clean.
  }
  return { version: 1, updatedAt: null, alertedWaves: {}, seenUrls: {} };
}

function saveState(statePath, state) {
  const dir = path.dirname(statePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(statePath, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithTimeout(url, options = {}, timeoutMs = FETCH_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchRssSources() {
  const items = [];
  const okSources = [];
  const ua = 'PriceTrackerAU-DiecastWatcher/2.1 (+https://github.com/28CN/PriceTracker)';

  for (const feed of RSS_FEEDS) {
    try {
      const res = await fetchWithTimeout(feed.url, { headers: { 'User-Agent': ua } });
      if (!res.ok) {
        console.warn(`[rss] ${feed.name}: HTTP ${res.status}`);
        continue;
      }
      const xml = await res.text();
      const parsed = parseRssFeed(xml, feed.name, 'rss');
      console.log(`[rss] ${feed.name}: ${parsed.length} items`);
      items.push(...parsed);
      okSources.push(feed.name);
    } catch (err) {
      console.warn(`[rss] ${feed.name}: ${err?.message || err}`);
    }
  }
  return { items, okSources };
}

async function fetchGoogleNewsSearchSources() {
  const items = [];
  const okSources = [];
  const ua = 'PriceTrackerAU-DiecastWatcher/2.1 (+https://github.com/28CN/PriceTracker)';

  for (const feed of GOOGLE_NEWS_SEARCH_QUERIES) {
    const url = `https://news.google.com/rss/search?q=${encodeURIComponent(feed.q)}&hl=en-AU&gl=AU&ceid=AU:en`;
    try {
      const res = await fetchWithTimeout(url, { headers: { 'User-Agent': ua } });
      if (!res.ok) {
        console.warn(`[search] ${feed.name}: HTTP ${res.status}`);
        continue;
      }
      const xml = await res.text();
      const parsed = parseRssFeed(xml, feed.name, 'search');
      console.log(`[search] ${feed.name}: ${parsed.length} items`);
      items.push(...parsed);
      okSources.push(feed.name);
    } catch (err) {
      console.warn(`[search] ${feed.name}: ${err?.message || err}`);
    }
  }
  return { items, okSources };
}

async function fetchRedditSources() {
  const clientId = (process.env.REDDIT_CLIENT_ID || '').trim();
  const clientSecret = (process.env.REDDIT_CLIENT_SECRET || '').trim();
  if (!clientId || !clientSecret) {
    console.log('[reddit] skipped (REDDIT_CLIENT_ID / REDDIT_CLIENT_SECRET not set)');
    return { items: [], status: 'skipped (not configured)' };
  }

  const username = (process.env.REDDIT_USERNAME || 'pricetracker_au').trim().replace(/^\/?u\//i, '');
  const userAgent = `script:pricetracker-au-diecast-watcher:v2.1 (by /u/${username})`;
  const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');

  let token = '';
  try {
    const tokenRes = await fetchWithTimeout('https://www.reddit.com/api/v1/access_token', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basic}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': userAgent
      },
      body: 'grant_type=client_credentials'
    });
    if (!tokenRes.ok) {
      console.warn(`[reddit] OAuth token failed: HTTP ${tokenRes.status}`);
      return { items: [], status: `error (token HTTP ${tokenRes.status})` };
    }
    const tokenData = await tokenRes.json();
    token = String(tokenData?.access_token || '');
    if (!token) {
      console.warn('[reddit] OAuth token response missing access_token');
      return { items: [], status: 'error (missing token)' };
    }
  } catch (err) {
    console.warn(`[reddit] OAuth error: ${err?.message || err}`);
    return { items: [], status: 'error (token fetch failed)' };
  }

  const endpoints = [
    {
      label: 'r/HotWheels',
      url: 'https://oauth.reddit.com/r/HotWheels/search.json?q=Australia+OR+Kmart+OR+%22Big+W%22+OR+Melbourne+OR+Perth+OR+Toymate+OR+Toyworld+OR+%22Reject+Shop%22&restrict_sr=1&sort=new&t=month&limit=30'
    },
    {
      label: 'r/HotWheels',
      url: 'https://oauth.reddit.com/r/HotWheels/new.json?limit=25'
    },
    {
      label: 'r/matchbox',
      url: 'https://oauth.reddit.com/r/matchbox/search.json?q=Australia+OR+Kmart+OR+%22Big+W%22+OR+Woolworths+OR+Coles+OR+Perth&restrict_sr=1&sort=new&t=month&limit=20'
    }
  ];

  const items = [];
  let okCount = 0;
  for (let i = 0; i < endpoints.length; i += 1) {
    if (i > 0) await sleep(1000);
    const ep = endpoints[i];
    try {
      const res = await fetchWithTimeout(ep.url, {
        headers: {
          Authorization: `Bearer ${token}`,
          'User-Agent': userAgent
        }
      });
      if (!res.ok) {
        console.warn(`[reddit] ${ep.label}: HTTP ${res.status}`);
        continue;
      }
      const data = await res.json();
      const children = Array.isArray(data?.data?.children) ? data.data.children : [];
      okCount += 1;
      for (const child of children) {
        const p = child?.data;
        if (!p?.title || !p?.permalink) continue;
        const ts = Number(p.created_utc);
        items.push({
          id: `reddit:${p.id}`,
          source: ep.label,
          kindHint: 'reddit',
          title: String(p.title).trim(),
          url: `https://www.reddit.com${p.permalink}`,
          publishedAt: Number.isFinite(ts) && ts > 0 ? new Date(ts * 1000).toISOString() : null,
          snippet: String(p.selftext || '').replace(/\s+/g, ' ').trim().slice(0, 280)
        });
      }
    } catch (err) {
      console.warn(`[reddit] ${ep.label}: ${err?.message || err}`);
    }
  }

  console.log(`[reddit] fetched ${items.length} posts (${okCount}/${endpoints.length} endpoints ok)`);
  return {
    items,
    status: okCount > 0 ? `ok (${items.length} posts)` : 'error (no endpoint ok)'
  };
}

const MAX_GEMINI_CALLS_PER_RUN = 1;

async function runGeminiVerification(watchlist, candidates, auCandidates, todayIso, alertedWaves, dryRun) {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    console.log('[gemini] skipped (GEMINI_API_KEY not set)');
    return {
      ok: false,
      status: 'skipped (not configured)',
      auSightings: [],
      checkedSummaryZh: '',
      recentAuProof: [],
      usage: null,
      searchQueries: 0,
      groundingChunksCount: 0
    };
  }

  const groundingEnabled = process.env.GEMINI_ENABLE_SEARCH_GROUNDING === 'true';

  // Free Tier mode: skip calling Gemini entirely when there are no AU candidates to classify (saves quota!).
  if (!groundingEnabled && auCandidates.length === 0) {
    console.log('[gemini] skipped (0 AU candidates — 0 tokens)');
    return {
      ok: true,
      status: 'skipped (0 AU candidates — 0 tokens)',
      auSightings: [],
      checkedSummaryZh: '',
      recentAuProof: [],
      usage: null,
      searchQueries: 0,
      groundingChunksCount: 0
    };
  }

  const customModel = (process.env.GEMINI_MODEL || '').trim();
  const models = customModel ? [customModel] : DEFAULT_GEMINI_MODELS;
  const prompt = buildGeminiPrompt(watchlist, auCandidates, todayIso, alertedWaves, groundingEnabled);

  let billedAttempts = 0;

  for (const model of models) {
    if (billedAttempts >= MAX_GEMINI_CALLS_PER_RUN) {
      console.warn(`[gemini] hard guard stopped further attempts (max ${MAX_GEMINI_CALLS_PER_RUN} billed call/run)`);
      break;
    }

    const endpoint = groundingEnabled
      ? 'https://generativelanguage.googleapis.com/v1beta/interactions'
      : `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

    const requestBody = groundingEnabled
      ? {
          model,
          input: prompt,
          tools: [{ type: 'google_search' }],
          generation_config: {
            thinking_level: model.includes('flash-lite') ? 'low' : 'medium',
            max_output_tokens: 4096
          },
          store: false
        }
      : {
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 1200,
            responseMimeType: 'application/json'
          }
        };

    try {
      const res = await fetchWithTimeout(
        endpoint,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey
          },
          body: JSON.stringify(requestBody)
        },
        60_000
      );

      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        console.warn(`[gemini] ${model}: HTTP ${res.status} ${errBody.slice(0, 400)}`);
        // Allow fallback ONLY on HTTP 404 (deprecated/unknown model name, zero billing charge).
        // Never retry on 429/500/402 to guarantee zero runaway spend.
        if (res.status === 404) continue;
        billedAttempts += 1;
        return {
          ok: false,
          status: `error (HTTP ${res.status})`,
          auSightings: [],
          checkedSummaryZh: '',
          recentAuProof: [],
          usage: null,
          searchQueries: 0,
          groundingChunksCount: 0
        };
      }

      billedAttempts += 1;
      const data = await res.json();

      if (groundingEnabled) {
        const extracted = extractInteractionResult(data);
        const groundingChunks = extracted.citations.map((c) => ({ uri: c.url, title: c.title }));
        const usage = estimateGeminiCostUsd(model, extracted.usage);
        const parsed = parseGeminiResponse(extracted.text, groundingChunks);

        console.log(
          `[gemini] ${model} (interactions+google_search): ${parsed.auSightings.length} confirmed AU high-value wave(s) | status=${extracted.status} steps=${JSON.stringify(extracted.stepTypes)}`
        );
        console.log(
          `[gemini] usage in=${usage.inputTokens} out=${usage.outputTokens} thoughts=${usage.thoughtTokens} total=${usage.totalTokens} est_token_usd=$${usage.estTokenUsd.toFixed(6)} search_queries=${extracted.webSearchQueries.length} citations=${extracted.citations.length}`
        );
        if (extracted.webSearchQueries.length === 0 && extracted.citations.length === 0) {
          console.warn('[gemini] WARNING: grounded call returned 0 search_queries and 0 citations');
        }
        if (extracted.webSearchQueries.length > 0) {
          console.log(`[gemini] queries: ${JSON.stringify(extracted.webSearchQueries)}`);
        }
        if (dryRun && extracted.citations.length > 0) {
          console.log(`[gemini] dry-run citations: ${JSON.stringify(extracted.citations.slice(0, 5))}`);
        }
        if (parsed.checkedSummaryZh) {
          console.log(`[gemini] summary: ${parsed.checkedSummaryZh}`);
        }
        if (dryRun) {
          console.log(`[gemini] dry-run recentAuProof: ${JSON.stringify(parsed.recentAuProof).slice(0, 500)}`);
          console.log(`[gemini] dry-run parsed: ${JSON.stringify(parsed.auSightings).slice(0, 500)}`);
        }

        return {
          ok: true,
          status: `ok (${model}, interactions+google_search)`,
          auSightings: parsed.auSightings,
          checkedSummaryZh: parsed.checkedSummaryZh,
          recentAuProof: parsed.recentAuProof,
          usage,
          searchQueries: extracted.webSearchQueries.length,
          groundingChunksCount: extracted.citations.length
        };
      }

      const cand = data?.candidates?.[0];
      const finishReason = cand?.finishReason || 'UNKNOWN';
      const parts = Array.isArray(cand?.content?.parts) ? cand.content.parts : [];
      const text = parts.map((p) => p?.text || '').join('\n').trim();
      const groundingMeta = cand?.groundingMetadata && typeof cand.groundingMetadata === 'object'
        ? cand.groundingMetadata
        : {};
      const groundingChunks = Array.isArray(groundingMeta.groundingChunks) ? groundingMeta.groundingChunks : [];
      const webSearchQueries = Array.isArray(groundingMeta.webSearchQueries)
        ? groundingMeta.webSearchQueries
        : [];
      const usage = estimateGeminiCostUsd(model, data?.usageMetadata);
      const parsed = parseGeminiResponse(text, groundingChunks);

      console.log(
        `[gemini] ${model} (free-tier filter): ${parsed.auSightings.length} confirmed AU high-value wave(s) | finishReason=${finishReason}`
      );
      console.log(
        `[gemini] usage in=${usage.inputTokens} out=${usage.outputTokens} thoughts=${usage.thoughtTokens} total=${usage.totalTokens} est_token_usd=$${usage.estTokenUsd.toFixed(6)} search_queries=${webSearchQueries.length}`
      );
      if (parsed.checkedSummaryZh) {
        console.log(`[gemini] summary: ${parsed.checkedSummaryZh}`);
      }
      if (dryRun) {
        console.log(`[gemini] dry-run parsed: ${JSON.stringify(parsed.auSightings).slice(0, 500)}`);
      }

      return {
        ok: true,
        status: `ok (${model}, free-tier)`,
        auSightings: parsed.auSightings,
        checkedSummaryZh: parsed.checkedSummaryZh,
        recentAuProof: parsed.recentAuProof,
        usage,
        searchQueries: webSearchQueries.length,
        groundingChunksCount: groundingChunks.length
      };
    } catch (err) {
      billedAttempts += 1;
      console.warn(`[gemini] ${model}: ${err?.message || err}`);
      return {
        ok: false,
        status: 'error (request failed)',
        auSightings: [],
        checkedSummaryZh: '',
        recentAuProof: [],
        usage: null,
        searchQueries: 0,
        groundingChunksCount: 0
      };
    }
  }

  return {
    ok: false,
    status: 'error (all models failed)',
    auSightings: [],
    checkedSummaryZh: '',
    recentAuProof: [],
    usage: null,
    searchQueries: 0,
    groundingChunksCount: 0
  };
}

function fallbackFromRuleCandidates(candidates) {
  // Zero-spam fallback: ONLY high-value AU retail sightings qualify when Gemini is unavailable.
  // Global RSS leaks are NEVER emailed on their own.
  const auSightings = [];
  for (const c of candidates) {
    const cls = c.classification;
    if (cls.kind !== 'au_sighting' || !cls.isHighValue) continue;
    const waveLabel = cls.matchedWaves?.[0] || c.title.slice(0, 60);
    const pubDate = c.publishedAt ? c.publishedAt.slice(0, 10) : '';
    auSightings.push({
      waveKey: normalizeWaveKey(waveLabel),
      matchedBoardWaveKey: cls.matchedBoardKeys?.[0] || null,
      region: cls.region,
      wave: waveLabel,
      valueReason: cls.matchedWaves?.length ? 'Matched watched wave' : 'High-value keyword hit',
      stores: cls.stores || [],
      summaryZh: c.title,
      sourceTitle: c.source,
      sourceUrl: c.url,
      publishedDate: pubDate,
      confidence: cls.matchedWaves?.length ? 'high' : 'medium'
    });
  }
  return { auSightings };
}

async function sendResendEmail({ subject, html, text }) {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  const to = (process.env.DIECAST_ALERT_EMAIL || '').trim();
  const from = (process.env.DIECAST_ALERT_FROM || 'Diecast AU Alert <onboarding@resend.dev>').trim();

  if (!apiKey || !to) {
    return 'skipped (RESEND_API_KEY / DIECAST_ALERT_EMAIL not set)';
  }

  const res = await fetchWithTimeout('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject,
      html,
      text
    })
  });

  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.id) {
    const msg = data?.message || data?.error?.message || `HTTP ${res.status}`;
    console.warn(`[email] Resend failed: ${msg}`);
    return `error (${msg})`;
  }
  console.log(`[email] sent via Resend (id=${data.id})`);
  return `sent (id=${data.id})`;
}

async function main() {
  const { dryRun, sendTest, statePath } = parseArgs(process.argv.slice(2));
  const nowIso = new Date().toISOString();
  const todayIso = nowIso.slice(0, 10);

  const board = JSON.parse(fs.readFileSync(BOARD_PATH, 'utf8'));
  const watchlist = buildWatchlist(board);
  console.log(
    `[watchlist] ${watchlist.comingWaves.length} coming waves, ${watchlist.recentOutWaves.length} recent out waves`
  );

  const state = loadState(statePath);
  const prunedSeenUrls = pruneSeenState(state.seenUrls, 60);

  const groundingEnabled = process.env.GEMINI_ENABLE_SEARCH_GROUNDING === 'true' && Boolean((process.env.GEMINI_API_KEY || '').trim());

  const [rssRes, searchRes, redditRes] = await Promise.all([
    fetchRssSources(),
    groundingEnabled
      ? Promise.resolve({ items: [], okSources: [] })
      : fetchGoogleNewsSearchSources(),
    fetchRedditSources()
  ]);
  if (groundingEnabled) {
    console.log('[search] skipped Google News RSS (using native Gemini Google Search Grounding)');
  }
  const allPosts = [...rssRes.items, ...searchRes.items, ...redditRes.items];
  const freshPosts = filterNewItems(allPosts, prunedSeenUrls, 14);

  const candidates = freshPosts
    .map((post) => ({ ...post, classification: classifySignal(post, watchlist) }))
    .filter((post) => post.classification.keep)
    .sort((a, b) => b.classification.score - a.classification.score);

  const auCandidates = candidates.filter((c) => c.classification.kind === 'au_sighting');
  const rssLeaksLogOnly = candidates.filter((c) => c.classification.kind === 'new_leak');
  console.log(
    `[filter] total=${allPosts.length}, unseen_recent=${freshPosts.length}, au_candidates=${auCandidates.length}, global_rss_log_only=${rssLeaksLogOnly.length}`
  );

  const sourcesUsed = [...rssRes.okSources];
  if (searchRes.okSources.length > 0) sourcesUsed.push('Google News AU RSS');
  if (redditRes.status.startsWith('ok')) sourcesUsed.push('Reddit OAuth');

  const geminiRes = await runGeminiVerification(
    watchlist,
    candidates,
    auCandidates,
    todayIso,
    state.alertedWaves,
    dryRun
  );
  if (geminiRes.ok && geminiRes.status.startsWith('ok (')) {
    sourcesUsed.push(groundingEnabled ? 'Gemini Google Search' : 'Gemini Filter');
  }

  const rawAuSightings = geminiRes.ok
    ? geminiRes.auSightings
    : fallbackFromRuleCandidates(candidates).auSightings;

  const alertableSightings = filterAlertableSightings(rawAuSightings, state.alertedWaves, watchlist);

  const promoted = applyComingPromotions(board, alertableSightings, todayIso);
  const promotedKeySet = new Set(promoted.promotedWaveKeys);
  const promotedSightings = alertableSightings.filter(
    (s) => s.matchedBoardWaveKey && promotedKeySet.has(s.matchedBoardWaveKey)
  );
  const uncuratedSightings = alertableSightings.filter(
    (s) => !s.matchedBoardWaveKey || !promotedKeySet.has(s.matchedBoardWaveKey)
  );

  let emailStatus = 'skipped (no new AU high-value waves)';
  if (alertableSightings.length > 0 || sendTest) {
    const emailPayload = renderAlertEmail({
      dateIso: todayIso,
      promotedSightings,
      uncuratedSightings,
      sourcesUsed,
      isTest: sendTest,
      comingCount: watchlist.comingWaves.length
    });
    if (dryRun) {
      emailStatus = `dry-run (would send: "${emailPayload.subject}")`;
      console.log(`[email] ${emailStatus}`);
    } else {
      emailStatus = await sendResendEmail(emailPayload);
    }
  } else {
    console.log(`[email] ${emailStatus}`);
  }

  // Zero-noise repo rule: only write board/state files when real new AU high-value waves were found.
  if (!dryRun && alertableSightings.length > 0) {
    if (promoted.changed) {
      validateBoardJson(promoted.nextBoard, board.items.length);
      fs.writeFileSync(BOARD_PATH, `${JSON.stringify(promoted.nextBoard, null, 2)}\n`, 'utf8');
      console.log(
        `[board] promoted ${promoted.promotedItems.length} item(s) across ${promoted.promotedWaveKeys.join(', ')}`
      );
    }

    const nextSeenUrls = { ...prunedSeenUrls };
    for (const s of alertableSightings) {
      nextSeenUrls[dedupeKeyForItem(s)] = nowIso;
    }
    const nextAlertedWaves = recordAlertedWaves(state.alertedWaves, alertableSightings, nowIso);
    saveState(statePath, {
      version: 1,
      updatedAt: todayIso,
      alertedWaves: nextAlertedWaves,
      seenUrls: nextSeenUrls
    });
    console.log(`[state] updated ${statePath} (${alertableSightings.length} new alertable wave stage(s))`);
  }

  const stats = {
    comingWaves: watchlist.comingWaves.length,
    recentOutWaves: watchlist.recentOutWaves.length,
    rssFetched: rssRes.items.length,
    searchFetched: searchRes.items.length,
    redditFetched: redditRes.items.length,
    candidates: auCandidates.length,
    redditStatus: redditRes.status,
    geminiStatus: geminiRes.status,
    geminiUsage: geminiRes.usage,
    geminiSearchQueries: geminiRes.searchQueries,
    geminiGroundingChunks: geminiRes.groundingChunksCount,
    geminiRecentAuProof: geminiRes.recentAuProof,
    geminiSummaryZh: geminiRes.checkedSummaryZh
  };

  const summaryMd = renderStepSummary({
    dateIso: todayIso,
    promotedSightings,
    uncuratedSightings,
    rssLeaksLogOnly,
    stats,
    emailStatus
  });
  console.log('\n' + summaryMd);

  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summaryMd}\n`, 'utf8');
  }
}

main().catch((err) => {
  console.error('[watch-au-releases] fatal:', err?.stack || err);
  process.exit(1);
});
