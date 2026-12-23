// Pure helper functions for the WA/Perth Daily & Weekly Bilingual Job Digest.
// Zero external dependencies; safe to run on Node 22+ and import from Vitest.
// Public-repo rule: NEVER embed personal bio, home suburb, or email addresses here.

const WEEKDAY_MAP = {
  Sun: { index: 0, zh: '周日' },
  Mon: { index: 1, zh: '周一' },
  Tue: { index: 2, zh: '周二' },
  Wed: { index: 3, zh: '周三' },
  Thu: { index: 4, zh: '周四' },
  Fri: { index: 5, zh: '周五' },
  Sat: { index: 6, zh: '周六' }
};

const GEMINI_RATES_PER_M = {
  'gemini-3.5-flash-lite': { input: 0.30, output: 2.50 },
  'gemini-3.1-flash-lite': { input: 0.25, output: 1.50 },
  'gemini-3.8-flash': { input: 1.50, output: 7.50 },
  'gemini-3.5-flash': { input: 1.50, output: 7.50 }
};

const PRIORITY_META = {
  1: { label: 'P1 · IT / 系统 / 数据', short: 'P1 IT', color: '#2563eb', soft: '#eff6ff', border: '#bfdbfe' },
  2: { label: 'P2 · 后台 / 偏远包住 / 巡检', short: 'P2 后台', color: '#0f766e', soft: '#f0fdfa', border: '#99f6e4' },
  3: { label: 'P3 · FIFO / 工业 / 实验室', short: 'P3 工业', color: '#b45309', soft: '#fffbeb', border: '#fde68a' },
  4: { label: 'P4 · WFH / 远程支持', short: 'P4 远程', color: '#6d28d9', soft: '#f5f3ff', border: '#ddd6fe' }
};

const SOUTH_PERTH_RE =
  /\b(?:kwinana|jandakot|bibra\s*lake|henderson|canning\s*vale|rockingham|mandurah|cockburn|fremantle|welshpool|kewdale|myaree|o'connor|oconnor|spearwood|success|naval\s*base|hope\s*valley|baldivis|maddington|armadale)\b/i;

const REGIONAL_RE =
  /\b(?:regional|shire|wheatbelt|pilbara|kimberley|goldfields|kalgoorlie|esperance|geraldton|albany|bunbury|busselton|broome|karratha|port\s*hedland|newman|tom\s*price|exmouth|carnarvon|merredin|narrogin|northam|moora|accommodation|subsidis(?:ed|e)\s*housing|housing\s*provided|country\s*health)\b/i;

const WFH_RE = /\b(?:wfh|remote|work\s*from\s*home|fully\s*remote|anywhere\s*in\s*australia)\b/i;

export function getAwstDateInfo(date = new Date()) {
  const safeDate = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const fmt = new Intl.DateTimeFormat('en-AU', {
    timeZone: 'Australia/Perth',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short'
  });
  const parts = fmt.formatToParts(safeDate);
  const byType = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const year = byType.year || '2026';
  const month = byType.month || '01';
  const day = byType.day || '01';
  const wd = WEEKDAY_MAP[byType.weekday] || WEEKDAY_MAP.Mon;

  return {
    dateIso: `${year}-${month}-${day}`,
    dateZh: `${year}年${month}月${day}日`,
    weekdayIndex: wd.index,
    weekdayZh: wd.zh,
    mode: wd.index === 0 ? 'weekly' : 'daily'
  };
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

export function normalizeUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    u.hash = '';
    for (const param of [
      'utm_source',
      'utm_medium',
      'utm_campaign',
      'utm_term',
      'utm_content',
      'ref',
      'tracking',
      'trackingId',
      'refId',
      'trk',
      'fbclid',
      'gclid'
    ]) {
      u.searchParams.delete(param);
    }
    return u.toString().replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export function extractJobId(url) {
  const clean = normalizeUrl(url);
  if (!clean) return '';
  let u;
  try {
    u = new URL(clean);
  } catch {
    return '';
  }
  const host = u.hostname.toLowerCase();
  const path = u.pathname;

  if (host.includes('seek.com')) {
    const m = path.match(/\/job\/(\d+)/i);
    if (m) return `seek:${m[1]}`;
  }
  if (host.includes('jobs.wa.gov.au')) {
    const advertId = u.searchParams.get('AdvertID') || u.searchParams.get('advertid') || u.searchParams.get('ID') || u.searchParams.get('id');
    if (advertId && /^\d+$/.test(advertId)) return `wajobs:${advertId}`;
    const m = path.match(/\/jobs\/([^/?#]+)/i);
    if (m) return `wajobs:${m[1].toLowerCase()}`;
  }
  if (host.includes('indeed.com')) {
    const jk = u.searchParams.get('jk') || u.searchParams.get('vjk');
    if (jk) return `indeed:${jk.toLowerCase()}`;
  }
  if (host.includes('linkedin.com')) {
    const m = path.match(/\/jobs\/view\/(?:[^/]+-)?(\d+)/i);
    if (m) return `linkedin:${m[1]}`;
  }
  if (host.includes('jora.com')) {
    const m = path.match(/\/job\/([^/?#]+)/i);
    if (m) return `jora:${m[1].toLowerCase()}`;
  }
  return '';
}

export function isGenericSearchUrl(url) {
  const clean = normalizeUrl(url);
  if (!clean) return true;
  let u;
  try {
    u = new URL(clean);
  } catch {
    return true;
  }
  const host = u.hostname.toLowerCase();
  const path = u.pathname.toLowerCase();

  if (path === '' || path === '/') return true;
  if (host.includes('google.com') && path === '/search') return true;
  if (host.includes('seek.com')) {
    if (/\/job\/\d+/i.test(path)) return false;
    if (/^\/.*jobs(?:\/|$|-in-)/i.test(path) || path.includes('/search')) return true;
  }
  if (host.includes('indeed.com')) {
    if (u.searchParams.has('jk') || u.searchParams.has('vjk') || /\/viewjob/i.test(path)) return false;
    if (/\/jobs|\/q-/i.test(path)) return true;
  }
  if (host.includes('linkedin.com')) {
    if (/\/jobs\/view\//i.test(path)) return false;
    if (/\/jobs\/search/i.test(path) || path === '/jobs') return true;
  }
  if (host.includes('jora.com')) {
    if (/\/job\//i.test(path)) return false;
    if (/\/j\b|\/jobs/i.test(path)) return true;
  }
  if (host.includes('jobs.wa.gov.au')) {
    if (u.searchParams.has('AdvertID') || u.searchParams.has('ID') || /\/jobs\/[^/]+/i.test(path)) return false;
    if (/page\.php/i.test(path) && !u.searchParams.has('AdvertID')) return true;
    if (path === '/jobs' || path === '/search') return true;
  }
  return false;
}

export function isBareHomepageUrl(url) {
  const clean = normalizeUrl(url);
  if (!clean) return true;
  try {
    const u = new URL(clean);
    return (u.pathname === '' || u.pathname === '/') && !u.search;
  } catch {
    return true;
  }
}

export function companyTitleKey(company, title) {
  const norm = (v) =>
    String(v || '')
      .toLowerCase()
      .replace(/\b(?:pty|ltd|limited|australia|wa|inc|group)\b/g, ' ')
      .replace(/[^a-z0-9]+/g, '')
      .trim();
  const c = norm(company);
  const t = norm(title);
  if (!c && !t) return '';
  return `${c}::${t}`;
}

function isPortalDirectJobUrl(url) {
  const clean = normalizeUrl(url);
  if (!clean) return false;
  try {
    const u = new URL(clean);
    const host = u.hostname.toLowerCase();
    const path = u.pathname.toLowerCase();
    if (host.includes('seek.com') && /\/job\/\d+/i.test(path)) return true;
    if (host.includes('indeed.com') && (/\/viewjob/i.test(path) || u.searchParams.has('jk') || u.searchParams.has('vjk'))) return true;
    if (host.includes('linkedin.com') && /\/jobs\/view\//i.test(path)) return true;
    return false;
  } catch {
    return false;
  }
}

export function buildPortalSearchUrl(job = {}) {
  const titleEn = String(job.titleEn || job.title || '').trim();
  const companyEn = String(job.companyEn || job.company || '').trim();
  const locationEn = String(job.locationEn || 'Perth, WA').trim();
  const source = String(job.sourceName || '').trim().toLowerCase();
  const rawUrl = String(job.rawUrl || job.url || '').toLowerCase();
  const isRegional = REGIONAL_RE.test(locationEn);
  const where = isRegional ? 'Western Australia' : 'All Perth WA';
  const queryText = [titleEn, companyEn && !/employer listed/i.test(companyEn) ? companyEn : ''].filter(Boolean).join(' ').trim();

  if (source.includes('wa job') || source.includes('wa gov') || rawUrl.includes('jobs.wa.gov.au')) {
    return `https://www.google.com/search?q=${encodeURIComponent(`site:search.jobs.wa.gov.au "${titleEn}"`)}`;
  }
  if (source.includes('seek') || rawUrl.includes('seek.com')) {
    return `https://www.seek.com.au/jobs?keywords=${encodeURIComponent(queryText)}&where=${encodeURIComponent(where)}`;
  }
  if (source.includes('indeed') || rawUrl.includes('indeed.com')) {
    return `https://au.indeed.com/jobs?q=${encodeURIComponent(queryText)}&l=${encodeURIComponent(where)}`;
  }
  if (source.includes('linkedin') || rawUrl.includes('linkedin.com')) {
    return `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(queryText)}&location=${encodeURIComponent('Western Australia, Australia')}`;
  }
  if (source.includes('jora') || rawUrl.includes('jora.com')) {
    return `https://au.jora.com/j?q=${encodeURIComponent(queryText)}&l=${encodeURIComponent(where)}`;
  }
  return `https://www.google.com/search?q=${encodeURIComponent(`"${titleEn}" "${companyEn}" "${locationEn}" job`)}`;
}

function emptyState() {
  return {
    version: 1,
    updatedAt: null,
    seenJobs: {},
    weeklyLedger: [],
    usedIndustryTopics: [],
    usedTipTopics: []
  };
}

export function normalizeState(raw) {
  if (!raw || typeof raw !== 'object') return emptyState();
  return {
    version: 1,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : null,
    seenJobs: raw.seenJobs && typeof raw.seenJobs === 'object' ? raw.seenJobs : {},
    weeklyLedger: Array.isArray(raw.weeklyLedger) ? raw.weeklyLedger : [],
    usedIndustryTopics: Array.isArray(raw.usedIndustryTopics) ? raw.usedIndustryTopics : [],
    usedTipTopics: Array.isArray(raw.usedTipTopics) ? raw.usedTipTopics : []
  };
}

function jobSeenKeys(job) {
  const keys = [];
  const normUrl = normalizeUrl(job?.url || '');
  const isDirect = job?.linkMode === 'direct' || (!job?.linkMode && Boolean(normUrl) && !isGenericSearchUrl(normUrl));
  if (isDirect && normUrl && !isGenericSearchUrl(normUrl)) {
    keys.push(`url:${normUrl}`);
    const jobId = extractJobId(normUrl);
    if (jobId) keys.push(`id:${jobId}`);
  }
  const ct = companyTitleKey(job?.companyEn || job?.company, job?.titleEn || job?.title);
  if (ct && ct !== '::') keys.push(`ct:${ct}`);
  return keys;
}

function buildSeenLookup(seenJobs = {}, cutoffMs = 0) {
  const seenSet = new Set();
  for (const [k, entry] of Object.entries(seenJobs || {})) {
    const seenAt = typeof entry === 'string' ? entry : entry?.seenAt || entry?.lastSeenAt || '';
    const ts = Date.parse(seenAt);
    if (cutoffMs > 0 && Number.isFinite(ts) && ts < cutoffMs) continue;
    seenSet.add(k);
  }
  return seenSet;
}

export function dedupeJobs(jobs, seenState = {}, maxAgeDays = 30, nowMs = Date.now()) {
  const cutoffMs = maxAgeDays > 0 ? nowMs - maxAgeDays * 86_400_000 : 0;
  const seenJobs = seenState?.seenJobs && typeof seenState.seenJobs === 'object' ? seenState.seenJobs : seenState;
  const seenSet = buildSeenLookup(seenJobs, cutoffMs);
  const batchSet = new Set();
  const freshJobs = [];
  let droppedCount = 0;

  for (const job of jobs || []) {
    if (!job || typeof job !== 'object') continue;
    const keys = jobSeenKeys(job);
    const isDuplicate = keys.some((k) => seenSet.has(k) || batchSet.has(k));
    if (isDuplicate) {
      droppedCount += 1;
      continue;
    }
    for (const k of keys) batchSet.add(k);
    freshJobs.push(job);
  }

  return { freshJobs, droppedCount };
}

/**
 * @param {any} rawState
 * @param {number} [maxAgeDays]
 * @param {number} [nowMs]
 * @returns {{ version: number, updatedAt: string | null, seenJobs: Record<string, any>, weeklyLedger: Array<Record<string, any>>, usedIndustryTopics: string[], usedTipTopics: string[] }}
 */
export function pruneSeenState(rawState, maxAgeDays = 45, nowMs = Date.now()) {
  const state = normalizeState(rawState);
  const seenCutoff = nowMs - maxAgeDays * 86_400_000;
  const ledgerCutoff = nowMs - 8 * 86_400_000;

  /** @type {Record<string, any>} */
  const seenJobs = {};
  for (const [k, entry] of Object.entries(state.seenJobs)) {
    const seenAt = typeof entry === 'string' ? entry : entry?.seenAt || '';
    const ts = Date.parse(seenAt);
    if (Number.isFinite(ts) && ts < seenCutoff) continue;
    seenJobs[k] = entry;
  }

  const weeklyLedger = state.weeklyLedger.filter((entry) => {
    const ts = Date.parse(entry?.pushedAt || `${entry?.dateIso || ''}T00:00:00Z`);
    if (Number.isNaN(ts)) return false;
    return ts >= ledgerCutoff;
  });

  return {
    version: 1,
    updatedAt: state.updatedAt,
    seenJobs,
    weeklyLedger,
    usedIndustryTopics: state.usedIndustryTopics.slice(-30),
    usedTipTopics: state.usedTipTopics.slice(-40)
  };
}

/**
 * @param {any} rawState
 * @param {Array<Record<string, any>>} jobs
 * @param {string} dateIso
 * @param {string} [tipTopicKey]
 * @param {string} [nowIso]
 */
export function recordDailyPush(rawState, jobs, dateIso, tipTopicKey = '', nowIso = new Date().toISOString()) {
  const state = normalizeState(rawState);
  const nextSeen = { ...state.seenJobs };
  const nextLedger = [...state.weeklyLedger];
  const ledgerSeen = new Set(nextLedger.map((j) => companyTitleKey(j.companyEn, j.titleEn)));

  for (const job of jobs || []) {
    const label = `${job.titleEn || ''} @ ${job.companyEn || ''}`.trim();
    const jobId = extractJobId(job.url || '');
    for (const k of jobSeenKeys(job)) {
      nextSeen[k] = {
        seenAt: nowIso,
        dateIso,
        label,
        jobId
      };
    }
    const ct = companyTitleKey(job.companyEn, job.titleEn);
    if (!ct || !ledgerSeen.has(ct)) {
      if (ct) ledgerSeen.add(ct);
      nextLedger.push({
        dateIso,
        pushedAt: nowIso,
        priority: job.priority,
        matchScore: job.matchScore,
        commuteTagZh: job.commuteTagZh || '',
        titleEn: job.titleEn,
        companyEn: job.companyEn,
        locationEn: job.locationEn,
        salaryEn: job.salaryEn || '',
        workTypeEn: job.workTypeEn || '',
        url: job.url,
        linkMode: job.linkMode || (job.isSearchPageLink ? 'portal_search' : 'direct'),
        sourceName: job.sourceName || '',
        analysisZh: job.analysisZh || ''
      });
    }
  }

  const nextTips = [...state.usedTipTopics];
  const cleanTip = String(tipTopicKey || '').trim();
  if (cleanTip && !nextTips.includes(cleanTip)) nextTips.push(cleanTip);

  return pruneSeenState({
    ...state,
    updatedAt: dateIso,
    seenJobs: nextSeen,
    weeklyLedger: nextLedger,
    usedTipTopics: nextTips
  }, 45, Date.parse(nowIso) || Date.now());
}

export function recordWeeklyPush(rawState, industryTopicKey = '', bonusJobs = [], dateIso = '', nowIso = new Date().toISOString()) {
  const state = normalizeState(rawState);
  const nextSeen = { ...state.seenJobs };
  for (const job of bonusJobs || []) {
    const label = `${job.titleEn || ''} @ ${job.companyEn || ''}`.trim();
    const jobId = extractJobId(job.url || '');
    for (const k of jobSeenKeys(job)) {
      nextSeen[k] = { seenAt: nowIso, dateIso, label, jobId };
    }
  }

  const nextTopics = [...state.usedIndustryTopics];
  const cleanTopic = String(industryTopicKey || '').trim();
  if (cleanTopic && !nextTopics.includes(cleanTopic)) nextTopics.push(cleanTopic);

  return pruneSeenState({
    ...state,
    updatedAt: dateIso || state.updatedAt,
    seenJobs: nextSeen,
    usedIndustryTopics: nextTopics
  }, 45, Date.parse(nowIso) || Date.now());
}

export function buildRecentSeenList(rawState, limit = 50) {
  const state = normalizeState(rawState);
  const byLabel = new Map();
  for (const entry of Object.values(state.seenJobs)) {
    if (!entry || typeof entry !== 'object') continue;
    const label = String(entry.label || '').trim();
    if (!label) continue;
    const key = entry.jobId ? `${label} [${entry.jobId}]` : label;
    const prev = byLabel.get(key);
    if (!prev || String(entry.seenAt || '') > prev) {
      byLabel.set(key, String(entry.seenAt || ''));
    }
  }
  return [...byLabel.entries()]
    .sort((a, b) => b[1].localeCompare(a[1]))
    .slice(0, limit)
    .map(([k]) => k);
}

/**
 * Extracts text, tool search queries, citations (from both google_search_result
 * and inline url_citation annotations), and usage from Gemini Interactions API.
 */
export function extractInteractionResult(data) {
  const status = String(data?.status || 'UNKNOWN');
  const steps = Array.isArray(data?.steps) ? data.steps : [];
  const stepTypes = steps.map((s) => String(s?.type || 'unknown'));
  const querySet = new Set();
  const webSearchQueries = [];
  const citationSeen = new Set();
  const citations = [];
  const textParts = [];
  let searchResultKeys = [];

  const pushCitation = (rawUrl, rawTitle) => {
    const url = normalizeUrl(rawUrl || '');
    if (!url || citationSeen.has(url)) return;
    citationSeen.add(url);
    citations.push({
      url,
      title: String(rawTitle || '').trim().slice(0, 160)
    });
  };

  for (const step of steps) {
    if (!step || typeof step !== 'object') continue;
    if (step.type === 'google_search_call') {
      const queries = Array.isArray(step.arguments?.queries) ? step.arguments.queries : [];
      for (const q of queries) {
        const clean = String(q || '').trim();
        if (clean && !querySet.has(clean)) {
          querySet.add(clean);
          webSearchQueries.push(clean);
        }
      }
    } else if (step.type === 'google_search_result') {
      if (searchResultKeys.length === 0) {
        searchResultKeys = Object.keys(step).slice(0, 12);
      }
      const results = Array.isArray(step.result) ? step.result : [];
      for (const r of results) {
        if (!r || typeof r !== 'object') continue;
        pushCitation(r.url || r.link || r.uri, r.title || r.snippet);
      }
    } else if (step.type === 'model_output') {
      const content = Array.isArray(step.content) ? step.content : [];
      for (const block of content) {
        if (!block || typeof block !== 'object') continue;
        if (block.type === 'text' && typeof block.text === 'string') {
          textParts.push(block.text);
        }
        const annotations = Array.isArray(block.annotations) ? block.annotations : [];
        for (const ann of annotations) {
          if (!ann || ann.type !== 'url_citation') continue;
          pushCitation(ann.url, ann.title);
        }
      }
    }
  }

  return {
    status,
    stepTypes,
    text: textParts.join('\n').trim(),
    webSearchQueries,
    citations,
    searchResultKeys,
    usage: data?.usage && typeof data.usage === 'object' ? data.usage : null
  };
}

export function estimateGeminiCostUsd(model, usageMetadata) {
  const inputTokens = Math.max(
    0,
    Number(usageMetadata?.promptTokenCount ?? usageMetadata?.total_input_tokens) || 0
  );
  const outputTokens = Math.max(
    0,
    Number(usageMetadata?.candidatesTokenCount ?? usageMetadata?.total_output_tokens) || 0
  );
  const thoughtTokens = Math.max(
    0,
    Number(usageMetadata?.thoughtsTokenCount ?? usageMetadata?.total_thought_tokens) || 0
  );
  const totalTokens = Math.max(
    inputTokens + outputTokens + thoughtTokens,
    Number(usageMetadata?.totalTokenCount ?? usageMetadata?.total_tokens) || 0
  );
  const rate = GEMINI_RATES_PER_M[String(model || '').trim()] || { input: 1.50, output: 7.50 };
  const estTokenUsd =
    (inputTokens * rate.input + (outputTokens + thoughtTokens) * rate.output) / 1_000_000;
  return {
    inputTokens,
    outputTokens,
    thoughtTokens,
    totalTokens,
    estTokenUsd: Number(estTokenUsd.toFixed(6))
  };
}

export function buildDailyPrompt({ dateInfo, recentSeen = [], usedTipTopics = [], profilePrompt = '' }) {
  const cleanProfile = String(profilePrompt || '').trim();
  const profileSection = cleanProfile
    ? `\n<private_candidate_context>\nUse ONLY internally for matchScore (0-100), ranking, and tailoring applyAngleZh. STRICT PRIVACY RULE: NEVER echo, restate, paraphrase, or hint at any personal details (age, home suburb, graduation year, alma mater, language certificate, years of experience, or personal background) anywhere in the JSON output!\n${cleanProfile}\n</private_candidate_context>\n`
    : '\nScore jobs (0-100) for an entry-level/career-pivot candidate in southern Perth seeking stable, independent, low-customer-facing office/IT/records/light-field/regional-subsidised or remote roles.\n';

  const seenBlock = recentSeen.length > 0
    ? `\nDo NOT include any of these recently pushed jobs (skip duplicates):\n${recentSeen.slice(0, 50).map((s) => `- ${s}`).join('\n')}\n`
    : '';

  const tipBlock = usedTipTopics.length > 0
    ? `\nDo NOT reuse these career micro-tip topics: ${usedTipTopics.join(', ')}\n`
    : '';

  return `You are a WA (Western Australia) career research analyst. Today in Perth (AWST) is ${dateInfo.dateIso} (${dateInfo.weekdayZh}).
Use Google Search extensively right now to find REAL, CURRENT job listings in Perth & Western Australia posted within the last 24–48 hours (fall back up to 7 days only for rare Regional WA housing-subsidised or gov roles). Search Seek (seek.com.au), WA Government Jobs (search.jobs.wa.gov.au), Indeed AU (au.indeed.com), LinkedIn Jobs (linkedin.com/jobs), and Jora (au.jora.com).

Focus regions:
- Greater Perth (extra preference for South-of-River hubs: Kwinana, Jandakot, Bibra Lake, Henderson, Canning Vale, Rockingham, Mandurah, Cockburn, Fremantle, Welshpool/Kewdale)
- Regional WA Shires, WA Country Health, or mining/ag towns offering Accommodation Provided / Subsidised Housing

Select **6 to 8** genuinely high-value, distinct, active listings (quality over filler; never combine unrelated roles into one item) across these 4 Priority Tiers:
- Priority 1 (core focus): IT / Junior Dev / QA Tester / Rollout & Field IT Support / ERP-WMS-TMS support / AI & Automation support / Database & Data Migration / GIS & CAD / Government internal IT Support
- Priority 2: Stable indoor office & back-office operations (Operations Support, Procurement/Supply Chain Admin, Inventory Control, Document Control, Rostering, Compliance/Accounts/Data Audit, Data Entry, Records & Registry, Weighbridge/Dispatch Systems), Regional WA subsidised-housing admin/records/council roles, and independent low-social field audit/asset-photo/property-condition/GIS data-collection roles
- Priority 3: FIFO / mining / industrial entry or light-skilled roles (site office admin/purchasing, lab Sample Prep/Lab Tech, core logging/survey assistant, local industrial stores, paid traineeships)
- Priority 4: WFH / Remote roles (no-experience remote QA/testing, AI data annotation/evaluation, remote support/dev)

For each job, also check Glassdoor / Indeed / Reddit employer context, estimated pay if unlisted, and required tickets/licences or paid training (keep employer commentary objective — do NOT build a "blacklist/avoid" warning section).

Critical URL & freshness rules:
- SKIP any job marked "30+ days ago", expired, closed, or from prior months. Prioritize roles posted within the last 1–7 days and state the posting age honestly in postedDate.
- If Google Search returns the EXACT individual job-posting URL verbatim (e.g. search.jobs.wa.gov.au/jobs/... or an official employer career page), include it in "url".
- If Google Search only shows a category/listing-search snippet (very common for Seek, Indeed, and LinkedIn) WITHOUT the exact individual listing URL, SET "url": ""! NEVER guess, invent, extrapolate, or stitch an 8-digit Seek job ID, an Indeed ?jk= hash, a LinkedIn ID, or a WA Jobs AdvertID. We automatically attach a guaranteed-working portal search link when "url" is empty.
${profileSection}${seenBlock}${tipBlock}
Output ONLY a single valid JSON object (no markdown commentary outside the JSON block) matching this exact schema:
{
  "headlineKeywordsZh": ["关键词1", "关键词2", "关键词3"],
  "marketRadarZh": [
    { "tagZh": "短标签(2-4字)", "textZh": "精炼中文洞察，2-3行内，可保留原版英文职位名/关键术语" }
  ],
  "jobs": [
    {
      "priority": 1,
      "prioritySubtagZh": "IT切入|后台坐班|偏远包住|轻外勤巡检|FIFO工业|居家远程",
      "matchScore": 82,
      "commuteTagZh": "南区通勤|珀斯市区|偏远包住|FIFO轮班|WFH远程",
      "titleEn": "Exact original English job title",
      "companyEn": "Employer name (or recruiter + sector)",
      "locationEn": "Suburb / Region, WA",
      "salaryEn": "$XXk-$XXk + super or $XX/hr or Unlisted (est. ...)",
      "workTypeEn": "Full-time / Contract / Casual / Fixed-term",
      "postedDate": "YYYY-MM-DD or 1d ago",
      "sourceName": "Seek|WA Jobs|Indeed|LinkedIn|Jora|Employer Site",
      "url": "https://exact-verbatim-url-from-search-or-empty-string",
      "dutiesEn": ["Concise original English duty/requirement 1", "duty 2", "duty 3"],
      "analysisEn": "1-2 crisp English sentences summarizing role fit, core requirement, and standout benefit.",
      "analysisZh": "2-3句直击重点的中文拆解：说明真实门槛、雇主背景/口碑与预估薪资、所需证书(Tickets/Licences)或是否提供带薪培训。",
      "applyAngleZh": "1句战术级投递切入点，点出2-3个简历/求职信可直接呼应的英文JD关键词。"
    }
  ],
  "waCareerTip": {
    "topicKey": "unique-kebab-slug",
    "titleZh": "今日西澳求职微贴士标题",
    "bodyZh": "100-150字实用微知识，聚焦西澳本地招聘机制、证书性价比、政府申请或面试小技巧。"
  },
  "vocab": [
    {
      "termEn": "English Term",
      "tagZh": "IT/政府/行政/工业/求职",
      "meaningZh": "中文释义与求职场景用法",
      "exampleEn": "Short realistic JD or cover letter sentence."
    }
  ]
}
Requirements: marketRadarZh has 3-4 items; jobs has 6-8 items sorted best-first; vocab has 6-8 items. Zero personal bio in ANY field.`;
}

/**
 * @param {{ dateInfo: Record<string, any>, weeklyLedger?: Array<Record<string, any>>, usedIndustryTopics?: string[], profilePrompt?: string }} params
 */
export function buildWeeklyPrompt({ dateInfo, weeklyLedger = [], usedIndustryTopics = [], profilePrompt = '' }) {
  const cleanProfile = String(profilePrompt || '').trim();
  const profileSection = cleanProfile
    ? `\n<private_candidate_context>\nUse ONLY internally for ranking and action advice. STRICT PRIVACY RULE: NEVER echo, restate, or hint at any personal details anywhere in the JSON output!\n${cleanProfile}\n</private_candidate_context>\n`
    : '';

  const ledgerLines = weeklyLedger.slice(-50).map((j, idx) =>
    `${idx + 1}. [P${j.priority} | ${j.matchScore}/100] ${j.titleEn} @ ${j.companyEn} | ${j.locationEn} | ${j.salaryEn || 'Unlisted'} | ${j.dateIso} | ${j.url}`
  );
  const ledgerBlock = ledgerLines.length > 0
    ? ledgerLines.join('\n')
    : '(No daily ledger recorded yet this week — use Google Search to find 5 real current standout WA/Perth roles for this week.)';

  const topicBlock = usedIndustryTopics.length > 0
    ? `\nPreviously covered industry topics (DO NOT repeat): ${usedIndustryTopics.join(', ')}\n`
    : '';

  return `You are a WA (Western Australia) career strategy analyst preparing the Sunday Weekly Review for ${dateInfo.dateIso} (${dateInfo.dateZh}, AWST).

Below is the actual Mon–Sat pushed job ledger from this week:
${ledgerBlock}

Use Google Search lightly to:
1. Verify and enrich details for one **fresh, non-repeating WA Industry Ecosystem / Niche or Backup Role Deep-Dive** (choose from ideas like: mining site outsourcing chains, South-of-River marine/defence shipbuilding supply chain in Henderson, port/rail ops & maintenance contractors, third-party calibration/testing labs, local government officer grading levels, regional shire subsidised-housing admin systems, labour-hire stepping stones, WA public health records/data networks, etc. — pick one genuinely eye-opening and unique topic).
2. Optionally find 1–2 standout fresh Sunday postings (only if real and verified via Google Search with direct URLs).
${profileSection}${topicBlock}
Output ONLY a single valid JSON object (no markdown prose outside JSON):
{
  "marketTrendsZh": [
    { "tagZh": "短标签", "textZh": "1-2句提炼本周南区通勤圈、偏远小镇、IT/空间/政府岗、远程岗的真实招聘规律" }
  ],
  "top5": [
    {
      "rank": 1,
      "titleEn": "Exact English job title from ledger",
      "companyEn": "Employer name",
      "locationEn": "Location, WA",
      "salaryEn": "Salary / rate",
      "matchScore": 85,
      "url": "Exact URL from ledger",
      "whyApplyZh": "1句话核心推荐理由（门槛、卖点、锻炼价值）"
    }
  ],
  "sundayBonus": [
    {
      "titleEn": "Optional standout new Sunday role",
      "companyEn": "Employer",
      "locationEn": "Location, WA",
      "salaryEn": "Salary",
      "matchScore": 80,
      "sourceName": "Seek|WA Jobs|Indeed|LinkedIn|Jora|Employer Site",
      "url": "Exact verbatim URL from search, or empty string if only a search snippet appeared",
      "summaryZh": "1-2句中文推荐理由"
    }
  ],
  "industryDeepDive": {
    "topicKey": "unique-kebab-slug",
    "titleZh": "本周行业生态拆解标题",
    "ecosystemZh": "220-320字精炼拆解：产业链条怎么运转、为什么存在稳健的后台/兜底/敲门砖岗位、实际工作节奏与进入难点。",
    "employersEn": ["Representative WA Employer 1", "Employer 2", "Employer 3", "Employer 4"],
    "entryRolesEn": ["Entry/Backup Role 1", "Role 2", "Role 3"],
    "ticketsPathZh": "1-2句总结常见入职门槛、高性价比证书或投递路径。"
  },
  "nextWeekActionsZh": [
    { "titleZh": "轻量行动1标题", "detailZh": "1-2句具体可执行建议" },
    { "titleZh": "轻量行动2标题", "detailZh": "1-2句具体可执行建议" }
  ]
}
Requirements: marketTrendsZh has 3 items; top5 has up to 5 items (prefer real ledger items and preserve their exact URLs); sundayBonus has 0-2 items (empty array if none verified); zero personal bio in ANY field.`;
}

export function extractJsonObject(rawText) {
  let text = String(rawText || '').trim();
  if (!text) return null;

  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) text = fenced[1].trim();

  const tryParse = (str) => {
    try {
      const val = JSON.parse(str);
      return val && typeof val === 'object' && !Array.isArray(val) ? val : null;
    } catch {
      return null;
    }
  };

  const direct = tryParse(text);
  if (direct) return direct;

  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start >= 0 && end > start) {
    return tryParse(text.slice(start, end + 1));
  }
  return null;
}

function clampScore(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 65;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function clampPriority(value) {
  const n = Number(value);
  if (n === 1 || n === 2 || n === 3 || n === 4) return n;
  return 2;
}

function isSouthPerthLocation(locationEn, commuteTagZh) {
  return SOUTH_PERTH_RE.test(String(locationEn || '')) || /南区/.test(String(commuteTagZh || ''));
}

function isRegionalOrWfh(locationEn, commuteTagZh) {
  const text = `${locationEn || ''} ${commuteTagZh || ''}`;
  return REGIONAL_RE.test(text) || WFH_RE.test(text) || /偏远|包住|远程|WFH/i.test(text);
}

function resolveLinkFields(rawUrlInput, jobMeta, citationUrls) {
  const rawUrl = normalizeUrl(rawUrlInput || '');
  const isCitation = Boolean(rawUrl) && citationUrls.has(rawUrl);
  const canTryDirect =
    Boolean(rawUrl) &&
    !isBareHomepageUrl(rawUrl) &&
    !isGenericSearchUrl(rawUrl) &&
    (!isPortalDirectJobUrl(rawUrl) || isCitation);

  if (canTryDirect) {
    return {
      rawUrl,
      url: rawUrl,
      linkMode: isCitation ? 'direct' : 'candidate_direct',
      linkVerified: isCitation,
      isSearchPageLink: false
    };
  }

  return {
    rawUrl,
    url: buildPortalSearchUrl({ ...jobMeta, rawUrl }),
    linkMode: 'portal_search',
    linkVerified: false,
    isSearchPageLink: true
  };
}

export function parseDailyResponse(rawText, citations = []) {
  const obj = extractJsonObject(rawText);
  if (!obj) {
    throw new Error('Failed to parse valid JSON object from Gemini daily response.');
  }

  const citationUrls = new Set((citations || []).map((c) => normalizeUrl(c?.url || '')).filter(Boolean));
  const rawJobs = Array.isArray(obj.jobs) ? obj.jobs : [];
  const jobs = [];

  for (const item of rawJobs) {
    if (!item || typeof item !== 'object') continue;
    const titleEn = String(item.titleEn || item.title || '').trim();
    const companyEn = String(item.companyEn || item.company || '').trim() || 'Employer listed on portal';
    const locationEn = String(item.locationEn || 'Perth, WA').trim();
    const sourceName = String(item.sourceName || 'Job Board').trim();
    if (!titleEn) continue;

    const link = resolveLinkFields(
      item.url || '',
      { titleEn, companyEn, locationEn, sourceName },
      citationUrls
    );

    const dutiesEn = (Array.isArray(item.dutiesEn) ? item.dutiesEn : [])
      .map((d) => String(d || '').trim())
      .filter(Boolean)
      .slice(0, 4);

    jobs.push({
      priority: clampPriority(item.priority),
      prioritySubtagZh: String(item.prioritySubtagZh || '').trim() || PRIORITY_META[clampPriority(item.priority)].short,
      matchScore: clampScore(item.matchScore),
      commuteTagZh: String(item.commuteTagZh || '').trim() || '珀斯/西澳',
      titleEn,
      companyEn,
      locationEn,
      salaryEn: String(item.salaryEn || 'Unlisted').trim(),
      workTypeEn: String(item.workTypeEn || '').trim(),
      postedDate: String(item.postedDate || '').trim(),
      sourceName,
      rawUrl: link.rawUrl,
      url: link.url,
      linkMode: link.linkMode,
      linkVerified: link.linkVerified,
      isSearchPageLink: link.isSearchPageLink,
      dutiesEn,
      analysisEn: String(item.analysisEn || '').trim(),
      analysisZh: String(item.analysisZh || '').trim(),
      applyAngleZh: String(item.applyAngleZh || '').trim()
    });
  }

  jobs.sort((a, b) => a.priority - b.priority || b.matchScore - a.matchScore);

  const headlineKeywordsZh = (Array.isArray(obj.headlineKeywordsZh) ? obj.headlineKeywordsZh : [])
    .map((k) => String(k || '').trim())
    .filter(Boolean)
    .slice(0, 3);

  const marketRadarZh = (Array.isArray(obj.marketRadarZh) ? obj.marketRadarZh : [])
    .map((m) => {
      if (typeof m === 'string') return { tagZh: '发现', textZh: m.trim() };
      return {
        tagZh: String(m?.tagZh || '发现').trim(),
        textZh: String(m?.textZh || m?.text || '').trim()
      };
    })
    .filter((m) => m.textZh)
    .slice(0, 4);

  const rawTip = obj.waCareerTip && typeof obj.waCareerTip === 'object' ? obj.waCareerTip : null;
  const waCareerTip = rawTip && String(rawTip.bodyZh || '').trim()
    ? {
        topicKey: String(rawTip.topicKey || '').trim(),
        titleZh: String(rawTip.titleZh || '今日西澳求职微贴士').trim(),
        bodyZh: String(rawTip.bodyZh || '').trim()
      }
    : null;

  const vocab = (Array.isArray(obj.vocab) ? obj.vocab : [])
    .map((v) => ({
      termEn: String(v?.termEn || v?.term || '').trim(),
      tagZh: String(v?.tagZh || '').trim(),
      meaningZh: String(v?.meaningZh || v?.meaning || '').trim(),
      exampleEn: String(v?.exampleEn || v?.example || '').trim()
    }))
    .filter((v) => v.termEn && v.meaningZh)
    .slice(0, 8);

  return {
    headlineKeywordsZh,
    marketRadarZh,
    jobs,
    waCareerTip,
    vocab
  };
}

export function parseWeeklyResponse(rawText, citations = [], weeklyLedger = []) {
  const obj = extractJsonObject(rawText);
  if (!obj) {
    throw new Error('Failed to parse valid JSON object from Gemini weekly response.');
  }

  const citationUrls = new Set((citations || []).map((c) => normalizeUrl(c?.url || '')).filter(Boolean));
  const ledgerByKey = new Map();
  for (const l of weeklyLedger || []) {
    const k = companyTitleKey(l?.companyEn, l?.titleEn);
    if (k && l?.url) ledgerByKey.set(k, l);
  }

  const marketTrendsZh = (Array.isArray(obj.marketTrendsZh) ? obj.marketTrendsZh : [])
    .map((t) => {
      if (typeof t === 'string') return { tagZh: '趋势', textZh: t.trim() };
      return {
        tagZh: String(t?.tagZh || '趋势').trim(),
        textZh: String(t?.textZh || '').trim()
      };
    })
    .filter((t) => t.textZh)
    .slice(0, 4);

  const top5 = (Array.isArray(obj.top5) ? obj.top5 : [])
    .map((item, idx) => {
      const titleEn = String(item?.titleEn || '').trim();
      const companyEn = String(item?.companyEn || '').trim() || 'Employer';
      const locationEn = String(item?.locationEn || 'Perth, WA').trim();
      const ledgerEntry = ledgerByKey.get(companyTitleKey(companyEn, titleEn));
      const sourceName = String(item?.sourceName || ledgerEntry?.sourceName || 'Job Board').trim();

      let link;
      if (ledgerEntry?.url) {
        const ledgerUrl = normalizeUrl(ledgerEntry.url);
        const ledgerMode = ledgerEntry.linkMode || (isGenericSearchUrl(ledgerUrl) ? 'portal_search' : 'direct');
        link = {
          rawUrl: ledgerUrl,
          url: ledgerUrl,
          linkMode: ledgerMode,
          linkVerified: ledgerMode === 'direct',
          isSearchPageLink: ledgerMode === 'portal_search'
        };
      } else {
        link = resolveLinkFields(item?.url || '', { titleEn, companyEn, locationEn, sourceName }, citationUrls);
      }

      return {
        rank: Number(item?.rank) || idx + 1,
        titleEn,
        companyEn,
        locationEn,
        salaryEn: String(item?.salaryEn || 'Unlisted').trim(),
        matchScore: clampScore(item?.matchScore),
        sourceName,
        rawUrl: link.rawUrl,
        url: link.url,
        linkMode: link.linkMode,
        linkVerified: link.linkVerified,
        isSearchPageLink: link.isSearchPageLink,
        whyApplyZh: String(item?.whyApplyZh || '').trim()
      };
    })
    .filter((item) => item.titleEn && item.url)
    .slice(0, 5);

  const sundayBonus = (Array.isArray(obj.sundayBonus) ? obj.sundayBonus : [])
    .map((item) => {
      const titleEn = String(item?.titleEn || '').trim();
      const companyEn = String(item?.companyEn || '').trim();
      const locationEn = String(item?.locationEn || 'Perth, WA').trim();
      const sourceName = String(item?.sourceName || 'Job Board').trim();
      const link = resolveLinkFields(item?.url || '', { titleEn, companyEn, locationEn, sourceName }, citationUrls);
      return {
        titleEn,
        companyEn,
        locationEn,
        salaryEn: String(item?.salaryEn || 'Unlisted').trim(),
        matchScore: clampScore(item?.matchScore),
        sourceName,
        rawUrl: link.rawUrl,
        url: link.url,
        linkMode: link.linkMode,
        linkVerified: link.linkVerified,
        isSearchPageLink: link.isSearchPageLink,
        summaryZh: String(item?.summaryZh || '').trim()
      };
    })
    .filter((item) => item.titleEn && item.url)
    .slice(0, 2);

  const rawDive = obj.industryDeepDive && typeof obj.industryDeepDive === 'object' ? obj.industryDeepDive : null;
  const industryDeepDive = rawDive && String(rawDive.ecosystemZh || '').trim()
    ? {
        topicKey: String(rawDive.topicKey || '').trim(),
        titleZh: String(rawDive.titleZh || '西澳特色行业生态拆解').trim(),
        ecosystemZh: String(rawDive.ecosystemZh || '').trim(),
        employersEn: (Array.isArray(rawDive.employersEn) ? rawDive.employersEn : [])
          .map((e) => String(e || '').trim())
          .filter(Boolean)
          .slice(0, 6),
        entryRolesEn: (Array.isArray(rawDive.entryRolesEn) ? rawDive.entryRolesEn : [])
          .map((r) => String(r || '').trim())
          .filter(Boolean)
          .slice(0, 6),
        ticketsPathZh: String(rawDive.ticketsPathZh || '').trim()
      }
    : null;

  const nextWeekActionsZh = (Array.isArray(obj.nextWeekActionsZh) ? obj.nextWeekActionsZh : [])
    .map((a) => {
      if (typeof a === 'string') return { titleZh: '行动建议', detailZh: a.trim() };
      return {
        titleZh: String(a?.titleZh || '行动建议').trim(),
        detailZh: String(a?.detailZh || '').trim()
      };
    })
    .filter((a) => a.detailZh)
    .slice(0, 3);

  return {
    marketTrendsZh,
    top5,
    sundayBonus,
    industryDeepDive,
    nextWeekActionsZh
  };
}

export function computeWeeklyStats(weeklyLedger = []) {
  const counts = { 1: 0, 2: 0, 3: 0, 4: 0 };
  let southPerth = 0;
  let regional = 0;
  let wfh = 0;
  let maxScore = 0;

  for (const job of weeklyLedger || []) {
    const p = clampPriority(job?.priority);
    counts[p] += 1;
    const score = Number(job?.matchScore) || 0;
    if (score > maxScore) maxScore = score;
    const text = `${job?.locationEn || ''} ${job?.commuteTagZh || ''}`;
    if (SOUTH_PERTH_RE.test(text) || /南区/.test(text)) southPerth += 1;
    if (REGIONAL_RE.test(text) || /偏远|包住/.test(text)) regional += 1;
    if (WFH_RE.test(text) || /远程|WFH/i.test(text)) wfh += 1;
  }

  return {
    total: (weeklyLedger || []).length,
    priorityCounts: counts,
    southPerth,
    regional,
    wfh,
    maxScore
  };
}

function scoreColor(score) {
  if (score >= 82) return { fg: '#047857', bg: '#ecfdf5', border: '#a7f3d0' };
  if (score >= 70) return { fg: '#1d4ed8', bg: '#eff6ff', border: '#bfdbfe' };
  return { fg: '#475569', bg: '#f1f5f9', border: '#cbd5e1' };
}

function employerReviewUrl(companyEn) {
  const query = `"${companyEn}" Perth reviews reddit OR glassdoor OR indeed`;
  return `https://www.google.com/search?q=${encodeURIComponent(query)}`;
}

function renderKpiCell(label, value, sub, accent = '#0f172a') {
  return `<td width="50%" style="padding:4px;vertical-align:top;">
    <div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:10px;padding:10px 12px;">
      <div style="font-size:11px;color:#64748b;letter-spacing:0.02em;">${escapeHtml(label)}</div>
      <div style="font-size:20px;font-weight:700;color:${accent};line-height:1.25;margin-top:2px;">${escapeHtml(value)}</div>
      <div style="font-size:11px;color:#64748b;margin-top:1px;">${escapeHtml(sub)}</div>
    </div>
  </td>`;
}

function linkMetaForJob(j) {
  const isDirect = j.linkMode === 'direct' || (j.linkMode !== 'portal_search' && !j.isSearchPageLink);
  const srcRaw = String(j.sourceName || 'Job Board').trim();
  const srcLabel = /employer/i.test(srcRaw) ? 'Google' : srcRaw;
  if (isDirect) {
    return {
      isDirect: true,
      indexLabel: '直达原帖 →',
      btnLabel: '直达原帖 · Apply →',
      badgeHtml: '<span style="display:inline-block;padding:2px 7px;border-radius:999px;background:#ecfdf5;color:#047857;border:1px solid #a7f3d0;font-size:11px;font-weight:700;margin-left:4px;">✓ 实链已验</span>'
    };
  }
  return {
    isDirect: false,
    indexLabel: `在 ${srcLabel} 定位 →`,
    btnLabel: `在 ${srcLabel} 定位该岗位 →`,
    badgeHtml: '<span style="display:inline-block;padding:2px 7px;border-radius:999px;background:#f8fafc;color:#475569;border:1px solid #cbd5e1;font-size:11px;font-weight:600;margin-left:4px;">直搜定位</span>'
  };
}

export function renderDailyEmail({ dateInfo, parsed, meta = {} }) {
  const jobs = parsed?.jobs || [];
  const keywords = (parsed?.headlineKeywordsZh || []).slice(0, 3).join(' · ') || '珀斯南区与西澳精选岗位';
  const subject = `【西澳每日新职位双语简报】${dateInfo.dateIso}：${keywords}`;
  const masthead = `🇦🇺 西澳/珀斯每日新职位双语简报 (WA Daily Job Digest) — ${dateInfo.dateZh}`;

  const topScore = jobs.reduce((max, j) => Math.max(max, j.matchScore || 0), 0);
  const southCount = jobs.filter((j) => isSouthPerthLocation(j.locationEn, j.commuteTagZh)).length;
  const regWfhCount = jobs.filter((j) => isRegionalOrWfh(j.locationEn, j.commuteTagZh)).length;
  const p1Count = jobs.filter((j) => j.priority === 1).length;

  const radarHtml = (parsed?.marketRadarZh || [])
    .map(
      (r) => `<li style="margin:0 0 8px 0;line-height:1.58;font-size:14px;color:#1e293b;">
        <span style="display:inline-block;padding:1px 6px;border-radius:4px;background:#fef3c7;color:#92400e;font-size:11px;font-weight:700;margin-right:6px;vertical-align:1px;">${escapeHtml(r.tagZh)}</span>${escapeHtml(r.textZh)}
      </li>`
    )
    .join('');

  const indexCardsHtml = jobs
    .map((j, idx) => {
      const pm = PRIORITY_META[j.priority] || PRIORITY_META[2];
      const sc = scoreColor(j.matchScore);
      const lm = linkMetaForJob(j);
      return `<div style="padding:10px 12px;border-bottom:1px solid #e2e8f0;background:${idx % 2 === 0 ? '#ffffff' : '#f8fafc'};">
        <div style="margin-bottom:4px;">
          <span style="display:inline-block;padding:2px 7px;border-radius:999px;background:${pm.soft};color:${pm.color};border:1px solid ${pm.border};font-size:11px;font-weight:700;margin-right:5px;">${escapeHtml(pm.short)}</span>
          <span style="display:inline-block;padding:2px 7px;border-radius:999px;background:${sc.bg};color:${sc.fg};border:1px solid ${sc.border};font-size:11px;font-weight:700;margin-right:5px;">${j.matchScore}/100</span>
          <span style="font-size:11px;color:#64748b;">${escapeHtml(j.commuteTagZh)}</span>
        </div>
        <div style="font-size:14px;font-weight:700;color:#0f172a;line-height:1.35;">${idx + 1}. ${escapeHtml(j.titleEn)}</div>
        <div style="font-size:12px;color:#475569;margin-top:2px;line-height:1.45;">
          ${escapeHtml(j.companyEn)} · ${escapeHtml(j.locationEn)} · <span style="color:#0f172a;font-weight:600;">${escapeHtml(j.salaryEn)}</span>
          &nbsp;<a href="${escapeHtml(j.url)}" style="color:#2563eb;font-weight:600;text-decoration:none;white-space:nowrap;">${escapeHtml(lm.indexLabel)}</a>
        </div>
      </div>`;
    })
    .join('');

  const detailCardsHtml = jobs
    .map((j, idx) => {
      const pm = PRIORITY_META[j.priority] || PRIORITY_META[2];
      const sc = scoreColor(j.matchScore);
      const dutiesHtml = (j.dutiesEn || [])
        .map((d) => `<li style="margin:0 0 4px 0;font-size:13px;color:#334155;line-height:1.48;">${escapeHtml(d)}</li>`)
        .join('');
      const metaBits = [j.sourceName, j.postedDate, j.workTypeEn].filter(Boolean).map(escapeHtml).join(' · ');
      const lm = linkMetaForJob(j);
      return `<div style="margin:0 0 16px 0;background:#ffffff;border:1px solid #e2e8f0;border-left:4px solid ${pm.color};border-radius:10px;padding:14px 14px 12px;">
        <div style="margin-bottom:6px;line-height:1.9;">
          <span style="display:inline-block;padding:2px 8px;border-radius:999px;background:${pm.soft};color:${pm.color};border:1px solid ${pm.border};font-size:11px;font-weight:700;margin-right:4px;">${escapeHtml(pm.short)} · ${escapeHtml(j.prioritySubtagZh)}</span>
          <span style="display:inline-block;padding:2px 8px;border-radius:999px;background:${sc.bg};color:${sc.fg};border:1px solid ${sc.border};font-size:11px;font-weight:700;margin-right:4px;">匹配 ${j.matchScore}/100</span>
          <span style="display:inline-block;padding:2px 8px;border-radius:999px;background:#f1f5f9;color:#334155;font-size:11px;font-weight:600;">${escapeHtml(j.commuteTagZh)}</span>${lm.badgeHtml}
        </div>
        <div style="font-size:16px;font-weight:700;color:#0f172a;line-height:1.35;">#${idx + 1} ${escapeHtml(j.titleEn)}</div>
        <div style="font-size:13px;color:#334155;margin-top:3px;line-height:1.5;">
          <strong>${escapeHtml(j.companyEn)}</strong> · ${escapeHtml(j.locationEn)}
        </div>
        <div style="font-size:12px;color:#475569;margin-top:2px;">
          <strong style="color:#0f172a;">${escapeHtml(j.salaryEn)}</strong>${metaBits ? ` · ${metaBits}` : ''}
        </div>
        ${dutiesHtml ? `<ul style="margin:10px 0 10px 18px;padding:0;">${dutiesHtml}</ul>` : ''}
        <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:10px 12px;margin-top:8px;">
          ${j.analysisEn ? `<div style="font-size:13px;color:#1e293b;line-height:1.52;margin-bottom:6px;"><strong style="color:#334155;">EN:</strong> ${escapeHtml(j.analysisEn)}</div>` : ''}
          ${j.analysisZh ? `<div style="font-size:13.5px;color:#0f172a;line-height:1.6;"><strong style="color:${pm.color};">中文拆解：</strong>${escapeHtml(j.analysisZh)}</div>` : ''}
          ${j.applyAngleZh ? `<div style="font-size:13px;color:#78350f;background:#fffbeb;border-radius:6px;padding:7px 9px;margin-top:7px;line-height:1.52;"><strong>🎯 投递切入点：</strong>${escapeHtml(j.applyAngleZh)}</div>` : ''}
        </div>
        <div style="margin-top:11px;line-height:2.4;">
          <a href="${escapeHtml(j.url)}" style="display:inline-block;padding:8px 14px;background:#0f172a;color:#ffffff;font-size:13px;font-weight:600;border-radius:7px;text-decoration:none;margin-right:8px;">${escapeHtml(lm.btnLabel)}</a>
          <a href="${escapeHtml(employerReviewUrl(j.companyEn))}" style="display:inline-block;padding:7px 11px;background:#f1f5f9;color:#334155;font-size:12px;font-weight:600;border-radius:7px;border:1px solid #cbd5e1;text-decoration:none;">查雇主口碑 ↗</a>
        </div>
      </div>`;
    })
    .join('');

  const tipHtml = parsed?.waCareerTip
    ? `<div style="margin:20px 0 0;background:#fffbeb;border:1px solid #fde68a;border-left:4px solid #f59e0b;border-radius:10px;padding:13px 14px;">
        <div style="font-size:14px;font-weight:700;color:#92400e;margin-bottom:4px;">🧭 今日西澳求职微贴士 · ${escapeHtml(parsed.waCareerTip.titleZh)}</div>
        <div style="font-size:13.5px;color:#451a03;line-height:1.6;">${escapeHtml(parsed.waCareerTip.bodyZh)}</div>
      </div>`
    : '';

  const vocabHtml = (parsed?.vocab || [])
    .map(
      (v) => `<div style="padding:9px 12px;border-bottom:1px solid #e2e8f0;">
        <div style="font-size:14px;font-weight:700;color:#0f172a;">
          ${escapeHtml(v.termEn)}${v.tagZh ? ` <span style="font-size:11px;font-weight:600;color:#475569;background:#e2e8f0;padding:1px 6px;border-radius:4px;margin-left:4px;">${escapeHtml(v.tagZh)}</span>` : ''}
        </div>
        <div style="font-size:13px;color:#1e293b;margin-top:2px;line-height:1.5;">${escapeHtml(v.meaningZh)}</div>
        ${v.exampleEn ? `<div style="font-size:12px;color:#64748b;margin-top:2px;font-style:italic;line-height:1.45;">"${escapeHtml(v.exampleEn)}"</div>` : ''}
      </div>`
    )
    .join('');

  const footerBits = [];
  if (meta.model) footerBits.push(`Model: ${meta.model}`);
  if (typeof meta.searchQueries === 'number') footerBits.push(`Google Searches: ${meta.searchQueries}`);
  if (typeof meta.droppedDupes === 'number') footerBits.push(`Deduped: ${meta.droppedDupes}`);
  if (meta.estTokenUsd !== undefined) footerBits.push(`Est. cost: $${Number(meta.estTokenUsd).toFixed(4)} USD`);

  const html = `<!doctype html>
<html lang="zh-CN">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'PingFang SC','Microsoft YaHei',sans-serif;color:#0f172a;">
  <div style="max-width:640px;margin:0 auto;padding:12px 10px 28px;">
    <div style="background:#0f172a;border-top:4px solid #f59e0b;border-radius:12px;padding:18px 16px;color:#f8fafc;">
      <div style="margin-bottom:8px;">
        <span style="display:inline-block;padding:2px 8px;border-radius:999px;background:#1e293b;color:#fbbf24;font-size:11px;font-weight:700;letter-spacing:0.04em;">${escapeHtml(dateInfo.weekdayZh)} · AWST · API EDITION</span>
      </div>
      <h1 style="margin:0;font-size:19px;line-height:1.38;font-weight:700;color:#ffffff;">${escapeHtml(masthead)}</h1>
    </div>

    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:10px 0 6px;border-collapse:collapse;">
      <tr>
        ${renderKpiCell('今日精选岗位', `${jobs.length} 岗`, `含 P1 IT ${p1Count} 岗`, '#0f172a')}
        ${renderKpiCell('最高匹配分', `${topScore}/100`, '已排除往期重复', '#047857')}
      </tr>
      <tr>
        ${renderKpiCell('南区通勤圈', `${southCount} 岗`, 'Kwinana / Jandakot 等', '#2563eb')}
        ${renderKpiCell('偏远包住 / WFH', `${regWfhCount} 岗`, 'Regional WA / Remote', '#6d28d9')}
      </tr>
    </table>

    <div style="margin:12px 0 0;background:#ffffff;border:1px solid #e2e8f0;border-radius:10px;padding:14px 14px 8px;">
      <h2 style="margin:0 0 10px;font-size:15px;color:#0f172a;line-height:1.4;">💡 今日视野拓展与核心发现（手机端逐条换行速览）：</h2>
      <ul style="margin:0;padding:0 0 0 18px;">${radarHtml}</ul>
    </div>

    <div style="margin:18px 0 0;">
      <h2 style="margin:0 0 8px;font-size:15px;color:#0f172a;">🗂️ Part 1 · 今日岗位一眼速览</h2>
      <div style="border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;background:#ffffff;">${indexCardsHtml}</div>
    </div>

    <div style="margin:20px 0 0;">
      <h2 style="margin:0 0 10px;font-size:15px;color:#0f172a;">🔎 Part 2 · 精选岗位深度双语拆解</h2>
      ${detailCardsHtml}
    </div>

    ${tipHtml}

    ${vocabHtml ? `<div style="margin:20px 0 0;">
      <h2 style="margin:0 0 8px;font-size:15px;color:#0f172a;">📘 今日高频求职英语卡（${(parsed?.vocab || []).length} 词）</h2>
      <div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;">${vocabHtml}</div>
    </div>` : ''}

    <div style="margin:18px 0 0;padding:10px 12px;font-size:11.5px;color:#64748b;line-height:1.55;text-align:center;">
      ${escapeHtml(footerBits.join(' · ') || 'Automated WA Job Digest')}
      <br>仅标注「✓ 实链已验」的按钮直达原始帖子；未获官方直链的岗位已自动改为对应招聘网站直搜定位，避免 404。投递前请核对最新截止时间。
    </div>
  </div>
</body>
</html>`;

  const textLines = [
    masthead,
    `今日精选: ${jobs.length} 岗 | 最高匹配: ${topScore}/100 | 南区: ${southCount} | 偏远/WFH: ${regWfhCount}`,
    '',
    '💡 今日视野拓展与核心发现：',
    ...(parsed?.marketRadarZh || []).map((r) => `- [${r.tagZh}] ${r.textZh}`),
    '',
    '🗂️ Part 1 · 今日岗位一眼速览',
    ...jobs.map((j, i) => `${i + 1}. [P${j.priority} ${j.matchScore}/100] ${j.titleEn} @ ${j.companyEn} (${j.locationEn}) | ${j.salaryEn}\n   ${j.url}`),
    '',
    '🔎 Part 2 · 精选岗位深度双语拆解',
    ...jobs.flatMap((j, i) => [
      `#${i + 1} [P${j.priority}·${j.prioritySubtagZh} | ${j.matchScore}/100 | ${j.commuteTagZh}] ${j.titleEn}`,
      `${j.companyEn} · ${j.locationEn} · ${j.salaryEn}`,
      ...(j.dutiesEn || []).map((d) => `  - ${d}`),
      j.analysisEn ? `EN: ${j.analysisEn}` : '',
      j.analysisZh ? `中文拆解: ${j.analysisZh}` : '',
      j.applyAngleZh ? `投递切入点: ${j.applyAngleZh}` : '',
      `Apply: ${j.url}`,
      ''
    ]),
    parsed?.waCareerTip ? `🧭 ${parsed.waCareerTip.titleZh}\n${parsed.waCareerTip.bodyZh}\n` : '',
    '📘 今日高频求职英语卡',
    ...(parsed?.vocab || []).map((v) => `- ${v.termEn}: ${v.meaningZh}${v.exampleEn ? ` ("${v.exampleEn}")` : ''}`),
    '',
    footerBits.join(' · ')
  ].filter((l) => l !== null && l !== undefined);

  return { subject, html, text: textLines.join('\n') };
}

function renderProgressBar(label, count, total, color) {
  const pct = total > 0 ? Math.round((count / total) * 100) : 0;
  return `<div style="margin:6px 0;">
    <div style="font-size:12px;color:#334155;margin-bottom:2px;">
      <strong style="color:${color};">${escapeHtml(label)}</strong> · ${count} 岗 (${pct}%)
    </div>
    <div style="width:100%;height:7px;background:#e2e8f0;border-radius:999px;overflow:hidden;">
      <div style="width:${Math.max(count > 0 ? 4 : 0, pct)}%;height:7px;background:${color};border-radius:999px;"></div>
    </div>
  </div>`;
}

export function renderWeeklyEmail({ dateInfo, parsed, weeklyStats, meta = {} }) {
  const subject = `【西澳每周求职策略复盘周报】${dateInfo.dateIso}：本周 Top 5 必投机会与西澳行业认知`;
  const masthead = `🇦🇺 西澳/珀斯每周求职策略复盘周报 (WA Weekly Job Review) — ${dateInfo.dateZh}`;
  const stats = weeklyStats || { total: 0, priorityCounts: { 1: 0, 2: 0, 3: 0, 4: 0 }, southPerth: 0, regional: 0, wfh: 0, maxScore: 0 };
  const medals = ['🥇', '🥈', '🥉', '4️⃣', '5️⃣'];

  const trendsHtml = (parsed?.marketTrendsZh || [])
    .map(
      (t) => `<li style="margin:0 0 8px 0;font-size:14px;line-height:1.58;color:#1e293b;">
        <span style="display:inline-block;padding:1px 6px;border-radius:4px;background:#dbeafe;color:#1e40af;font-size:11px;font-weight:700;margin-right:6px;">${escapeHtml(t.tagZh)}</span>${escapeHtml(t.textZh)}
      </li>`
    )
    .join('');

  const top5Html = (parsed?.top5 || [])
    .map((j, idx) => {
      const sc = scoreColor(j.matchScore);
      const lm = linkMetaForJob(j);
      return `<div style="margin:0 0 12px 0;background:#ffffff;border:1px solid #e2e8f0;border-left:4px solid #f59e0b;border-radius:10px;padding:13px 14px;">
        <div style="margin-bottom:4px;">
          <span style="font-size:15px;margin-right:4px;">${medals[idx] || `#${idx + 1}`}</span>
          <span style="display:inline-block;padding:2px 7px;border-radius:999px;background:${sc.bg};color:${sc.fg};border:1px solid ${sc.border};font-size:11px;font-weight:700;">匹配 ${j.matchScore}/100</span>${lm.badgeHtml}
        </div>
        <div style="font-size:15.5px;font-weight:700;color:#0f172a;line-height:1.35;">${escapeHtml(j.titleEn)}</div>
        <div style="font-size:12.5px;color:#475569;margin-top:2px;">${escapeHtml(j.companyEn)} · ${escapeHtml(j.locationEn)} · <strong style="color:#0f172a;">${escapeHtml(j.salaryEn)}</strong></div>
        <div style="font-size:13.5px;color:#1e293b;margin-top:6px;line-height:1.55;"><strong>推荐理由：</strong>${escapeHtml(j.whyApplyZh)}</div>
        <div style="margin-top:9px;">
          <a href="${escapeHtml(j.url)}" style="display:inline-block;padding:7px 13px;background:#0f172a;color:#ffffff;font-size:12.5px;font-weight:600;border-radius:6px;text-decoration:none;">${escapeHtml(lm.btnLabel)}</a>
        </div>
      </div>`;
    })
    .join('');

  const bonusHtml = (parsed?.sundayBonus || []).length > 0
    ? `<div style="margin:18px 0 0;">
        <h2 style="margin:0 0 8px;font-size:15px;color:#0f172a;">⚡ 周日顺带新发现</h2>
        ${parsed.sundayBonus.map((b) => {
          const lm = linkMetaForJob(b);
          return `<div style="margin:0 0 10px 0;background:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;padding:12px;">
          <div style="font-size:14.5px;font-weight:700;color:#0f172a;">${escapeHtml(b.titleEn)}${lm.badgeHtml}</div>
          <div style="font-size:12px;color:#475569;margin-top:2px;">${escapeHtml(b.companyEn)} · ${escapeHtml(b.locationEn)} · ${escapeHtml(b.salaryEn)} · ${b.matchScore}/100</div>
          <div style="font-size:13px;color:#1e293b;margin-top:5px;line-height:1.55;">${escapeHtml(b.summaryZh)}</div>
          <div style="margin-top:7px;"><a href="${escapeHtml(b.url)}" style="font-size:12.5px;color:#2563eb;font-weight:600;text-decoration:none;">${escapeHtml(lm.indexLabel)}</a></div>
        </div>`;
        }).join('')}
      </div>`
    : '';

  const dive = parsed?.industryDeepDive;
  const diveHtml = dive
    ? `<div style="margin:20px 0 0;background:#ffffff;border:1px solid #cbd5e1;border-top:4px solid #0f766e;border-radius:10px;padding:14px;">
        <div style="font-size:11px;font-weight:700;color:#0f766e;letter-spacing:0.04em;margin-bottom:4px;">🧭 本周行业生态与冷门/兜底工种拆解</div>
        <h3 style="margin:0 0 8px;font-size:16px;color:#0f172a;">${escapeHtml(dive.titleZh)}</h3>
        <div style="font-size:13.5px;color:#1e293b;line-height:1.65;">${escapeHtml(dive.ecosystemZh)}</div>
        ${(dive.employersEn || []).length > 0 ? `<div style="margin-top:10px;font-size:12.5px;color:#334155;"><strong>代表机构/企业：</strong>${dive.employersEn.map((e) => `<span style="display:inline-block;padding:2px 7px;margin:2px 4px 2px 0;background:#f1f5f9;border-radius:5px;color:#0f172a;">${escapeHtml(e)}</span>`).join('')}</div>` : ''}
        ${(dive.entryRolesEn || []).length > 0 ? `<div style="margin-top:6px;font-size:12.5px;color:#334155;"><strong>切入/兜底岗位：</strong>${dive.entryRolesEn.map((r) => `<span style="display:inline-block;padding:2px 7px;margin:2px 4px 2px 0;background:#f0fdfa;border:1px solid #99f6e4;border-radius:5px;color:#115e59;">${escapeHtml(r)}</span>`).join('')}</div>` : ''}
        ${dive.ticketsPathZh ? `<div style="margin-top:10px;padding:8px 10px;background:#f0fdfa;border-radius:7px;font-size:13px;color:#134e4a;line-height:1.55;"><strong>入职路径与证书：</strong>${escapeHtml(dive.ticketsPathZh)}</div>` : ''}
      </div>`
    : '';

  const actionsHtml = (parsed?.nextWeekActionsZh || [])
    .map(
      (a) => `<li style="margin:0 0 8px 0;font-size:13.5px;line-height:1.58;color:#1e293b;">
        <strong>${escapeHtml(a.titleZh)}：</strong>${escapeHtml(a.detailZh)}
      </li>`
    )
    .join('');

  const footerBits = [];
  if (meta.model) footerBits.push(`Model: ${meta.model}`);
  if (typeof meta.searchQueries === 'number') footerBits.push(`Google Searches: ${meta.searchQueries}`);
  if (meta.estTokenUsd !== undefined) footerBits.push(`Est. cost: $${Number(meta.estTokenUsd).toFixed(4)} USD`);

  const html = `<!doctype html>
<html lang="zh-CN">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'PingFang SC','Microsoft YaHei',sans-serif;color:#0f172a;">
  <div style="max-width:640px;margin:0 auto;padding:12px 10px 28px;">
    <div style="background:#0f172a;border-top:4px solid #0f766e;border-radius:12px;padding:18px 16px;color:#f8fafc;">
      <div style="margin-bottom:8px;">
        <span style="display:inline-block;padding:2px 8px;border-radius:999px;background:#1e293b;color:#5eead4;font-size:11px;font-weight:700;">周日复盘周报 · AWST · API EDITION</span>
      </div>
      <h1 style="margin:0;font-size:19px;line-height:1.38;font-weight:700;color:#ffffff;">${escapeHtml(masthead)}</h1>
    </div>

    <div style="margin:12px 0 0;background:#ffffff;border:1px solid #e2e8f0;border-radius:10px;padding:14px;">
      <div style="font-size:13px;font-weight:700;color:#0f172a;margin-bottom:6px;">📊 本周推送分布（共 ${stats.total} 岗 · 南区 ${stats.southPerth} · 偏远 ${stats.regional} · 远程 ${stats.wfh}）</div>
      ${renderProgressBar('P1 · IT / 系统 / 数据', stats.priorityCounts[1], stats.total, '#2563eb')}
      ${renderProgressBar('P2 · 后台 / 偏远包住 / 巡检', stats.priorityCounts[2], stats.total, '#0f766e')}
      ${renderProgressBar('P3 · FIFO / 工业 / 实验室', stats.priorityCounts[3], stats.total, '#d97706')}
      ${renderProgressBar('P4 · WFH / 远程支持', stats.priorityCounts[4], stats.total, '#7c3aed')}
    </div>

    <div style="margin:16px 0 0;background:#ffffff;border:1px solid #e2e8f0;border-radius:10px;padding:14px 14px 8px;">
      <h2 style="margin:0 0 10px;font-size:15px;color:#0f172a;">💡 本周西澳市场风向与观察</h2>
      <ul style="margin:0;padding:0 0 0 18px;">${trendsHtml}</ul>
    </div>

    <div style="margin:18px 0 0;">
      <h2 style="margin:0 0 10px;font-size:15px;color:#0f172a;">🏆 本周最值得优先投递的 Top 5 岗位精选榜</h2>
      ${top5Html}
    </div>

    ${bonusHtml}
    ${diveHtml}

    <div style="margin:20px 0 0;background:#fffbeb;border:1px solid #fde68a;border-left:4px solid #f59e0b;border-radius:10px;padding:14px 14px 8px;">
      <h2 style="margin:0 0 8px;font-size:15px;color:#92400e;">🎯 下周轻量行动建议</h2>
      <ul style="margin:0;padding:0 0 0 18px;">${actionsHtml}</ul>
      <div style="font-size:12.5px;color:#78350f;margin:8px 0 4px;line-height:1.5;">对任何岗位、雇主或行业话题感兴趣，随时可以在对话中追问展开（深挖 JD、改写简历关键词或准备面试问答）。</div>
    </div>

    <div style="margin:16px 0 0;font-size:11.5px;color:#64748b;text-align:center;line-height:1.55;">
      ${escapeHtml(footerBits.join(' · ') || 'Automated WA Weekly Job Review')}
    </div>
  </div>
</body>
</html>`;

  const textLines = [
    masthead,
    `本周共记录 ${stats.total} 岗（P1:${stats.priorityCounts[1]} P2:${stats.priorityCounts[2]} P3:${stats.priorityCounts[3]} P4:${stats.priorityCounts[4]}）`,
    '',
    '💡 本周西澳市场风向与观察：',
    ...(parsed?.marketTrendsZh || []).map((t) => `- [${t.tagZh}] ${t.textZh}`),
    '',
    '🏆 本周 Top 5 必投岗位：',
    ...(parsed?.top5 || []).map((j, i) => `${i + 1}. [${j.matchScore}/100] ${j.titleEn} @ ${j.companyEn} (${j.locationEn} · ${j.salaryEn})\n   ${j.whyApplyZh}\n   ${j.url}`),
    '',
    dive ? `🧭 ${dive.titleZh}\n${dive.ecosystemZh}\n代表机构: ${dive.employersEn.join(', ')}\n切入岗位: ${dive.entryRolesEn.join(', ')}\n路径: ${dive.ticketsPathZh}` : '',
    '',
    '🎯 下周轻量行动建议：',
    ...(parsed?.nextWeekActionsZh || []).map((a) => `- ${a.titleZh}: ${a.detailZh}`),
    '',
    footerBits.join(' · ')
  ];

  return { subject, html, text: textLines.join('\n') };
}

export function renderStepSummary({ dateInfo, mode, parsed, stats = {}, emailStatus }) {
  const lines = [
    `### WA Job Digest (${dateInfo.dateIso} ${dateInfo.weekdayZh} · mode=\`${mode}\`)`,
    '',
    `- Model: \`${stats.model || 'unknown'}\` | Search queries: **${stats.searchQueries ?? 0}** | Citations: **${stats.citationsCount ?? 0}**`,
    `- Email status: \`${emailStatus}\``
  ];

  if (stats.usage) {
    const u = stats.usage;
    lines.push(
      `- Token usage: **in=${u.inputTokens}, out=${u.outputTokens}, thoughts=${u.thoughtTokens}** | Est. token cost: **~\$${u.estTokenUsd.toFixed(6)} USD**`
    );
  }

  if (mode === 'daily') {
    const jobs = parsed?.jobs || [];
    lines.push(`- Jobs selected: **${jobs.length}** (deduped out: **${stats.droppedDupes ?? 0}**)`);
    lines.push(`- Career micro-tip: ${parsed?.waCareerTip?.topicKey || 'none'} | Vocab terms: **${(parsed?.vocab || []).length}**`);
    if (jobs.length > 0) {
      lines.push('', '#### Selected Roles', '');
      for (const j of jobs) {
        lines.push(`- [P${j.priority} · ${j.matchScore}/100] **${j.titleEn}** @ ${j.companyEn} (${j.locationEn}) — ${j.url}`);
      }
    }
  } else {
    lines.push(`- Weekly ledger size: **${stats.weeklyLedgerSize ?? 0}** | Top 5 count: **${(parsed?.top5 || []).length}** | Sunday bonus: **${(parsed?.sundayBonus || []).length}**`);
    if (parsed?.industryDeepDive?.titleZh) {
      lines.push(`- Industry deep-dive: **${parsed.industryDeepDive.titleZh}** (\`${parsed.industryDeepDive.topicKey}\`)`);
    }
  }

  return lines.join('\n');
}
