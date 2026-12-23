// Pure helper functions for the WA Weekly Niche / Low-Competition Job Deep Scan.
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

export const NICHE_GROUPS = [
  {
    key: 'it_systems',
    label: '💻 IT / 系统切入',
    short: 'IT/系统',
    color: '#2563eb',
    soft: '#eff6ff',
    border: '#bfdbfe'
  },
  {
    key: 'south_backoffice',
    label: '🏢 南区后台坐班',
    short: '南区后台',
    color: '#0f766e',
    soft: '#f0fdfa',
    border: '#99f6e4'
  },
  {
    key: 'public_utility',
    label: '🏛️ 公职 / 州企 / 议会',
    short: '公职/州企',
    color: '#b45309',
    soft: '#fffbeb',
    border: '#fde68a'
  },
  {
    key: 'regional_remote',
    label: '🌏 偏远包住 / 远程',
    short: '偏远/远程',
    color: '#6d28d9',
    soft: '#f5f3ff',
    border: '#ddd6fe'
  }
];

const GROUP_META = Object.fromEntries(NICHE_GROUPS.map((g) => [g.key, g]));
const VALID_GROUP_KEYS = new Set(NICHE_GROUPS.map((g) => g.key));

/**
 * @param {Date} [date]
 */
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
  const wd = WEEKDAY_MAP[byType.weekday] || WEEKDAY_MAP.Sat;

  return {
    dateIso: `${year}-${month}-${day}`,
    dateZh: `${year}年${month}月${day}日`,
    weekdayIndex: wd.index,
    weekdayZh: wd.zh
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
      'gclid',
      'source',
      'src'
    ]) {
      u.searchParams.delete(param);
    }
    return u.toString().replace(/\/+$/, '');
  } catch {
    return '';
  }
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

/**
 * Strict detail-page URL validator. Rejects search pages, keyword-query lists,
 * category pages, and bare homepages. Returns true ONLY for individual job detail URLs.
 * @param {string} rawUrl
 * @returns {boolean}
 */
export function isValidDetailJobUrl(rawUrl) {
  const clean = normalizeUrl(rawUrl);
  if (!clean || isBareHomepageUrl(clean)) return false;
  let u;
  try {
    u = new URL(clean);
  } catch {
    return false;
  }

  const host = u.hostname.toLowerCase();
  const path = u.pathname.toLowerCase();
  const search = u.search.toLowerCase();

  // Hard rejections: search engines, keyword query lists, redirect stubs, category listing pages
  if (host.includes('google.') && path.startsWith('/search')) return false;
  if (host.includes('vertexaisearch.cloud.google.com')) return false;
  if (path === '' || path === '/') return false;
  if (/\/(?:search|all-jobs|view-all-jobs|job-search|current-vacancies|current-opportunities)\/?$/.test(path)) return false;
  if (/\/go\//.test(path)) return false;
  if (/[?&](?:keywords|keyword|q)=/i.test(search) && !host.includes('indeed.com')) return false;
  if (/\/jobs-in-/i.test(path)) return false;

  // Known job boards & ATS platforms (strict per-host regexes)
  if (host === 'search.jobs.wa.gov.au') {
    if (/^\/jobs\/search(?:\/|$)/.test(path)) return false;
    if (/^\/jobs\/[a-z0-9][a-z0-9-]{4,}\/?$/.test(path)) return true;
    if (/^\/page\.php$/.test(path)) {
      const advertId = u.searchParams.get('AdvertID') || u.searchParams.get('advertid') || u.searchParams.get('ID') || u.searchParams.get('id');
      return Boolean(advertId && /^\d{4,}$/.test(advertId));
    }
    return false;
  }
  if (host.endsWith('.myworkdayjobs.com')) {
    return /\/job\/[^/]+/i.test(path);
  }
  if (host === 'jobs.smartrecruiters.com') {
    return /^\/[^/]+\/\d{6,}(?:-[a-z0-9-]+)?\/?$/i.test(path);
  }
  if (host === 'careeropportunities.asc.com.au') {
    if (/\/jobs\/search(?:\/|$)/.test(path)) return false;
    return /\/jobs\/[a-z0-9][a-z0-9-]{4,}\/?$/.test(path);
  }
  if (
    host === 'careers.westernpower.com.au' ||
    host === 'careers.civmec.com.au' ||
    host.includes('successfactors')
  ) {
    return /\/job\/[^/]+\/\d{5,}\/?$/.test(path);
  }
  if (host === 'www.lgassist.com.au' || host === 'lgassist.com.au') {
    return /^\/career\/\d+\/[^/]+/.test(path);
  }
  if (host === 'www.councildirect.com.au' || host === 'councildirect.com.au') {
    return /^\/job\/[a-z0-9][a-z0-9-]{3,}\/?$/.test(path);
  }
  if (host === 'www.livehire.com' || host === 'livehire.com') {
    return /^\/careers\/[^/]+\/job\/[a-z0-9]{4,}\//i.test(u.pathname + '/');
  }
  if (host === 'careers.pageuppeople.com') {
    return /\/job\/\d{4,}\//i.test(u.pathname + '/');
  }
  if (host.endsWith('applynow.net.au')) {
    return /^\/jobs\/[a-z0-9][a-z0-9-]{3,}\/?$/i.test(path);
  }
  if (host.includes('seek.com')) {
    return /^\/job\/\d{6,}\/?$/.test(path);
  }
  if (host.includes('indeed.com')) {
    if (!/^\/viewjob\/?$/.test(path)) return false;
    const jk = u.searchParams.get('jk') || u.searchParams.get('vjk') || '';
    return /^[a-z0-9]{8,}$/i.test(jk);
  }
  if (host.includes('linkedin.com')) {
    return /^\/jobs\/view\/(?:[^/]+-)?\d{6,}\/?$/.test(path);
  }
  if (host.includes('jora.com')) {
    return /^\/job\/[a-z0-9][a-z0-9-]{3,}/i.test(path);
  }

  // Other official Australian employer / gov / edu portals
  if (/\.(?:gov\.au|edu\.au|com\.au|org\.au|net\.au)$/.test(host)) {
    if (/(?:^|\/)(?:jobs|job|vacancies|vacancy|careers|career|positions|position|opportunities|opportunity)\/$/i.test(path)) return false;
    if (/\/(?:search|all|list|index|filter|category|department|location|western-australia|perth)\/?$/i.test(path)) return false;
    if (/^\/(?:en(?:-[a-z]{2})?\/)?(?:job|jobs|vacancy|vacancies|career|careers|position|positions|opportunity|opportunities)\/[a-z0-9][a-z0-9_-]{3,}(?:\/[a-z0-9_-]+)*\/?$/i.test(path)) {
      return true;
    }
  }

  return false;
}

/**
 * Extracts a stable canonical job ID across supported AU job boards & ATS platforms.
 * @param {string} url
 * @returns {string}
 */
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

  if (host === 'search.jobs.wa.gov.au') {
    const advertId = u.searchParams.get('AdvertID') || u.searchParams.get('advertid') || u.searchParams.get('ID') || u.searchParams.get('id');
    if (advertId && /^\d+$/.test(advertId)) return `wajobs:${advertId}`;
    const m = path.match(/\/jobs\/([^/?#]+)/i);
    if (m && m[1].toLowerCase() !== 'search') return `wajobs:${m[1].toLowerCase()}`;
  }
  if (host.endsWith('.myworkdayjobs.com')) {
    const tenant = host.split('.')[0];
    const reqMatch = path.match(/_([a-z0-9-]+)(?:\/|$)/i) || path.match(/\/job\/([^/?#]+)/i);
    if (reqMatch) return `workday:${tenant}:${reqMatch[1].toLowerCase()}`;
  }
  if (host === 'jobs.smartrecruiters.com') {
    const m = path.match(/^\/([^/]+)\/(\d+)/i);
    if (m) return `smartrecruiters:${m[1].toLowerCase()}:${m[2]}`;
  }
  if (host === 'careeropportunities.asc.com.au') {
    const m = path.match(/\/jobs\/([^/?#]+)/i);
    if (m && m[1].toLowerCase() !== 'search') return `asc:${m[1].toLowerCase()}`;
  }
  if (host === 'careers.westernpower.com.au' || host === 'careers.civmec.com.au' || host.includes('successfactors')) {
    const m = path.match(/\/job\/[^/]+\/(\d+)/i);
    if (m) return `rmk:${host}:${m[1]}`;
  }
  if (host.includes('lgassist.com.au')) {
    const m = path.match(/\/career\/(\d+)\//i);
    if (m) return `lgassist:${m[1]}`;
  }
  if (host.includes('councildirect.com.au')) {
    const m = path.match(/\/job\/([^/?#]+)/i);
    if (m) return `councildirect:${m[1].toLowerCase()}`;
  }
  if (host.includes('livehire.com')) {
    const m = path.match(/\/careers\/([^/]+)\/job\/([^/]+)/i);
    if (m) return `livehire:${m[1].toLowerCase()}:${m[2].toLowerCase()}`;
  }
  if (host === 'careers.pageuppeople.com') {
    const m = path.match(/\/job\/(\d+)/i);
    if (m) return `pageup:${m[1]}`;
  }
  if (host.endsWith('applynow.net.au')) {
    const m = path.match(/\/jobs\/([^/?#]+)/i);
    if (m) return `applynow:${m[1].toLowerCase()}`;
  }
  if (host.includes('seek.com')) {
    const m = path.match(/\/job\/(\d+)/i);
    if (m) return `seek:${m[1]}`;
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

export function companyTitleKey(company, title) {
  const norm = (v) =>
    String(v || '')
      .toLowerCase()
      .replace(/\b(?:pty|ltd|limited|australia|wa|inc|group|corporation|authority|department|city|shire|of|the)\b/g, ' ')
      .replace(/[^a-z0-9]+/g, '')
      .trim();
  const c = norm(company);
  const t = norm(title);
  if (!c && !t) return '';
  return `${c}::${t}`;
}

/**
 * @returns {{ version: number, updatedAt: string | null, seenJobs: Record<string, any>, usedVocabTerms: string[] }}
 */
function emptyState() {
  return {
    version: 2,
    updatedAt: null,
    seenJobs: {},
    usedVocabTerms: []
  };
}

/**
 * @param {any} raw
 * @returns {{ version: number, updatedAt: string | null, seenJobs: Record<string, any>, usedVocabTerms: string[] }}
 */
export function normalizeState(raw) {
  if (!raw || typeof raw !== 'object') return emptyState();
  return {
    version: 2,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : null,
    seenJobs: raw.seenJobs && typeof raw.seenJobs === 'object' ? raw.seenJobs : {},
    usedVocabTerms: Array.isArray(raw.usedVocabTerms) ? raw.usedVocabTerms.map(String) : []
  };
}

export function jobSeenKeys(job) {
  const keys = [];
  const normUrl = normalizeUrl(job?.url || '');
  if (normUrl && isValidDetailJobUrl(normUrl)) {
    keys.push(`url:${normUrl}`);
  }
  const jobId = String(job?.jobId || extractJobId(normUrl) || '').trim();
  if (jobId) {
    keys.push(`id:${jobId}`);
  }
  const ct = companyTitleKey(job?.companyEn || job?.company, job?.titleEn || job?.title);
  if (ct && ct !== '::') {
    keys.push(`ct:${ct}`);
  }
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

/**
 * Hard-dedupes candidate or selected jobs against persistent seenJobs AND within batch.
 * @param {Array<Record<string, any>>} jobs
 * @param {Record<string, any>} [seenState]
 * @param {number} [maxAgeDays]
 * @param {number} [nowMs]
 */
export function dedupeJobs(jobs, seenState = {}, maxAgeDays = 60, nowMs = Date.now()) {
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
 * @returns {{ version: number, updatedAt: string | null, seenJobs: Record<string, any>, usedVocabTerms: string[] }}
 */
export function pruneSeenState(rawState, maxAgeDays = 60, nowMs = Date.now()) {
  const state = normalizeState(rawState);
  const seenCutoff = nowMs - maxAgeDays * 86_400_000;

  /** @type {Record<string, any>} */
  const seenJobs = {};
  for (const [k, entry] of Object.entries(state.seenJobs)) {
    const seenAt = typeof entry === 'string' ? entry : entry?.seenAt || '';
    const ts = Date.parse(seenAt);
    if (Number.isFinite(ts) && ts < seenCutoff) continue;
    seenJobs[k] = entry;
  }

  return {
    version: 2,
    updatedAt: state.updatedAt,
    seenJobs,
    usedVocabTerms: [...new Set(state.usedVocabTerms)].slice(-60)
  };
}

/**
 * @param {any} rawState
 * @param {Array<Record<string, any>>} jobs
 * @param {Array<Record<string, any>>} vocab
 * @param {string} dateIso
 * @param {string} [nowIso]
 */
export function recordNichePush(rawState, jobs, vocab = [], dateIso = '', nowIso = new Date().toISOString()) {
  const state = normalizeState(rawState);
  const nextSeen = { ...state.seenJobs };

  for (const job of jobs || []) {
    const label = `${job.titleEn || ''} @ ${job.companyEn || ''}`.trim();
    const normUrl = normalizeUrl(job.url || '');
    const jobId = String(job.jobId || extractJobId(normUrl) || '').trim();
    for (const k of jobSeenKeys({ ...job, url: normUrl, jobId })) {
      nextSeen[k] = {
        seenAt: nowIso,
        dateIso,
        label,
        jobId,
        url: normUrl
      };
    }
  }

  const nextVocab = [...state.usedVocabTerms];
  for (const v of vocab || []) {
    const term = String(v?.termEn || '').trim();
    if (term && !nextVocab.includes(term)) nextVocab.push(term);
  }

  return pruneSeenState(
    {
      version: 2,
      updatedAt: dateIso || state.updatedAt,
      seenJobs: nextSeen,
      usedVocabTerms: nextVocab
    },
    60,
    Date.parse(nowIso) || Date.now()
  );
}

/**
 * @param {any} rawState
 * @param {number} [limit]
 * @returns {string[]}
 */
export function buildRecentSeenList(rawState, limit = 60) {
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

/**
 * @param {{ dateInfo: Record<string, any>, candidatePool?: Array<Record<string, any>>, recentSeen?: string[], usedVocabTerms?: string[], profilePrompt?: string }} params
 */
export function buildNicheWeeklyPrompt({
  dateInfo,
  candidatePool = [],
  recentSeen = [],
  usedVocabTerms = [],
  profilePrompt = ''
}) {
  const cleanProfile = String(profilePrompt || '').trim();
  const profileSection = cleanProfile
    ? `\n<private_candidate_context>\nUse ONLY internally for matchScore (0-100), selection, whyNicheZh, and tailoring applyAngleZh. STRICT PRIVACY RULE: NEVER echo, restate, paraphrase, or hint at any personal details (age, home suburb, graduation year, alma mater, language certificate, years of experience, or personal background) anywhere in the JSON output!\n${cleanProfile}\n</private_candidate_context>\n`
    : '\nScore jobs (0-100) for an entry-level/career-pivot candidate in southern Perth seeking stable, independent, low-customer-facing office/IT/data/records/council/utility/regional-subsidised or remote roles.\n';

  const poolLines = candidatePool.map((c, idx) => {
    const id = `CAND-${String(idx + 1).padStart(2, '0')}`;
    const posted = c.daysOpen !== null && c.daysOpen !== undefined
      ? `${c.postedDate || 'recent'} (${c.daysOpen}d open)`
      : (c.postedDate || 'open');
    const closing = c.closingDate || 'unspecified';
    const excerpt = String(c.excerptEn || '').replace(/\s+/g, ' ').trim().slice(0, 320);
    return `[${id}] ${c.sourceChannel} | ${c.titleEn} @ ${c.companyEn} | ${c.locationEn}${c.salaryEn ? ` | ${c.salaryEn}` : ''}${c.workTypeEn ? ` | ${c.workTypeEn}` : ''} | Posted: ${posted} | Closes: ${closing} | URL: ${c.url}\n  Excerpt: ${excerpt || '(no excerpt fetched)'}`;
  });

  const poolBlock = poolLines.length > 0
    ? poolLines.join('\n')
    : '(Direct portal fetch returned 0 candidates — use Google Search to find verified official detail pages only.)';

  const seenBlock = recentSeen.length > 0
    ? `\nPreviously pushed jobs (DO NOT repeat any of these):\n${recentSeen.slice(0, 60).map((s) => `- ${s}`).join('\n')}\n`
    : '';

  const vocabBlock = usedVocabTerms.length > 0
    ? `\nPrefer fresh vocabulary terms (avoid repeating if possible): ${usedVocabTerms.slice(-30).join(', ')}\n`
    : '';

  return `You are a Western Australia (WA) niche career intelligence analyst preparing the weekly **Low-Competition / Hidden-Gem Job Deep Scan** for ${dateInfo.dateIso} (${dateInfo.dateZh}, ${dateInfo.weekdayZh}, AWST).

Your mission: curate **10 to 12** genuinely high-value, low-competition, still-open WA jobs — especially roles posted **3–14 days ago** or hidden on official employer / council / state-government / utility / ATS portals that mainstream daily SEEK/Indeed feeds routinely miss!

### LIVE-FETCHED VERIFIED CANDIDATE POOL (100% real direct detail URLs)
Prioritize selecting from this verified pool first (copy each URL **character-for-character** without modifying it, and quote real phrases from its Excerpt):
${poolBlock}

### Optional targeted Google Search supplement
You may run **light** Google Search queries (at most 5–8 focused queries) ONLY to fill gaps for channels missing from the pool above, such as:
- WA councils: City of Kwinana, Rockingham, Cockburn, Mandurah, Melville, Swan
- Utilities & ports: Synergy, Fremantle Ports, Pilbara Ports, Water Corporation, PTA
- South-of-River defence/industrial/lab: Intertek, Henderson, Naval Base, Jandakot, Bibra Lake, Canning Vale, Welshpool (back-office ops, WMS/ERP, Document Control, inventory, purchasing admin, LIMS, desktop/field IT)
- Regional WA accommodation/housing-subsidised roles (Shire, regional university campuses, Country Health) & AU-wide remote coordination/data/QA roles

### STRICT URL & QUALITY RULES (VIOLATIONS ARE AUTOMATICALLY DROPPED BY CODE)
1. **NO search-page URLs EVER**: NEVER output \`seek.com.au/jobs?keywords=...\`, \`au.indeed.com/jobs?...\`, \`google.com/search?...\`, \`/jobs/search\`, \`/go/\`, or homepages. Every job MUST have an **exact individual job-detail URL** (copied verbatim from \`[CAND-XX]\` above, OR returned verbatim by Google Search). If a role has no verifiable direct detail URL, **SKIP IT** — never guess or fabricate IDs.
2. **Focus on 4 groups** (aim for balanced coverage across all 4 groups; 10–12 jobs total, no overlapping filler):
   - \`it_systems\`: IT / Service Desk / Desktop Support / Systems / Data / AI / Cyber / GIS / ERP-WMS-LIMS
   - \`south_backoffice\`: South-of-River industrial/defence/lab back-office (Document Controller, Inventory, Procurement/Purchasing, Contracts/Project Admin, Sample Receipt / Lab Admin, Operations Support, Data Entry)
   - \`public_utility\`: WA State Gov / Talent Registers / Local Councils (Shire/City) / Utilities / Ports / PTA
   - \`regional_remote\`: Regional WA (housing/subsidy/regional campus/shire) & AU-wide remote coordination/data/support
3. **Skip** heavy physical trades (Boilermaker, Welder, Mechanic, Electrician, Plumber, Rigger, Crane Operator), clinical medical/nursing/psychology, childcare/aged care, and frontline retail/hospitality.
4. **No employer blacklist / doom warnings** and **no personal profile echoed** anywhere.
${profileSection}${seenBlock}${vocabBlock}
Output ONLY a single valid JSON object (no markdown prose outside JSON):
{
  "headlineKeywordsZh": ["亮点关键词1", "亮点关键词2", "亮点关键词3"],
  "overviewBulletsZh": [
    { "tagZh": "分布|机会|截止|渠道", "textZh": "精炼中文要点，1-2句总结本周冷门渠道分布、亮点岗位与截止提醒" }
  ],
  "closingAlertsZh": [
    { "titleEn": "Role closing soon", "companyEn": "Employer", "closingDate": "YYYY-MM-DD or text", "group": "public_utility" }
  ],
  "jobs": [
    {
      "group": "it_systems|south_backoffice|public_utility|regional_remote",
      "matchScore": 84,
      "titleEn": "Exact original English job title",
      "companyEn": "Employer name",
      "locationEn": "Suburb / Region, WA",
      "salaryEn": "$XXk-$XXk + super or Unlisted (est. ...)",
      "workTypeEn": "Full-time / Part-time / Fixed-term / Casual / Pool",
      "sourceChannel": "e.g. Austal 官网 | WA Gov Jobs | SGS 官网 | LG Assist 地方议会",
      "postedInfoZh": "YYYY-MM-DD · 已挂出 X 天 (or 近期开放 · Talent Register)",
      "closingDate": "YYYY-MM-DD or 长期开放 (Register) or 招满即止",
      "url": "https://exact-verified-detail-url",
      "originalExcerptEn": "Concise 1-3 sentence verbatim English excerpt of core duties or requirements from the listing.",
      "whyNicheZh": "1-2句中文直说为什么它冷门/竞争小/机会更大（如藏在官网ATS、标题不起眼但偏系统/数据后台、南区本地竞争小、滚动池/带培训等）。",
      "analysisEn": "1-2 crisp English sentences on role scope, key requirement, and standout benefit.",
      "analysisZh": "2句精简中文拆解：说明岗位核心工作/门槛、薪资或福利及是否含培训/证书要求。",
      "applyAngleZh": "1句战术级投递切入点，包含2-3个可直接放进简历的英文关键词。"
    }
  ],
  "vocab": [
    {
      "termEn": "English Term",
      "tagZh": "公职/议会/国防/实验室/IT/系统",
      "meaningZh": "中文释义与适用场景",
      "exampleEn": "Short realistic JD or cover letter sentence."
    }
  ]
}
Requirements: overviewBulletsZh has 3-4 items; jobs has 10-12 distinct verified-detail-URL items across all 4 groups; vocab has exactly 6 items. Zero search-page URLs, zero personal bio.`;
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

function normalizeGroup(raw) {
  const g = String(raw || '').trim().toLowerCase();
  if (VALID_GROUP_KEYS.has(g)) return g;
  if (/it|tech|system|data|cyber|gis|software|helpdesk|desktop/.test(g)) return 'it_systems';
  if (/regional|remote|wfh|shire|housing|country/.test(g)) return 'regional_remote';
  if (/gov|public|council|utility|port|water|power|pta/.test(g)) return 'public_utility';
  return 'south_backoffice';
}

/**
 * Parses Gemini's niche weekly curation JSON and enforces a HARD detail-URL regex gate.
 * Any job with a search-page URL, homepage URL, or invalid URL is DROPPED (never replaced with search fallback).
 * @param {string} rawText
 * @param {Array<Record<string, any>>} [candidatePool]
 * @param {Array<{ url: string, title?: string }>} [citations]
 */
export function parseNicheWeeklyResponse(rawText, candidatePool = [], citations = []) {
  const obj = extractJsonObject(rawText);
  if (!obj) {
    throw new Error('Failed to parse valid JSON object from Gemini niche weekly response.');
  }

  const poolByUrl = new Map();
  const poolByCt = new Map();
  for (const c of candidatePool || []) {
    const cleanUrl = normalizeUrl(c?.url || '');
    if (cleanUrl) poolByUrl.set(cleanUrl, c);
    const ct = companyTitleKey(c?.companyEn, c?.titleEn);
    if (ct && ct !== '::') poolByCt.set(ct, c);
  }
  const citationUrls = new Set((citations || []).map((c) => normalizeUrl(c?.url || '')).filter(Boolean));

  const rawJobs = Array.isArray(obj.jobs) ? obj.jobs : [];
  const jobs = [];
  let droppedInvalidUrl = 0;

  for (const item of rawJobs) {
    if (!item || typeof item !== 'object') continue;
    const titleEn = String(item.titleEn || item.title || '').trim();
    const companyEn = String(item.companyEn || item.company || '').trim() || 'Employer';
    if (!titleEn) continue;

    let url = normalizeUrl(item.url || '');
    let poolMatch = poolByUrl.get(url) || poolByCt.get(companyTitleKey(companyEn, titleEn)) || null;
    if (poolMatch && poolMatch.url) {
      url = normalizeUrl(poolMatch.url);
    }

    // HARD GATE: drop any job without a valid individual detail-page URL
    if (!url || !isValidDetailJobUrl(url)) {
      droppedInvalidUrl += 1;
      continue;
    }

    const isPoolVerified = Boolean(poolMatch && normalizeUrl(poolMatch.url) === url);
    const isCitationVerified = citationUrls.has(url);

    jobs.push({
      group: normalizeGroup(item.group),
      matchScore: clampScore(item.matchScore),
      titleEn: titleEn || poolMatch?.titleEn,
      companyEn: companyEn && companyEn !== 'Employer' ? companyEn : (poolMatch?.companyEn || 'Employer'),
      locationEn: String(item.locationEn || poolMatch?.locationEn || 'Perth, WA').trim(),
      salaryEn: String(item.salaryEn || poolMatch?.salaryEn || 'Unlisted').trim(),
      workTypeEn: String(item.workTypeEn || poolMatch?.workTypeEn || '').trim(),
      sourceChannel: String(item.sourceChannel || poolMatch?.sourceChannel || 'Official Site').trim(),
      postedInfoZh: String(item.postedInfoZh || (poolMatch?.daysOpen !== null && poolMatch?.daysOpen !== undefined ? `${poolMatch.postedDate || '近期'} · 已挂出 ${poolMatch.daysOpen} 天` : (poolMatch?.postedDate || '开放申请中'))).trim(),
      closingDate: String(item.closingDate || poolMatch?.closingDate || '招满即止').trim(),
      url,
      jobId: extractJobId(url),
      sourceVerified: isPoolVerified ? 'portal_direct' : (isCitationVerified ? 'citation_direct' : 'needs_http_check'),
      originalExcerptEn: String(item.originalExcerptEn || poolMatch?.excerptEn || '').replace(/\s+/g, ' ').trim(),
      whyNicheZh: String(item.whyNicheZh || '').trim(),
      analysisEn: String(item.analysisEn || '').trim(),
      analysisZh: String(item.analysisZh || '').trim(),
      applyAngleZh: String(item.applyAngleZh || '').trim()
    });
  }

  jobs.sort((a, b) => {
    const ga = NICHE_GROUPS.findIndex((g) => g.key === a.group);
    const gb = NICHE_GROUPS.findIndex((g) => g.key === b.group);
    return ga - gb || b.matchScore - a.matchScore;
  });

  const headlineKeywordsZh = (Array.isArray(obj.headlineKeywordsZh) ? obj.headlineKeywordsZh : [])
    .map((k) => String(k || '').trim())
    .filter(Boolean)
    .slice(0, 3);

  const overviewBulletsZh = (Array.isArray(obj.overviewBulletsZh) ? obj.overviewBulletsZh : [])
    .map((b) => {
      if (typeof b === 'string') return { tagZh: '亮点', textZh: b.trim() };
      return {
        tagZh: String(b?.tagZh || '亮点').trim(),
        textZh: String(b?.textZh || '').trim()
      };
    })
    .filter((b) => b.textZh)
    .slice(0, 5);

  const closingAlertsZh = (Array.isArray(obj.closingAlertsZh) ? obj.closingAlertsZh : [])
    .map((c) => ({
      titleEn: String(c?.titleEn || '').trim(),
      companyEn: String(c?.companyEn || '').trim(),
      closingDate: String(c?.closingDate || '').trim(),
      group: normalizeGroup(c?.group)
    }))
    .filter((c) => c.titleEn && c.closingDate)
    .slice(0, 5);

  const vocab = (Array.isArray(obj.vocab) ? obj.vocab : [])
    .map((v) => ({
      termEn: String(v?.termEn || v?.term || '').trim(),
      tagZh: String(v?.tagZh || '').trim(),
      meaningZh: String(v?.meaningZh || v?.meaning || '').trim(),
      exampleEn: String(v?.exampleEn || v?.example || '').trim()
    }))
    .filter((v) => v.termEn && v.meaningZh)
    .slice(0, 6);

  return {
    headlineKeywordsZh,
    overviewBulletsZh,
    closingAlertsZh,
    jobs,
    vocab,
    droppedInvalidUrl
  };
}

function scoreColor(score) {
  if (score >= 82) return { fg: '#047857', bg: '#ecfdf5', border: '#a7f3d0' };
  if (score >= 70) return { fg: '#1d4ed8', bg: '#eff6ff', border: '#bfdbfe' };
  return { fg: '#475569', bg: '#f1f5f9', border: '#cbd5e1' };
}

function employerBgUrl(companyEn) {
  const query = `"${companyEn}" Perth Western Australia`;
  return `https://www.google.com/search?q=${encodeURIComponent(query)}`;
}

function renderKpiCell(label, value, sub, accent = '#0f172a') {
  return `<td width="50%" style="padding:4px;vertical-align:top;">
    <div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:10px;padding:10px 12px;">
      <div style="font-size:11px;color:#64748b;letter-spacing:0.02em;">${escapeHtml(label)}</div>
      <div style="font-size:19px;font-weight:700;color:${accent};line-height:1.25;margin-top:2px;">${escapeHtml(value)}</div>
      <div style="font-size:11px;color:#64748b;margin-top:1px;">${escapeHtml(sub)}</div>
    </div>
  </td>`;
}

export function renderNicheWeeklyEmail({ dateInfo, parsed, meta = {} }) {
  const jobs = parsed?.jobs || [];
  const keywords = (parsed?.headlineKeywordsZh || []).slice(0, 3).join(' · ') || '官方直链与低竞争岗位深挖';
  const subject = `【西澳冷门岗位每周深挖】${dateInfo.dateIso}：${keywords}`;
  const masthead = `🇦🇺 西澳冷门/低竞争岗位每周深挖 (WA Hidden Gems Weekly) — ${dateInfo.dateZh}`;

  const uniqueChannels = new Set(jobs.map((j) => j.sourceChannel).filter(Boolean)).size;
  const closingSoonCount = (parsed?.closingAlertsZh || []).length || jobs.filter((j) => /^\d{4}-\d{2}-\d{2}/.test(j.closingDate)).length;
  const topScore = jobs.reduce((m, j) => Math.max(m, j.matchScore || 0), 0);

  const overviewHtml = (parsed?.overviewBulletsZh || [])
    .map(
      (b) => `<li style="margin:0 0 8px 0;font-size:14px;line-height:1.58;color:#1e293b;">
        <span style="display:inline-block;padding:1px 6px;border-radius:4px;background:#e0f2fe;color:#0369a1;font-size:11px;font-weight:700;margin-right:6px;vertical-align:1px;">${escapeHtml(b.tagZh)}</span>${escapeHtml(b.textZh)}
      </li>`
    )
    .join('');

  const closingStripHtml = (parsed?.closingAlertsZh || []).length > 0
    ? `<div style="margin:12px 0 0;background:#fffbeb;border:1px solid #fde68a;border-left:4px solid #d97706;border-radius:10px;padding:11px 13px;">
        <div style="font-size:13px;font-weight:700;color:#92400e;margin-bottom:5px;">⏰ 近期截止提醒</div>
        ${parsed.closingAlertsZh.map((c) => `<div style="font-size:12.5px;color:#451a03;line-height:1.55;">• <strong>${escapeHtml(c.titleEn)}</strong> (${escapeHtml(c.companyEn)}) — 截止：<strong>${escapeHtml(c.closingDate)}</strong></div>`).join('')}
      </div>`
    : '';

  const indexCardsHtml = jobs
    .map((j, idx) => {
      const gm = GROUP_META[j.group] || NICHE_GROUPS[1];
      const sc = scoreColor(j.matchScore);
      return `<div style="padding:9px 12px;border-bottom:1px solid #e2e8f0;background:${idx % 2 === 0 ? '#ffffff' : '#f8fafc'};">
        <div style="margin-bottom:3px;line-height:1.6;">
          <span style="display:inline-block;padding:1px 6px;border-radius:999px;background:${gm.soft};color:${gm.color};border:1px solid ${gm.border};font-size:10.5px;font-weight:700;margin-right:4px;">${escapeHtml(gm.short)}</span>
          <span style="display:inline-block;padding:1px 6px;border-radius:999px;background:${sc.bg};color:${sc.fg};border:1px solid ${sc.border};font-size:10.5px;font-weight:700;margin-right:4px;">${j.matchScore}/100</span>
          <span style="font-size:11px;color:#64748b;">${escapeHtml(j.postedInfoZh)}</span>
        </div>
        <div style="font-size:13.5px;font-weight:700;color:#0f172a;line-height:1.35;">${idx + 1}. ${escapeHtml(j.titleEn)}</div>
        <div style="font-size:12px;color:#475569;margin-top:2px;line-height:1.45;">
          ${escapeHtml(j.companyEn)} · ${escapeHtml(j.sourceChannel)} · 截止 ${escapeHtml(j.closingDate)}
          &nbsp;<a href="${escapeHtml(j.url)}" style="color:#2563eb;font-weight:600;text-decoration:none;white-space:nowrap;">直达详情 →</a>
        </div>
      </div>`;
    })
    .join('');

  const groupedSectionsHtml = NICHE_GROUPS.map((gm) => {
    const groupJobs = jobs.filter((j) => j.group === gm.key);
    if (groupJobs.length === 0) return '';

    const cardsHtml = groupJobs
      .map((j) => {
        const sc = scoreColor(j.matchScore);
        const verifyTag = j.sourceVerified === 'portal_direct' ? '✓ 官网直采' : '✓ 实链已验';
        return `<div style="margin:0 0 15px 0;background:#ffffff;border:1px solid #e2e8f0;border-left:4px solid ${gm.color};border-radius:10px;padding:14px 14px 12px;">
          <div style="margin-bottom:6px;line-height:1.9;">
            <span style="display:inline-block;padding:2px 8px;border-radius:999px;background:${sc.bg};color:${sc.fg};border:1px solid ${sc.border};font-size:11px;font-weight:700;margin-right:4px;">匹配 ${j.matchScore}/100</span>
            <span style="display:inline-block;padding:2px 8px;border-radius:999px;background:${gm.soft};color:${gm.color};border:1px solid ${gm.border};font-size:11px;font-weight:700;margin-right:4px;">${escapeHtml(j.sourceChannel)}</span>
            <span style="display:inline-block;padding:2px 7px;border-radius:999px;background:#ecfdf5;color:#047857;border:1px solid #a7f3d0;font-size:10.5px;font-weight:700;">${verifyTag}</span>
          </div>
          <div style="font-size:16px;font-weight:700;color:#0f172a;line-height:1.35;">${escapeHtml(j.titleEn)}</div>
          <div style="font-size:13px;color:#334155;margin-top:3px;line-height:1.5;">
            <strong>${escapeHtml(j.companyEn)}</strong> · ${escapeHtml(j.locationEn)}
          </div>
          <div style="font-size:12px;color:#475569;margin-top:2px;">
            <strong style="color:#0f172a;">${escapeHtml(j.salaryEn)}</strong>${j.workTypeEn ? ` · ${escapeHtml(j.workTypeEn)}` : ''}
          </div>
          <div style="margin-top:8px;padding:6px 10px;background:#f8fafc;border-radius:6px;font-size:12px;color:#334155;line-height:1.5;">
            <strong>发布：</strong>${escapeHtml(j.postedInfoZh)} &nbsp;|&nbsp; <strong>截止：</strong>${escapeHtml(j.closingDate)}
          </div>
          ${j.originalExcerptEn ? `<div style="margin-top:9px;padding:8px 10px;border-left:3px solid #cbd5e1;background:#fafafa;font-size:12.5px;color:#334155;line-height:1.5;">
            <div style="font-size:10.5px;font-weight:700;color:#64748b;letter-spacing:0.03em;margin-bottom:2px;">ORIGINAL EXCERPT</div>
            “${escapeHtml(j.originalExcerptEn)}”
          </div>` : ''}
          ${j.whyNicheZh ? `<div style="margin-top:9px;padding:8px 10px;background:#f0fdfa;border:1px solid #99f6e4;border-radius:7px;font-size:13px;color:#115e59;line-height:1.55;">
            <strong>🔍 为什么冷门 / 机会更大：</strong>${escapeHtml(j.whyNicheZh)}
          </div>` : ''}
          <div style="margin-top:9px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:9px 11px;">
            ${j.analysisEn ? `<div style="font-size:12.5px;color:#1e293b;line-height:1.5;margin-bottom:5px;"><strong>EN:</strong> ${escapeHtml(j.analysisEn)}</div>` : ''}
            ${j.analysisZh ? `<div style="font-size:13px;color:#0f172a;line-height:1.58;"><strong style="color:${gm.color};">中文拆解：</strong>${escapeHtml(j.analysisZh)}</div>` : ''}
            ${j.applyAngleZh ? `<div style="font-size:12.5px;color:#78350f;background:#fffbeb;border-radius:6px;padding:6px 8px;margin-top:6px;line-height:1.5;"><strong>🎯 投递切入点：</strong>${escapeHtml(j.applyAngleZh)}</div>` : ''}
          </div>
          <div style="margin-top:11px;line-height:2.4;">
            <a href="${escapeHtml(j.url)}" style="display:inline-block;padding:8px 14px;background:#0f172a;color:#ffffff;font-size:13px;font-weight:600;border-radius:7px;text-decoration:none;margin-right:8px;">直达岗位详情页 · Apply →</a>
            <a href="${escapeHtml(employerBgUrl(j.companyEn))}" style="display:inline-block;padding:7px 10px;background:#f1f5f9;color:#334155;font-size:12px;font-weight:600;border-radius:7px;border:1px solid #cbd5e1;text-decoration:none;">了解雇主 ↗</a>
          </div>
        </div>`;
      })
      .join('');

    return `<div style="margin:22px 0 0;">
      <div style="display:inline-block;padding:4px 10px;border-radius:8px;background:${gm.soft};border:1px solid ${gm.border};color:${gm.color};font-size:14.5px;font-weight:700;margin-bottom:10px;">
        ${escapeHtml(gm.label)}（${groupJobs.length} 岗）
      </div>
      ${cardsHtml}
    </div>`;
  }).join('');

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
  if (typeof meta.portalsScanned === 'number') footerBits.push(`Portals: ${meta.portalsScanned}`);
  if (typeof meta.rawFetched === 'number') footerBits.push(`Fetched: ${meta.rawFetched}`);
  if (typeof meta.droppedDupes === 'number') footerBits.push(`Deduped: ${meta.droppedDupes}`);
  if (typeof meta.droppedInvalidUrl === 'number') footerBits.push(`URL-dropped: ${meta.droppedInvalidUrl}`);
  if (meta.model) footerBits.push(`Model: ${meta.model}`);
  if (meta.estTokenUsd !== undefined) footerBits.push(`Est. cost: $${Number(meta.estTokenUsd).toFixed(4)} USD`);

  const html = `<!doctype html>
<html lang="zh-CN">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'PingFang SC','Microsoft YaHei',sans-serif;color:#0f172a;">
  <div style="max-width:640px;margin:0 auto;padding:12px 10px 28px;">
    <div style="background:#0f172a;border-top:4px solid #0d9488;border-radius:12px;padding:18px 16px;color:#f8fafc;">
      <div style="margin-bottom:8px;">
        <span style="display:inline-block;padding:2px 8px;border-radius:999px;background:#1e293b;color:#5eead4;font-size:11px;font-weight:700;letter-spacing:0.04em;">${escapeHtml(dateInfo.weekdayZh)} · AWST · 每周冷门深挖</span>
      </div>
      <h1 style="margin:0;font-size:19px;line-height:1.38;font-weight:700;color:#ffffff;">${escapeHtml(masthead)}</h1>
    </div>

    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:10px 0 6px;border-collapse:collapse;">
      <tr>
        ${renderKpiCell('本周冷门精选', `${jobs.length} 岗`, `最高匹配 ${topScore}/100`, '#0f172a')}
        ${renderKpiCell('实链直达率', '100%', '0 搜索页 · 0 拼接链接', '#047857')}
      </tr>
      <tr>
        ${renderKpiCell('覆盖渠道数', `${uniqueChannels} 个`, '官网 / ATS / 政府 / 议会', '#2563eb')}
        ${renderKpiCell('含明确截止日期', `${closingSoonCount} 岗`, '建议优先排期投递', '#b45309')}
      </tr>
    </table>

    <div style="margin:12px 0 0;background:#ffffff;border:1px solid #e2e8f0;border-radius:10px;padding:14px 14px 8px;">
      <h2 style="margin:0 0 10px;font-size:15px;color:#0f172a;line-height:1.4;">💡 本周冷门机会分布与截止提醒</h2>
      <ul style="margin:0;padding:0 0 0 18px;">${overviewHtml}</ul>
    </div>

    ${closingStripHtml}

    <div style="margin:18px 0 0;">
      <h2 style="margin:0 0 8px;font-size:15px;color:#0f172a;">🗂️ 快速定位目录</h2>
      <div style="border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;background:#ffffff;">${indexCardsHtml}</div>
    </div>

    ${groupedSectionsHtml}

    ${vocabHtml ? `<div style="margin:24px 0 0;">
      <h2 style="margin:0 0 8px;font-size:15px;color:#0f172a;">📘 本期行业高频求职英语（${(parsed?.vocab || []).length} 词）</h2>
      <div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;">${vocabHtml}</div>
    </div>` : ''}

    <div style="margin:18px 0 0;padding:10px 12px;font-size:11.5px;color:#64748b;line-height:1.55;text-align:center;">
      ${escapeHtml(footerBits.join(' · ') || 'WA Weekly Niche Job Deep Scan')}
      <br>本邮件所有岗位按钮均经正则与来源/在线存活校验，直达官方详情页（无搜索列表页链接）。
    </div>
  </div>
</body>
</html>`;

  const textLines = [
    masthead,
    `本周精选: ${jobs.length} 岗 | 覆盖渠道: ${uniqueChannels} | 实链直达: 100%`,
    '',
    '💡 本周冷门机会分布与截止提醒：',
    ...(parsed?.overviewBulletsZh || []).map((b) => `- [${b.tagZh}] ${b.textZh}`),
    '',
    ...(parsed?.closingAlertsZh?.length
      ? ['⏰ 近期截止提醒：', ...parsed.closingAlertsZh.map((c) => `- ${c.titleEn} (${c.companyEn}) — ${c.closingDate}`), '']
      : []),
    ...NICHE_GROUPS.flatMap((gm) => {
      const list = jobs.filter((j) => j.group === gm.key);
      if (!list.length) return [];
      return [
        `=== ${gm.label} (${list.length}) ===`,
        ...list.flatMap((j) => [
          `[${j.matchScore}/100] ${j.titleEn} @ ${j.companyEn} (${j.locationEn}) | ${j.salaryEn}`,
          `  渠道: ${j.sourceChannel} | 发布: ${j.postedInfoZh} | 截止: ${j.closingDate}`,
          j.originalExcerptEn ? `  Excerpt: "${j.originalExcerptEn}"` : '',
          j.whyNicheZh ? `  冷门原因: ${j.whyNicheZh}` : '',
          j.analysisEn ? `  EN: ${j.analysisEn}` : '',
          j.analysisZh ? `  中文拆解: ${j.analysisZh}` : '',
          j.applyAngleZh ? `  切入点: ${j.applyAngleZh}` : '',
          `  URL: ${j.url}`,
          ''
        ])
      ];
    }),
    '📘 本期行业高频求职英语（6 词）：',
    ...(parsed?.vocab || []).map((v) => `- ${v.termEn}: ${v.meaningZh}${v.exampleEn ? ` ("${v.exampleEn}")` : ''}`),
    '',
    footerBits.join(' · ')
  ];

  return { subject, html, text: textLines.join('\n') };
}

export function renderStepSummary({ dateInfo, parsed, stats = {}, emailStatus }) {
  const jobs = parsed?.jobs || [];
  const lines = [
    `### WA Weekly Niche Job Deep Scan (${dateInfo.dateIso} ${dateInfo.weekdayZh})`,
    '',
    `- Portals scanned: **${stats.portalsScanned ?? 0}** | Raw fetched: **${stats.rawFetched ?? 0}** | Candidate pool: **${stats.candidatePoolSize ?? 0}**`,
    `- Selected: **${jobs.length}** | Dropped (invalid/search URL): **${stats.droppedInvalidUrl ?? 0}** | Dropped (dead HTTP): **${stats.droppedDeadUrl ?? 0}** | Deduped out: **${stats.droppedDupes ?? 0}**`,
    `- Model: \`${stats.model || 'unknown'}\` | Search queries: **${stats.searchQueries ?? 0}** | Email: \`${emailStatus}\``
  ];

  if (stats.usage) {
    const u = stats.usage;
    lines.push(
      `- Token usage: **in=${u.inputTokens}, out=${u.outputTokens}, thoughts=${u.thoughtTokens}** | Est. token cost: **~\$${u.estTokenUsd.toFixed(6)} USD**`
    );
  }

  if (Array.isArray(stats.portalCounts) && stats.portalCounts.length > 0) {
    lines.push('', '#### Direct Portal Ingestion', '');
    for (const pc of stats.portalCounts) {
      lines.push(`- ${pc.channel}: **${pc.count}**${pc.note ? ` (${pc.note})` : ''}`);
    }
  }

  if (jobs.length > 0) {
    lines.push('', '#### Selected Niche Roles (100% Detail URLs)', '');
    for (const j of jobs) {
      const gm = GROUP_META[j.group];
      lines.push(`- [${gm?.short || j.group} · ${j.matchScore}/100] **${j.titleEn}** @ ${j.companyEn} (${j.sourceChannel}) — ${j.url}`);
    }
  }

  return lines.join('\n');
}
