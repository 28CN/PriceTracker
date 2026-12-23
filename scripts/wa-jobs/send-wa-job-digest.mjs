#!/usr/bin/env node
// WA/Perth Daily & Weekly Bilingual Job Digest runner (Gemini Interactions API + Resend).
// Pure Node 22 ESM (zero npm dependencies). Safe for GitHub Actions or local runs.
//
// Usage:
//   node scripts/wa-jobs/send-wa-job-digest.mjs [--mode=auto|daily|weekly] [--dry-run] [--state path] [--model name] [--html-out path]

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildDailyPrompt,
  buildRecentSeenList,
  buildWeeklyPrompt,
  computeWeeklyStats,
  dedupeJobs,
  estimateGeminiCostUsd,
  extractInteractionResult,
  getAwstDateInfo,
  isGenericSearchUrl,
  normalizeState,
  normalizeUrl,
  parseDailyResponse,
  parseWeeklyResponse,
  pruneSeenState,
  recordDailyPush,
  recordWeeklyPush,
  renderDailyEmail,
  renderStepSummary,
  renderWeeklyEmail
} from './digestCore.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_STATE_PATH = path.join(__dirname, '.cache', 'wa-jobs-state.json');
const MAX_GEMINI_CALLS_PER_RUN = 1;
const GEMINI_TIMEOUT_MS = 120_000;
const REDIRECT_TIMEOUT_MS = 4_000;
const REDIRECT_PREFIX = 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/';

function parseArgs(argv) {
  let mode = 'auto';
  let dryRun = false;
  let statePath = DEFAULT_STATE_PATH;
  let model = '';
  let htmlOut = '';

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') dryRun = true;
    else if (arg.startsWith('--mode=')) mode = arg.slice('--mode='.length).trim().toLowerCase();
    else if (arg === '--mode' && argv[i + 1]) {
      mode = argv[i + 1].trim().toLowerCase();
      i += 1;
    } else if (arg.startsWith('--state=')) statePath = path.resolve(arg.slice('--state='.length));
    else if (arg === '--state' && argv[i + 1]) {
      statePath = path.resolve(argv[i + 1]);
      i += 1;
    } else if (arg.startsWith('--model=')) model = arg.slice('--model='.length).trim();
    else if (arg === '--model' && argv[i + 1]) {
      model = argv[i + 1].trim();
      i += 1;
    } else if (arg.startsWith('--html-out=')) htmlOut = path.resolve(arg.slice('--html-out='.length));
    else if (arg === '--html-out' && argv[i + 1]) {
      htmlOut = path.resolve(argv[i + 1]);
      i += 1;
    }
  }

  if (!['auto', 'daily', 'weekly'].includes(mode)) {
    throw new Error(`Invalid --mode "${mode}". Use auto, daily, or weekly.`);
  }
  return { mode, dryRun, statePath, model, htmlOut };
}

function loadState(statePath) {
  try {
    const raw = fs.readFileSync(statePath, 'utf8');
    return pruneSeenState(JSON.parse(raw));
  } catch {
    return normalizeState(null);
  }
}

function saveState(statePath, state) {
  const dir = path.dirname(statePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(statePath, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 15_000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function resolveRedirectUrl(rawUrl) {
  let current = normalizeUrl(rawUrl);
  if (!current || !current.startsWith(REDIRECT_PREFIX)) return current || rawUrl;

  for (let hop = 0; hop < 2; hop += 1) {
    if (!current.startsWith(REDIRECT_PREFIX)) break;
    try {
      const res = await fetchWithTimeout(
        current,
        {
          method: 'GET',
          redirect: 'manual',
          headers: { 'User-Agent': 'WA-Job-Digest/1.0' }
        },
        REDIRECT_TIMEOUT_MS
      );
      if (res.body) {
        await res.body.cancel().catch(() => {});
      }
      const location = res.headers.get('location');
      if (!location) break;
      const next = normalizeUrl(new URL(location, current).toString());
      if (!next) break;
      current = next;
    } catch {
      break;
    }
  }
  return current;
}

async function unwrapJobUrls(jobs) {
  const resolved = [];
  let unwrappedCount = 0;
  for (const job of jobs || []) {
    if (!job?.url) {
      resolved.push(job);
      continue;
    }
    if (job.url.startsWith(REDIRECT_PREFIX)) {
      const cleanUrl = await resolveRedirectUrl(job.url);
      if (cleanUrl && cleanUrl !== job.url) unwrappedCount += 1;
      resolved.push({
        ...job,
        url: cleanUrl || job.url,
        isSearchPageLink: isGenericSearchUrl(cleanUrl || job.url)
      });
    } else {
      resolved.push(job);
    }
  }
  if (unwrappedCount > 0) {
    console.log(`[links] unwrapped ${unwrappedCount} grounding redirect URL(s)`);
  }
  return resolved;
}

function buildModelChain(cliModel) {
  const envModel = (process.env.WA_JOBS_GEMINI_MODEL || '').trim();
  const preferred = (cliModel || envModel || 'gemini-3.5-flash').trim();
  const raw = [preferred, 'gemini-3.8-flash', 'gemini-3.5-flash-lite'];
  return [...new Set(raw.filter(Boolean))];
}

async function callGeminiInteractions(prompt, cliModel) {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not set.');
  }

  const models = buildModelChain(cliModel);
  let billedAttempts = 0;

  for (const model of models) {
    if (billedAttempts >= MAX_GEMINI_CALLS_PER_RUN) {
      throw new Error(`Stopped by single-call guard after ${billedAttempts} attempt(s).`);
    }

    const requestBody = {
      model,
      input: prompt,
      tools: [{ type: 'google_search' }],
      generation_config: {
        thinking_level: model.includes('flash-lite') ? 'low' : 'medium',
        max_output_tokens: 10000
      },
      store: false
    };

    const res = await fetchWithTimeout(
      'https://generativelanguage.googleapis.com/v1beta/interactions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey
        },
        body: JSON.stringify(requestBody)
      },
      GEMINI_TIMEOUT_MS
    );

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      console.warn(`[gemini] ${model}: HTTP ${res.status} ${errBody.slice(0, 400)}`);
      // Fallback ONLY on HTTP 404 (unknown/deprecated model name, zero charge).
      if (res.status === 404) continue;
      billedAttempts += 1;
      throw new Error(`Gemini Interactions API failed on ${model}: HTTP ${res.status}`);
    }

    billedAttempts += 1;
    const data = await res.json();
    const extracted = extractInteractionResult(data);
    const usage = estimateGeminiCostUsd(model, extracted.usage);

    console.log(
      `[gemini] ${model}: status=${extracted.status} steps=${JSON.stringify(extracted.stepTypes)} search_queries=${extracted.webSearchQueries.length} citations=${extracted.citations.length}`
    );
    console.log(
      `[gemini] usage in=${usage.inputTokens} out=${usage.outputTokens} thoughts=${usage.thoughtTokens} total=${usage.totalTokens} est_token_usd=$${usage.estTokenUsd.toFixed(6)}`
    );
    if (extracted.webSearchQueries.length > 0) {
      console.log(`[gemini] queries: ${JSON.stringify(extracted.webSearchQueries)}`);
    } else {
      console.warn('[gemini] WARNING: grounded call returned 0 search_queries');
    }

    return { model, extracted, usage };
  }

  throw new Error(`All candidate Gemini models returned HTTP 404: ${models.join(', ')}`);
}

async function sendResendEmail({ subject, html, text }) {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  const to = (process.env.WA_JOB_DIGEST_EMAIL || process.env.DIECAST_ALERT_EMAIL || '').trim();
  const from = (process.env.WA_JOB_DIGEST_FROM || 'WA Job Digest <onboarding@resend.dev>').trim();

  if (!apiKey || !to) {
    return 'skipped (RESEND_API_KEY or recipient secret not set)';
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
  }, 20_000);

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
  const { mode: requestedMode, dryRun, statePath, model: cliModel, htmlOut } = parseArgs(process.argv.slice(2));
  const now = new Date();
  const nowIso = now.toISOString();
  const dateInfo = getAwstDateInfo(now);
  const mode = requestedMode === 'auto' ? dateInfo.mode : requestedMode;

  console.log(`[init] AWST=${dateInfo.dateIso} (${dateInfo.weekdayZh}) requested=${requestedMode} effective=${mode} dryRun=${dryRun}`);

  const state = loadState(statePath);
  const profilePrompt = (process.env.WA_JOB_PROFILE || '').trim();
  console.log(
    `[state] seenJobs=${Object.keys(state.seenJobs).length} weeklyLedger=${state.weeklyLedger.length} usedIndustryTopics=${state.usedIndustryTopics.length} usedTipTopics=${state.usedTipTopics.length} profileLoaded=${profilePrompt.length > 0}`
  );

  const prompt = mode === 'weekly'
    ? buildWeeklyPrompt({
        dateInfo,
        weeklyLedger: state.weeklyLedger,
        usedIndustryTopics: state.usedIndustryTopics,
        profilePrompt
      })
    : buildDailyPrompt({
        dateInfo,
        recentSeen: buildRecentSeenList(state, 50),
        usedTipTopics: state.usedTipTopics,
        profilePrompt
      });

  const { model, extracted, usage } = await callGeminiInteractions(prompt, cliModel);
  if (!extracted.text) {
    throw new Error('Gemini returned empty text output.');
  }

  let parsed;
  let emailPayload;
  let droppedDupes = 0;
  let nextState = state;

  if (mode === 'daily') {
    const rawParsed = parseDailyResponse(extracted.text, extracted.citations);
    const deduped = dedupeJobs(rawParsed.jobs, state.seenJobs, 30, now.getTime());
    droppedDupes = deduped.droppedCount;
    const cleanJobs = await unwrapJobUrls(deduped.freshJobs);

    parsed = { ...rawParsed, jobs: cleanJobs };
    console.log(`[daily] parsed=${rawParsed.jobs.length} fresh=${cleanJobs.length} droppedDupes=${droppedDupes} vocab=${parsed.vocab.length}`);

    if (cleanJobs.length === 0) {
      throw new Error('Daily digest produced 0 fresh valid jobs after URL validation and dedupe.');
    }

    emailPayload = renderDailyEmail({
      dateInfo,
      parsed,
      meta: {
        model,
        searchQueries: extracted.webSearchQueries.length,
        droppedDupes,
        estTokenUsd: usage.estTokenUsd
      }
    });

    nextState = recordDailyPush(state, cleanJobs, dateInfo.dateIso, parsed.waCareerTip?.topicKey || '', nowIso);
  } else {
    const rawParsed = parseWeeklyResponse(extracted.text, extracted.citations, state.weeklyLedger);
    const cleanTop5 = await unwrapJobUrls(rawParsed.top5);
    const bonusDeduped = dedupeJobs(rawParsed.sundayBonus, state.seenJobs, 30, now.getTime());
    const cleanBonus = await unwrapJobUrls(bonusDeduped.freshJobs);
    droppedDupes = bonusDeduped.droppedCount;

    parsed = { ...rawParsed, top5: cleanTop5, sundayBonus: cleanBonus };
    const weeklyStats = computeWeeklyStats(state.weeklyLedger);
    console.log(`[weekly] ledger=${weeklyStats.total} top5=${cleanTop5.length} bonus=${cleanBonus.length} topic=${parsed.industryDeepDive?.topicKey || 'none'}`);

    emailPayload = renderWeeklyEmail({
      dateInfo,
      parsed,
      weeklyStats,
      meta: {
        model,
        searchQueries: extracted.webSearchQueries.length,
        estTokenUsd: usage.estTokenUsd
      }
    });

    nextState = recordWeeklyPush(state, parsed.industryDeepDive?.topicKey || '', cleanBonus, dateInfo.dateIso, nowIso);
  }

  if (htmlOut) {
    const dir = path.dirname(htmlOut);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(htmlOut, emailPayload.html, 'utf8');
    console.log(`[html] wrote preview to ${htmlOut}`);
  }

  let emailStatus;
  if (dryRun) {
    emailStatus = `dry-run (would send: "${emailPayload.subject}")`;
    console.log(`[email] ${emailStatus}`);
  } else {
    emailStatus = await sendResendEmail(emailPayload);
    if (!emailStatus.startsWith('sent (')) {
      console.warn(`[email] non-sent status: ${emailStatus}`);
    }
  }

  if (!dryRun && emailStatus.startsWith('sent (')) {
    saveState(statePath, nextState);
    console.log(`[state] saved state (${Object.keys(nextState.seenJobs).length} seen keys, ${nextState.weeklyLedger.length} ledger rows)`);
  } else if (!dryRun) {
    console.warn('[state] skipped saving state because email was not confirmed sent');
  }

  const summaryMd = renderStepSummary({
    dateInfo,
    mode,
    parsed,
    stats: {
      model,
      searchQueries: extracted.webSearchQueries.length,
      citationsCount: extracted.citations.length,
      usage,
      droppedDupes,
      weeklyLedgerSize: state.weeklyLedger.length
    },
    emailStatus
  });
  console.log('\n' + summaryMd);

  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summaryMd}\n`, 'utf8');
  }

  if (!dryRun && emailStatus.startsWith('error (')) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('[send-wa-job-digest] fatal:', err?.stack || err);
  process.exit(1);
});
