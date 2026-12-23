#!/usr/bin/env node
// Automated Diecast AU Release Watcher.
// Pure Node 22 ESM (zero npm dependencies). Safe to run on GitHub Actions or locally.
//
// Usage:
//   node scripts/diecast/watch-au-releases.mjs [--dry-run] [--send-test] [--state path]

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildGeminiPrompt,
  buildWatchlist,
  classifySignal,
  dedupeKeyForItem,
  filterNewItems,
  parseGeminiResponse,
  parseRssFeed,
  pruneSeenState,
  renderAlertEmail,
  renderStepSummary
} from './watcherCore.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');
const BOARD_PATH = path.join(REPO_ROOT, 'src/data/diecast-board.json');

const RSS_FEEDS = [
  { name: 'HWheadline', url: 'https://hwheadline.com/rss/' },
  { name: 'T-Hunted', url: 'https://t-hunted.blogspot.com/feeds/posts/default?alt=rss' },
  { name: 'HotWheels-Labo', url: 'https://hotwheels-labo.xyz/feed' },
  { name: 'Orange Track Diecast', url: 'https://orangetrackdiecast.com/feed/' }
];

const DEFAULT_GEMINI_MODELS = ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-2.5-flash'];
const FETCH_TIMEOUT_MS = 10_000;

function parseArgs(argv) {
  let dryRun = false;
  let sendTest = false;
  let statePath = path.join(REPO_ROOT, '.diecast-watcher-state.json');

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
    if (parsed && typeof parsed === 'object' && parsed.seen && typeof parsed.seen === 'object') {
      return { seen: parsed.seen, lastRunAt: parsed.lastRunAt || null };
    }
  } catch {
    // Missing or invalid state file starts fresh.
  }
  return { seen: {}, lastRunAt: null };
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
  const ua = 'PriceTrackerAU-DiecastWatcher/1.0 (+https://github.com/28CN/PriceTracker)';

  for (const feed of RSS_FEEDS) {
    try {
      const res = await fetchWithTimeout(feed.url, { headers: { 'User-Agent': ua } });
      if (!res.ok) {
        console.warn(`[rss] ${feed.name}: HTTP ${res.status}`);
        continue;
      }
      const xml = await res.text();
      const parsed = parseRssFeed(xml, feed.name);
      console.log(`[rss] ${feed.name}: ${parsed.length} items`);
      items.push(...parsed);
      okSources.push(feed.name);
    } catch (err) {
      console.warn(`[rss] ${feed.name}: ${err?.message || err}`);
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
  const userAgent = `script:pricetracker-au-diecast-watcher:v1.0 (by /u/${username})`;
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

async function runGeminiVerification(watchlist, candidates, todayIso) {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    console.log('[gemini] skipped (GEMINI_API_KEY not set)');
    return { ok: false, status: 'skipped (not configured)', auSightings: [], newLeaks: [] };
  }

  const customModel = (process.env.GEMINI_MODEL || '').trim();
  const models = customModel ? [customModel] : DEFAULT_GEMINI_MODELS;
  const prompt = buildGeminiPrompt(watchlist, candidates, todayIso);

  for (const model of models) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    try {
      const res = await fetchWithTimeout(
        endpoint,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey
          },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            tools: [{ google_search: {} }],
            generationConfig: {
              temperature: 0.2,
              maxOutputTokens: 1400
            }
          })
        },
        30_000
      );

      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        console.warn(`[gemini] ${model}: HTTP ${res.status} ${errBody.slice(0, 140)}`);
        continue;
      }

      const data = await res.json();
      const cand = data?.candidates?.[0];
      const parts = Array.isArray(cand?.content?.parts) ? cand.content.parts : [];
      const text = parts.map((p) => p?.text || '').join('\n').trim();
      const groundingChunks = cand?.groundingMetadata?.groundingChunks || [];
      const parsed = parseGeminiResponse(text, groundingChunks);

      console.log(
        `[gemini] ${model}: ${parsed.auSightings.length} AU sightings, ${parsed.newLeaks.length} leaks`
      );
      return {
        ok: true,
        status: `ok (${model})`,
        auSightings: parsed.auSightings,
        newLeaks: parsed.newLeaks
      };
    } catch (err) {
      console.warn(`[gemini] ${model}: ${err?.message || err}`);
    }
  }

  return { ok: false, status: 'error (all models failed)', auSightings: [], newLeaks: [] };
}

function fallbackFromRuleCandidates(candidates) {
  const auSightings = [];
  const newLeaks = [];

  for (const c of candidates) {
    const cls = c.classification;
    const waveLabel = cls.matchedWaves?.[0] || c.title.slice(0, 60);
    const pubDate = c.publishedAt ? c.publishedAt.slice(0, 10) : '';
    if (cls.kind === 'au_sighting') {
      auSightings.push({
        region: cls.region,
        wave: waveLabel,
        stores: cls.stores || [],
        summaryZh: c.title,
        sourceTitle: c.source,
        sourceUrl: c.url,
        publishedDate: pubDate,
        confidence: cls.matchedWaves?.length ? 'high' : 'medium'
      });
    } else if (cls.kind === 'new_leak') {
      newLeaks.push({
        wave: waveLabel,
        summaryZh: c.title,
        sourceTitle: c.source,
        sourceUrl: c.url,
        publishedDate: pubDate
      });
    }
  }
  return { auSightings, newLeaks };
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
  const prunedSeen = pruneSeenState(state.seen, 60);

  const [rssRes, redditRes] = await Promise.all([fetchRssSources(), fetchRedditSources()]);
  const allPosts = [...rssRes.items, ...redditRes.items];
  const freshPosts = filterNewItems(allPosts, prunedSeen, 14);

  const candidates = freshPosts
    .map((post) => ({ ...post, classification: classifySignal(post, watchlist) }))
    .filter((post) => post.classification.keep)
    .sort((a, b) => b.classification.score - a.classification.score);

  console.log(
    `[filter] total=${allPosts.length}, unseen_recent=${freshPosts.length}, candidates=${candidates.length}`
  );

  const sourcesUsed = [...rssRes.okSources];
  if (redditRes.status.startsWith('ok')) sourcesUsed.push('Reddit OAuth');

  const geminiRes = await runGeminiVerification(watchlist, candidates, todayIso);
  if (geminiRes.ok) sourcesUsed.push('Gemini Google Search');

  let { auSightings, newLeaks } = geminiRes.ok
    ? { auSightings: geminiRes.auSightings, newLeaks: geminiRes.newLeaks }
    : fallbackFromRuleCandidates(candidates);

  // Deduplicate final signals against seen state (crucial for Gemini web-grounded URLs).
  auSightings = auSightings.filter((s) => !(dedupeKeyForItem(s) in prunedSeen));
  newLeaks = newLeaks.filter((l) => !(dedupeKeyForItem(l) in prunedSeen));

  let emailStatus = 'skipped (no new signals)';
  if (auSightings.length > 0 || newLeaks.length > 0 || sendTest) {
    const emailPayload = renderAlertEmail({
      dateIso: todayIso,
      auSightings,
      newLeaks,
      sourcesUsed,
      isTest: sendTest
    });
    if (dryRun) {
      emailStatus = `dry-run (would send: "${emailPayload.subject}")`;
      console.log(`[email] ${emailStatus}`);
    } else {
      emailStatus = await sendResendEmail(emailPayload);
    }
  }

  // Persist seen keys only when not in dry-run mode.
  if (!dryRun) {
    const nextSeen = { ...prunedSeen };
    for (const c of candidates) {
      nextSeen[dedupeKeyForItem(c)] = nowIso;
    }
    for (const s of auSightings) {
      nextSeen[dedupeKeyForItem(s)] = nowIso;
    }
    for (const l of newLeaks) {
      nextSeen[dedupeKeyForItem(l)] = nowIso;
    }
    saveState(statePath, { seen: nextSeen, lastRunAt: nowIso });
  }

  const stats = {
    comingWaves: watchlist.comingWaves.length,
    recentOutWaves: watchlist.recentOutWaves.length,
    rssFetched: rssRes.items.length,
    redditFetched: redditRes.items.length,
    candidates: candidates.length,
    redditStatus: redditRes.status,
    geminiStatus: geminiRes.status
  };

  const summaryMd = renderStepSummary({
    dateIso: todayIso,
    auSightings,
    newLeaks,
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
