#!/usr/bin/env node
// WA Weekly Niche / Low-Competition Job Deep Scan runner.
// Direct official ATS/portal ingestion + Gemini Interactions API curation + strict detail-URL verification + Resend.
// Pure Node 22 ESM (zero npm dependencies).
//
// Usage:
//   node scripts/wa-jobs/send-wa-job-digest.mjs [--dry-run] [--state path] [--model name] [--html-out path]

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildNicheWeeklyPrompt,
  buildRecentSeenList,
  dedupeJobs,
  estimateGeminiCostUsd,
  extractInteractionResult,
  getAwstDateInfo,
  isValidDetailJobUrl,
  normalizeState,
  parseNicheWeeklyResponse,
  pruneSeenState,
  recordNichePush,
  renderNicheWeeklyEmail,
  renderStepSummary
} from './digestCore.mjs';
import { fetchAllNichePortals, selectCandidatePool } from './fetchNichePortals.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_STATE_PATH = path.join(__dirname, '.cache', 'wa-niche-jobs-state.json');
const MAX_GEMINI_CALLS_PER_RUN = 1;
const GEMINI_TIMEOUT_MS = 150_000;
const DEAD_PAGE_RE = /page not found|404 not found|no longer advertised|job has expired|position has closed|applications have closed|no longer accepting applications|invalid advert|error occurred/i;

function parseArgs(argv) {
  let dryRun = false;
  let statePath = DEFAULT_STATE_PATH;
  let model = '';
  let htmlOut = '';

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') dryRun = true;
    else if (arg.startsWith('--state=')) statePath = path.resolve(arg.slice('--state='.length));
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
  return { dryRun, statePath, model, htmlOut };
}

function loadState(statePath) {
  try {
    const raw = fs.readFileSync(statePath, 'utf8');
    return pruneSeenState(JSON.parse(raw), 60);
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

async function checkDirectUrlAlive(url) {
  try {
    const res = await fetchWithTimeout(
      url,
      {
        method: 'GET',
        redirect: 'follow',
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; WA-Niche-Job-Scan/2.0)' }
      },
      6_000
    );
    if (!res.ok) {
      if (res.body) await res.body.cancel().catch(() => {});
      return false;
    }
    const finalUrl = res.url || url;
    if (!isValidDetailJobUrl(finalUrl)) {
      if (res.body) await res.body.cancel().catch(() => {});
      return false;
    }
    let snippet = '';
    if (res.body) {
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let bytes = 0;
      while (bytes < 8192) {
        const { done, value } = await reader.read();
        if (done || !value) break;
        snippet += decoder.decode(value, { stream: true });
        bytes += value.byteLength;
      }
      await reader.cancel().catch(() => {});
    }
    if (DEAD_PAGE_RE.test(snippet)) return false;
    return true;
  } catch {
    return false;
  }
}

async function verifyDetailJobs(jobs) {
  const kept = [];
  let portalDirect = 0;
  let liveChecked = 0;
  let droppedDeadUrl = 0;

  for (const job of jobs || []) {
    if (!job?.url || !isValidDetailJobUrl(job.url)) {
      droppedDeadUrl += 1;
      continue;
    }
    if (job.sourceVerified === 'portal_direct') {
      portalDirect += 1;
      kept.push(job);
      continue;
    }
    const alive = await checkDirectUrlAlive(job.url);
    if (!alive) {
      droppedDeadUrl += 1;
      console.warn(`[verify] dropped unreachable/closed URL: ${job.titleEn} -> ${job.url}`);
      continue;
    }
    liveChecked += 1;
    kept.push({ ...job, sourceVerified: 'http_verified' });
  }

  console.log(`[links] portal_direct=${portalDirect} http_verified=${liveChecked} dropped_dead=${droppedDeadUrl}`);
  return { kept, droppedDeadUrl };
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

  const thinkingLevel = (process.env.WA_JOBS_THINKING_LEVEL || 'low').trim().toLowerCase();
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
        thinking_level: thinkingLevel,
        max_output_tokens: 12000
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
      if (res.status === 404) continue;
      billedAttempts += 1;
      throw new Error(`Gemini Interactions API failed on ${model}: HTTP ${res.status}`);
    }

    billedAttempts += 1;
    const data = await res.json();
    const extracted = extractInteractionResult(data);
    const usage = estimateGeminiCostUsd(model, extracted.usage);

    console.log(
      `[gemini] ${model} (thinking=${thinkingLevel}): status=${extracted.status} steps=${JSON.stringify(extracted.stepTypes)} search_queries=${extracted.webSearchQueries.length} citations=${extracted.citations.length}`
    );
    console.log(
      `[gemini] usage in=${usage.inputTokens} out=${usage.outputTokens} thoughts=${usage.thoughtTokens} total=${usage.totalTokens} est_token_usd=$${usage.estTokenUsd.toFixed(6)}`
    );
    if (extracted.webSearchQueries.length > 0) {
      console.log(`[gemini] queries: ${JSON.stringify(extracted.webSearchQueries)}`);
    }

    return { model, extracted, usage };
  }

  throw new Error(`All candidate Gemini models returned HTTP 404: ${models.join(', ')}`);
}

async function sendResendEmail({ subject, html, text }) {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  const to = (process.env.WA_JOB_DIGEST_EMAIL || process.env.DIECAST_ALERT_EMAIL || '').trim();
  const from = (process.env.WA_JOB_DIGEST_FROM || 'WA Hidden Gems <onboarding@resend.dev>').trim();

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
  const { dryRun, statePath, model: cliModel, htmlOut } = parseArgs(process.argv.slice(2));
  const now = new Date();
  const nowIso = now.toISOString();
  const dateInfo = getAwstDateInfo(now);

  console.log(`[init] WA Weekly Niche Deep Scan | AWST=${dateInfo.dateIso} (${dateInfo.weekdayZh}) dryRun=${dryRun}`);

  const state = loadState(statePath);
  const profilePrompt = (process.env.WA_JOB_PROFILE || '').trim();
  console.log(
    `[state] seenKeys=${Object.keys(state.seenJobs).length} usedVocab=${state.usedVocabTerms.length} profileLoaded=${profilePrompt.length > 0}`
  );

  // Step A: Direct official ATS & WA portal harvesting (fault-isolated, parallel)
  const fetched = await fetchAllNichePortals();
  const countLine = fetched.portalCounts
    .map((p) => `${p.channel}=${p.count}${p.note ? `(${p.note})` : ''}`)
    .join(' | ');
  console.log(`[portals] scanned=${fetched.portalsScanned} raw_items=${fetched.items.length} | ${countLine}`);

  // Step B: Exclude clinical/heavy-trade noise, hard-dedupe against persistent seenJobs, balance channels
  const { pool: candidatePool, droppedDupes: poolDupes, eligibleCount } = selectCandidatePool(
    fetched.items,
    state.seenJobs,
    45,
    10
  );
  console.log(`[pool] eligible=${eligibleCount} selected_for_prompt=${candidatePool.length} pre_deduped=${poolDupes}`);

  // Step C: Gemini curation + light search supplement for missing niche channels
  const prompt = buildNicheWeeklyPrompt({
    dateInfo,
    candidatePool,
    recentSeen: buildRecentSeenList(state, 60),
    usedVocabTerms: state.usedVocabTerms,
    profilePrompt
  });

  const { model, extracted, usage } = await callGeminiInteractions(prompt, cliModel);
  if (!extracted.text) {
    throw new Error('Gemini returned empty text output.');
  }

  // Step D: Strict detail-URL regex gate + live HTTP 200 verification for any non-pool URLs
  const rawParsed = parseNicheWeeklyResponse(extracted.text, candidatePool, extracted.citations);
  console.log(
    `[parse] parsed_valid_url=${rawParsed.jobs.length} dropped_invalid_url=${rawParsed.droppedInvalidUrl} vocab=${rawParsed.vocab.length}`
  );

  const verified = await verifyDetailJobs(rawParsed.jobs);

  // Step E: Final code-level dedupe check before sending
  const finalDedupe = dedupeJobs(verified.kept, state.seenJobs, 60, now.getTime());
  const finalJobs = finalDedupe.freshJobs;
  const totalDupes = poolDupes + finalDedupe.droppedCount;
  console.log(`[final] jobs=${finalJobs.length} final_deduped=${finalDedupe.droppedCount}`);

  if (finalJobs.length === 0) {
    throw new Error('Weekly niche scan produced 0 verified, non-duplicate detail-URL jobs.');
  }

  const parsed = { ...rawParsed, jobs: finalJobs };
  const emailPayload = renderNicheWeeklyEmail({
    dateInfo,
    parsed,
    meta: {
      portalsScanned: fetched.portalsScanned,
      rawFetched: fetched.items.length,
      droppedDupes: totalDupes,
      droppedInvalidUrl: rawParsed.droppedInvalidUrl + verified.droppedDeadUrl,
      model,
      estTokenUsd: usage.estTokenUsd
    }
  });

  if (htmlOut) {
    const dir = path.dirname(htmlOut);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(htmlOut, emailPayload.html, 'utf8');
    console.log(`[html] wrote preview to ${htmlOut}`);
  }

  // Step F: Send email and persist state JSON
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
    const nextState = recordNichePush(state, finalJobs, parsed.vocab, dateInfo.dateIso, nowIso);
    saveState(statePath, nextState);
    console.log(`[state] saved persistent state (${Object.keys(nextState.seenJobs).length} seen keys, ${nextState.usedVocabTerms.length} vocab terms)`);
  } else if (!dryRun) {
    console.warn('[state] skipped saving state because email was not confirmed sent');
  }

  const summaryMd = renderStepSummary({
    dateInfo,
    parsed,
    stats: {
      portalsScanned: fetched.portalsScanned,
      rawFetched: fetched.items.length,
      candidatePoolSize: candidatePool.length,
      portalCounts: fetched.portalCounts,
      droppedInvalidUrl: rawParsed.droppedInvalidUrl,
      droppedDeadUrl: verified.droppedDeadUrl,
      droppedDupes: totalDupes,
      model,
      searchQueries: extracted.webSearchQueries.length,
      usage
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
