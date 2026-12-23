// Fault-isolated direct ATS & official WA career-portal harvester.
// Pure Node 22 ESM (zero npm dependencies). Safe for GitHub Actions and Vitest.

import {
  companyTitleKey,
  dedupeJobs,
  extractJobId,
  isValidDetailJobUrl,
  normalizeUrl
} from './digestCore.mjs';

const DEFAULT_TIMEOUT_MS = 10_000;
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const HTML_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  rsquo: "'",
  lsquo: "'",
  rdquo: '"',
  ldquo: '"'
};

const EXCLUDED_TITLE_RE =
  /\b(?:registered\s*nurse|enrolled\s*nurse|clinical\s*nurse|midwife|medical\s*(?:officer|scientist|practitioner)|doctor|gp\b|dentist|psychologist|psychiatrist|pharmacist|physiotherapist|speech\s*pathologist|occupational\s*therapist|radiographer|sonographer|paramedic|social\s*worker|boilermaker|welder|fabricator|rigger|scaffolder|crane\s*operator|dogger|electrician|auto\s*electrician|plumber|carpenter|cabinet\s*maker|painter|bricklayer|concreter|diesel\s*mechanic|heavy\s*(?:duty\s*)?mechanic|plant\s*mechanic|fitter|machinist|lagger|insulator|sheet\s*metal|truck\s*driver|mc\s*driver|hc\s*driver|hr\s*driver|chef|cook\b|barista|kitchen\s*hand|housekeeper|cleaner|gardener|childcare|early\s*childhood|aged\s*care|support\s*worker|retail\s*assistant|hairdresser|beauty\s*therapist|lifeguard|swim\s*teacher|prison\s*officer|chief\s*executive|ceo\b|cfo\b|executive\s*manager|general\s*manager|deputy\s*director|director\s+of|principal\s+|head\s+of|senior\s+security|cyber\s+security\s+engineer|senior\s+software|lead\s+engineer|staff\s+engineer|tafe\s+lecturer)\b/i;

const FIT_KEYWORDS_RE =
  /\b(?:it\b|ict|service\s*desk|desktop|help\s*desk|support|systems?|data|analyst|analytics|gis|cad|erp|wms|tms|lims|sql|power\s*bi|automation|ai\b|developer|tester|qa\b|document\s*control|records?|information\s*management|registry|metadata|library|inventory|warehouse|stores?|procurement|purchasing|supply\s*chain|contracts?\s*admin|project\s*(?:admin|support|control)|technical\s*writer|scheduler|rostering|operations?|compliance|audit|rates?\b|payroll|accounts?|admin(?:istration|istrator)?|coordinator|business\s*support|officer|assistant|asset|inspector|sample\s*receipt|sample\s*prep|lab(?:oratory)?\s*(?:assistant|tech|admin)|survey\s*assistant|core\s*log|talent\s*register|employment\s*register|pool|accommodation|housing|subsidis|remote|work\s*from\s*home|trainee|graduate)\b/i;

const WA_LOCATION_RE =
  /\b(?:wa|western\s*australia|perth|henderson|kwinana|rockingham|cockburn|mandurah|jandakot|bibra\s*lake|canning\s*vale|welshpool|kewdale|fremantle|naval\s*base|garden\s*island|midland|spearwood|melville|swan|balcatta|joondalup|belmont|bentley|leederville|kalgoorlie|karratha|port\s*hedland|bunbury|busselton|albany|geraldton|broome|esperance|newman|pilbara|kimberley|wheatbelt|goldfields|peel|mid\s*west|great\s*southern|gascoyne|south\s*west|eneabba|dongara|merredin|narrogin|northam|exmouth|carnarvon|kununurra|derby|yilgarn)\b/i;

const NON_WA_URL_RE = /(?:adelaide-cbd-sa|osborne-sa|sydney-nsw|melbourne-vic|brisbane-qld|canberra-act|hobart-tas|darwin-nt)/i;

export function decodeHtml(input) {
  return String(input || '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code) => {
    const lower = code.toLowerCase();
    if (lower in HTML_ENTITIES) return HTML_ENTITIES[lower];
    if (lower.startsWith('#x')) {
      const n = Number.parseInt(lower.slice(2), 16);
      return Number.isFinite(n) ? String.fromCodePoint(n) : match;
    }
    if (lower.startsWith('#')) {
      const n = Number.parseInt(lower.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : match;
    }
    return match;
  });
}

export function stripHtml(input) {
  return decodeHtml(
    String(input || '')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/\s+/g, ' ')
    .trim();
}

export function isExcludedTradeOrClinicalTitle(title) {
  return EXCLUDED_TITLE_RE.test(String(title || ''));
}

export function parsePostedDaysAgo(raw, nowMs = Date.now()) {
  const s = String(raw || '').trim();
  if (!s) return { postedDate: '', daysOpen: null };
  if (/today/i.test(s)) {
    return { postedDate: new Date(nowMs).toISOString().slice(0, 10), daysOpen: 0 };
  }
  if (/yesterday/i.test(s)) {
    return { postedDate: new Date(nowMs - 86_400_000).toISOString().slice(0, 10), daysOpen: 1 };
  }
  const daysMatch = s.match(/(\d+)\s*\+?\s*days?\s*ago/i);
  if (daysMatch) {
    const n = Number(daysMatch[1]);
    const days = s.includes('+') ? Math.max(n, 35) : n;
    return {
      postedDate: s.includes('+') ? `${n}+ days ago` : new Date(nowMs - days * 86_400_000).toISOString().slice(0, 10),
      daysOpen: days
    };
  }
  const weeksMatch = s.match(/(\d+)\s*weeks?\s*ago/i);
  if (weeksMatch) {
    const days = Number(weeksMatch[1]) * 7;
    return { postedDate: new Date(nowMs - days * 86_400_000).toISOString().slice(0, 10), daysOpen: days };
  }
  const ts = Date.parse(s);
  if (Number.isFinite(ts)) {
    const days = Math.max(0, Math.floor((nowMs - ts) / 86_400_000));
    return { postedDate: new Date(ts).toISOString().slice(0, 10), daysOpen: days };
  }
  return { postedDate: s, daysOpen: null };
}

function extractClosingDate(text) {
  const s = String(text || '').replace(/\s+/g, ' ');
  const patterns = [
    /(?:applications?\s+close|closing\s+date|closes?\s+on|close\s+date|apply\s+by)[:\s]*(?:\w+day[,\s]+)?(\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+20\d{2}|\d{1,2}\/\d{1,2}\/20\d{2}|20\d{2}-\d{2}-\d{2})/i,
    /closing[:\s]+(\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+20\d{2})/i
  ];
  for (const re of patterns) {
    const m = s.match(re);
    if (m && m[1]) return m[1].trim();
  }
  return '';
}

function extractSalaryHint(text) {
  const s = String(text || '');
  const m = s.match(/\$[0-9]{2,3},?[0-9]{3}(?:\s*[-–to]+\s*\$[0-9]{2,3},?[0-9]{3})?(?:\s*(?:p\.?a\.?|per\s*annum|\+\s*super|\+\s*\d+%\s*super))?|\$[0-9]{2}(?:\.[0-9]{2})?\s*(?:[-–]\s*\$[0-9]{2}(?:\.[0-9]{2})?)?\s*(?:per\s*hour|p\/h|\/hr)/i);
  return m ? m[0].trim() : '';
}

function extractExcerptFromText(text, maxLen = 340) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  // Skip common cookie/nav boilerplate
  const markers = [
    /(?:about\s+the\s+role|position\s+summary|the\s+role|job\s+description|what\s+you(?:'|’)ll\s+do|key\s+responsibilities|responsibilities|duties)[:\s-]*(.{60,420})/i
  ];
  for (const re of markers) {
    const m = clean.match(re);
    if (m && m[1]) return m[1].trim().slice(0, maxLen);
  }
  return clean.slice(0, maxLen);
}

async function fetchWithTimeout(url, options = {}, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function runWithConcurrency(items, limit, worker) {
  const results = new Array(items.length);
  let idx = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (idx < items.length) {
      const current = idx;
      idx += 1;
      try {
        results[current] = await worker(items[current], current);
      } catch {
        results[current] = null;
      }
    }
  });
  await Promise.all(runners);
  return results;
}

// ---------- Pure Parsers (exported for Vitest) ----------

export function parseWorkdayResponse(json, { siteUrl, companyEn, sourceChannel, nowMs = Date.now() }) {
  const postings = Array.isArray(json?.jobPostings) ? json.jobPostings : [];
  const items = [];
  for (const p of postings) {
    const titleEn = String(p?.title || '').trim();
    const externalPath = String(p?.externalPath || '').trim();
    if (!titleEn || !externalPath) continue;
    const url = normalizeUrl(`${siteUrl.replace(/\/+$/, '')}${externalPath.startsWith('/') ? '' : '/'}${externalPath}`);
    if (!isValidDetailJobUrl(url)) continue;
    const locationEn = String(p?.locationsText || 'Western Australia').trim();
    if (!WA_LOCATION_RE.test(locationEn)) continue;
    const posted = parsePostedDaysAgo(p?.postedOn || '', nowMs);
    items.push({
      sourceChannel,
      titleEn,
      companyEn,
      locationEn,
      salaryEn: '',
      workTypeEn: String(p?.timeType || '').trim(),
      postedDate: posted.postedDate,
      daysOpen: posted.daysOpen,
      closingDate: '',
      url,
      externalPath,
      jobId: extractJobId(url),
      excerptEn: ''
    });
  }
  return items;
}

export function parseSmartRecruitersResponse(json, { companySlug, companyEn, sourceChannel, nowMs = Date.now() }) {
  const content = Array.isArray(json?.content) ? json.content : [];
  const items = [];
  for (const p of content) {
    const id = String(p?.id || '').trim();
    const titleEn = String(p?.name || '').trim();
    if (!id || !titleEn) continue;
    const country = String(p?.location?.country || '').toLowerCase();
    const city = String(p?.location?.city || '').trim();
    const region = String(p?.location?.region || '').trim();
    const address = String(p?.location?.address || '').trim();
    const locationEn = [city, region, address].filter(Boolean).join(', ') || 'Perth, WA';
    if (country && country !== 'au') continue;
    if (!WA_LOCATION_RE.test(`${locationEn} ${titleEn}`)) continue;
    const url = normalizeUrl(`https://jobs.smartrecruiters.com/${companySlug}/${id}`);
    if (!isValidDetailJobUrl(url)) continue;
    const posted = parsePostedDaysAgo(p?.releasedDate || '', nowMs);
    items.push({
      sourceChannel,
      titleEn,
      companyEn,
      locationEn,
      salaryEn: '',
      workTypeEn: String(p?.typeOfEmployment?.label || '').trim(),
      postedDate: posted.postedDate,
      daysOpen: posted.daysOpen,
      closingDate: '',
      url,
      postingId: id,
      jobId: extractJobId(url),
      excerptEn: ''
    });
  }
  return items;
}

export function parseSuccessFactorsHtml(html, { baseUrl, companyEn, sourceChannel, nowMs = Date.now() }) {
  const rows = [];
  const seen = new Set();
  const re = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  let m;
  while ((m = re.exec(String(html || ''))) !== null) {
    const rowHtml = m[1];
    const linkMatch = rowHtml.match(/<a[^>]+href="([^"]*\/job\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    if (!linkMatch) continue;
    let url = '';
    try {
      url = normalizeUrl(new URL(decodeHtml(linkMatch[1]), baseUrl).toString());
    } catch {
      continue;
    }
    if (!url || seen.has(url) || !isValidDetailJobUrl(url)) continue;
    seen.add(url);

    const titleEn = stripHtml(linkMatch[2]);
    if (!titleEn) continue;
    const locMatch = rowHtml.match(/class="jobLocation"[^>]*>([\s\S]*?)<\/span>/i);
    const dateMatch = rowHtml.match(/class="jobDate"[^>]*>([\s\S]*?)<\/span>/i);
    const locationEn = locMatch ? stripHtml(locMatch[1]) : 'Perth, WA';
    if (!WA_LOCATION_RE.test(locationEn)) continue;
    const posted = parsePostedDaysAgo(dateMatch ? stripHtml(dateMatch[1]) : '', nowMs);
    rows.push({
      sourceChannel,
      titleEn,
      companyEn,
      locationEn,
      salaryEn: '',
      workTypeEn: '',
      postedDate: posted.postedDate,
      daysOpen: posted.daysOpen,
      closingDate: '',
      url,
      jobId: extractJobId(url),
      excerptEn: ''
    });
  }
  return rows;
}

export function parseClinchListHtml(html, { baseUrl, defaultCompanyEn, sourceChannel }) {
  const items = [];
  const seen = new Set();
  const re = /<a[^>]+href="([^"]*\/jobs\/[^"?#]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(String(html || ''))) !== null) {
    let url = '';
    try {
      url = normalizeUrl(new URL(decodeHtml(m[1]), baseUrl).toString());
    } catch {
      continue;
    }
    if (!url || seen.has(url) || !isValidDetailJobUrl(url)) continue;
    const titleEn = stripHtml(m[2]);
    if (!titleEn || titleEn.length < 4 || /^(?:view|apply|read more|learn more|search)$/i.test(titleEn)) continue;
    seen.add(url);
    items.push({
      sourceChannel,
      titleEn,
      companyEn: defaultCompanyEn,
      locationEn: 'Western Australia',
      salaryEn: '',
      workTypeEn: '',
      postedDate: '',
      daysOpen: null,
      closingDate: '',
      url,
      jobId: extractJobId(url),
      excerptEn: ''
    });
  }
  return items;
}

export function parseLgAssistListHtml(html, { baseUrl = 'https://www.lgassist.com.au', sourceChannel = 'LG Assist (WA地方议会)' } = {}) {
  const items = [];
  const seen = new Set();
  const re = /<a[^>]+href="([^"]*\/career\/\d+\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(String(html || ''))) !== null) {
    let url = '';
    try {
      url = normalizeUrl(new URL(decodeHtml(m[1]), baseUrl).toString());
    } catch {
      continue;
    }
    if (!url || seen.has(url) || !isValidDetailJobUrl(url)) continue;
    const titleEn = stripHtml(m[2]);
    if (!titleEn || titleEn.length < 4 || /^(?:view|apply|more|read more)$/i.test(titleEn)) continue;
    seen.add(url);
    items.push({
      sourceChannel,
      titleEn,
      companyEn: 'WA Local Council / Shire',
      locationEn: 'Western Australia',
      salaryEn: '',
      workTypeEn: '',
      postedDate: '',
      daysOpen: null,
      closingDate: '',
      url,
      jobId: extractJobId(url),
      excerptEn: ''
    });
  }
  return items;
}

export function parseCouncilDirectListHtml(html, { baseUrl = 'https://www.councildirect.com.au', sourceChannel = 'Council Direct (WA议会)' } = {}) {
  const items = [];
  const seen = new Set();
  const re = /<a[^>]+href="([^"]*\/job\/[^"?#]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(String(html || ''))) !== null) {
    let url = '';
    try {
      url = normalizeUrl(new URL(decodeHtml(m[1]), baseUrl).toString());
    } catch {
      continue;
    }
    if (!url || seen.has(url) || !isValidDetailJobUrl(url)) continue;
    let titleEn = stripHtml(m[2])
      .replace(/\s*(?:Full\s*time|Part\s*time|Casual|Contract|Contractual|Permanent|Fixed\s*term|Salary:).*$/i, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!titleEn || titleEn.length < 4 || /^(?:view|apply|more|read more|browse|post a job)$/i.test(titleEn)) continue;
    seen.add(url);
    items.push({
      sourceChannel,
      titleEn,
      companyEn: 'WA Local Council',
      locationEn: 'Western Australia',
      salaryEn: '',
      workTypeEn: '',
      postedDate: '',
      daysOpen: null,
      closingDate: '',
      url,
      jobId: extractJobId(url),
      excerptEn: ''
    });
  }
  return items;
}

export function parseLiveHireListHtml(html, { baseUrl = 'https://www.livehire.com', companyEn, sourceChannel }) {
  const items = [];
  const seen = new Set();
  const re = /<a[^>]+href="([^"]*\/careers\/[^/]+\/job\/[^"?#]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(String(html || ''))) !== null) {
    let url = '';
    try {
      url = normalizeUrl(new URL(decodeHtml(m[1]), baseUrl).toString());
    } catch {
      continue;
    }
    if (!url || seen.has(url) || !isValidDetailJobUrl(url)) continue;
    const titleEn = stripHtml(m[2]);
    if (!titleEn || titleEn.length < 4 || /^(?:view|apply|learn more)$/i.test(titleEn)) continue;
    seen.add(url);
    items.push({
      sourceChannel,
      titleEn,
      companyEn,
      locationEn: 'Western Australia',
      salaryEn: '',
      workTypeEn: '',
      postedDate: '',
      daysOpen: null,
      closingDate: '',
      url,
      jobId: extractJobId(url),
      excerptEn: ''
    });
  }
  return items;
}

function candidateScore(item) {
  let score = 0;
  const text = `${item.titleEn || ''} ${item.locationEn || ''} ${item.excerptEn || ''}`;
  if (FIT_KEYWORDS_RE.test(text)) score += 30;
  if (/\b(?:it\b|ict|desktop|service\s*desk|systems?|data|gis|erp|wms|lims|document\s*control|records?|inventory|procurement|sample\s*receipt|talent\s*register|coordinator|officer|assistant|technical\s*writer|project\s*controller)\b/i.test(item.titleEn || '')) {
    score += 25;
  }
  if (/\b(?:henderson|naval\s*base|jandakot|bibra\s*lake|canning\s*vale|welshpool|kwinana|rockingham|cockburn|mandurah|fremantle|perth\s*airport)\b/i.test(item.locationEn || '')) {
    score += 18;
  }
  if (/\b(?:accommodation|housing|subsidis|remote|work\s*from\s*home|shire|kalgoorlie|albany|geraldton|bunbury|karratha|esperance)\b/i.test(text)) {
    score += 12;
  }
  if (item.daysOpen !== null && item.daysOpen !== undefined) {
    if (item.daysOpen >= 3 && item.daysOpen <= 14) score += 20;
    else if (item.daysOpen >= 0 && item.daysOpen <= 21) score += 10;
    else if (item.daysOpen > 30) score -= 20;
  }
  if (item.excerptEn && item.excerptEn.length > 80) score += 8;
  if (item.closingDate) score += 5;
  return score;
}

/**
 * Excludes clinical/heavy-trade noise, hard-dedupes against persistent seenJobs,
 * scores niche fit & 3–14 day window, and caps per-channel share for balanced diversity.
 * @param {Array<Record<string, any>>} [allFetched]
 * @param {Record<string, any>} [seenJobs]
 * @param {number} [maxTotal]
 * @param {number} [maxPerChannel]
 * @returns {{ pool: Array<Record<string, any>>, droppedDupes: number, eligibleCount: number }}
 */
export function selectCandidatePool(allFetched = [], seenJobs = {}, maxTotal = 45, maxPerChannel = 10) {
  const validOnly = (allFetched || []).filter((item) => {
    if (!item || !item.titleEn || !item.url) return false;
    if (!isValidDetailJobUrl(item.url)) return false;
    if (NON_WA_URL_RE.test(item.url)) return false;
    if (isExcludedTradeOrClinicalTitle(item.titleEn)) return false;
    if (item.daysOpen !== null && item.daysOpen !== undefined && item.daysOpen > 35) return false;
    return true;
  });

  const { freshJobs, droppedCount } = dedupeJobs(validOnly, seenJobs, 60);
  const scored = freshJobs
    .map((j) => ({ ...j, _score: candidateScore(j) }))
    .sort((a, b) => b._score - a._score);

  const perChannel = new Map();
  /** @type {Array<Record<string, any>>} */
  const picked = [];
  for (const job of scored) {
    if (picked.length >= maxTotal) break;
    const ch = job.sourceChannel || 'Other';
    const cur = perChannel.get(ch) || 0;
    if (cur >= maxPerChannel) continue;
    perChannel.set(ch, cur + 1);
    const { _score, ...clean } = job;
    void _score;
    picked.push(clean);
  }

  return { pool: picked, droppedDupes: droppedCount, eligibleCount: freshJobs.length };
}

// ---------- Live Portal Fetchers ----------

function extractMetaDescription(html) {
  const m = String(html || '').match(/<meta[^>]+(?:name="description"|property="og:description")[^>]+content="([^"]+)"/i);
  return m ? decodeHtml(m[1]).replace(/\s+/g, ' ').trim() : '';
}

function parseJsonLdJobPosting(html) {
  const re = /<script[^>]+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(String(html || ''))) !== null) {
    try {
      const parsed = JSON.parse(m[1].trim());
      const nodes = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.['@graph']) ? parsed['@graph'] : [parsed]);
      for (const n of nodes) {
        if (!n || typeof n !== 'object') continue;
        const t = Array.isArray(n['@type']) ? n['@type'].join(' ') : String(n['@type'] || '');
        if (!/JobPosting/i.test(t)) continue;
        const loc = Array.isArray(n.jobLocation) ? n.jobLocation[0] : n.jobLocation;
        const addr = loc?.address || {};
        const locationEn = [addr.addressLocality, addr.addressRegion].filter(Boolean).join(', ');
        return {
          titleEn: String(n.title || '').trim(),
          companyEn: String(n.hiringOrganization?.name || '').trim(),
          locationEn: String(locationEn || '').trim(),
          postedRaw: String(n.datePosted || '').trim(),
          closingDate: String(n.validThrough || '').slice(0, 10),
          excerptEn: extractExcerptFromText(stripHtml(n.description || ''), 340),
          workTypeEn: Array.isArray(n.employmentType) ? n.employmentType.join(', ') : String(n.employmentType || '').trim()
        };
      }
    } catch {
      // ignore malformed JSON-LD blocks
    }
  }
  return null;
}

function parseGenericDetailHtml(html, fallbackTitle = '') {
  const raw = String(html || '');
  const text = stripHtml(raw);
  const isClosed = /\b(?:this\s+job\s+is\s+(?:no\s+longer|closed)|position\s+(?:has\s+)?closed|applications?\s+(?:have\s+)?closed|closed\s+\d+\s+(?:day|week|month)s?\s+ago|job\s+has\s+expired|no\s+longer\s+accepting\s+applications)\b/i.test(text);
  const ld = parseJsonLdJobPosting(raw);
  const metaDesc = extractMetaDescription(raw);
  const h1Match = raw.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const h1Title = h1Match ? stripHtml(h1Match[1]) : '';
  const titleEn = (ld?.titleEn || h1Title || fallbackTitle).replace(/\s+/g, ' ').trim();
  const closingDate = ld?.closingDate || extractClosingDate(text);
  const salaryEn = extractSalaryHint(text);
  const excerptEn = ld?.excerptEn || extractExcerptFromText(metaDesc || text, 340);

  // Only accept structured tag/attribute locations or JSON-LD — never greedy prose matches
  const locStruct = raw.match(/(?:<(?:dt|th)[^>]*>\s*(?:Location|Locations|Region)\s*<\/(?:dt|th)>\s*<(?:dd|td)[^>]*>([\s\S]*?)<\/(?:dd|td)>)/i);
  const locEn = (ld?.locationEn || (locStruct ? stripHtml(locStruct[1]) : '')).slice(0, 70).trim();
  const agencyStruct = raw.match(/(?:<(?:dt|th)[^>]*>\s*(?:Agency|Employer|Organisation)\s*<\/(?:dt|th)>\s*<(?:dd|td)[^>]*>([\s\S]*?)<\/(?:dd|td)>)/i);
  const companyEn = (ld?.companyEn || (agencyStruct ? stripHtml(agencyStruct[1]) : '')).slice(0, 80).trim();
  const typeStruct = raw.match(/(?:<(?:dt|th)[^>]*>\s*(?:Employment\s*type|Work\s*type|Job\s*type)\s*<\/(?:dt|th)>\s*<(?:dd|td)[^>]*>([\s\S]*?)<\/(?:dd|td)>)/i);
  const workTypeEn = (ld?.workTypeEn || (typeStruct ? stripHtml(typeStruct[1]) : '')).slice(0, 50).trim();
  const postedMatch = text.match(/(?:Posted|Listed|Date\s*listed)[:\s]+(\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|aug|sep|oct|nov|dec)[a-z]*\s+20\d{2}|\d+\s+(?:day|week)s?\s+ago)/i);

  return {
    isClosed,
    titleEn,
    closingDate,
    salaryEn,
    excerptEn,
    locationEn: locEn,
    companyEn,
    workTypeEn,
    postedRaw: ld?.postedRaw || (postedMatch ? postedMatch[1].trim() : '')
  };
}

async function fetchWorkdayTenant({ tenant, site, siteUrl, companyEn, sourceChannel, searchTexts = [''] }) {
  const endpoint = `https://${tenant}.wd${siteUrl.match(/\.wd(\d+)\./)?.[1] || '103'}.myworkdayjobs.com/wday/cxs/${tenant}/${site}/jobs`;
  const all = [];
  const seen = new Set();

  for (const searchText of searchTexts) {
    try {
      const res = await fetchWithTimeout(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent': UA
        },
        body: JSON.stringify({ appliedFacets: {}, limit: 20, offset: 0, searchText })
      });
      if (!res.ok) continue;
      const json = await res.json();
      const parsed = parseWorkdayResponse(json, { siteUrl, companyEn, sourceChannel });
      for (const item of parsed) {
        if (seen.has(item.url)) continue;
        seen.add(item.url);
        all.push(item);
      }
    } catch {
      // Keep running other queries
    }
  }

  const relevant = all
    .filter((j) => !isExcludedTradeOrClinicalTitle(j.titleEn) && (j.daysOpen === null || j.daysOpen <= 30))
    .slice(0, 8);

  const detailBase = endpoint.replace(/\/jobs$/, '');
  await runWithConcurrency(relevant, 4, async (item) => {
    const res = await fetchWithTimeout(`${detailBase}${item.externalPath}`, {
      headers: { Accept: 'application/json', 'User-Agent': UA }
    }, 8_000);
    if (!res.ok) return;
    const d = await res.json();
    const info = d?.jobPostingInfo || {};
    const descText = stripHtml(info.jobDescription || '');
    item.excerptEn = extractExcerptFromText(descText, 340);
    item.closingDate = extractClosingDate(descText) || String(info.endDate || '');
    if (!item.salaryEn) item.salaryEn = extractSalaryHint(descText);
    if (info.location) item.locationEn = String(info.location).trim();
  });

  return {
    channel: sourceChannel,
    items: relevant,
    count: relevant.length,
    note: all.length > relevant.length ? `${all.length} listed, ${relevant.length} screened` : ''
  };
}

async function fetchSmartRecruitersTenant({ companySlug, companyEn, sourceChannel, queries = ['Perth', 'Welshpool'] }) {
  const all = [];
  const seen = new Set();

  for (const q of queries) {
    try {
      const res = await fetchWithTimeout(
        `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(companySlug)}/postings?q=${encodeURIComponent(q)}&limit=50`,
        { headers: { Accept: 'application/json', 'User-Agent': UA } }
      );
      if (!res.ok) continue;
      const json = await res.json();
      const parsed = parseSmartRecruitersResponse(json, { companySlug, companyEn, sourceChannel });
      for (const item of parsed) {
        if (seen.has(item.url)) continue;
        seen.add(item.url);
        all.push(item);
      }
    } catch {
      // ignore per-query failure
    }
  }

  const relevant = all
    .filter((j) => !isExcludedTradeOrClinicalTitle(j.titleEn) && (j.daysOpen === null || j.daysOpen <= 30))
    .slice(0, 8);

  await runWithConcurrency(relevant, 4, async (item) => {
    const res = await fetchWithTimeout(
      `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(companySlug)}/postings/${encodeURIComponent(item.postingId)}`,
      { headers: { Accept: 'application/json', 'User-Agent': UA } },
      8_000
    );
    if (!res.ok) return;
    const d = await res.json();
    const sections = d?.jobAd?.sections || {};
    const combined = stripHtml(
      [sections.jobDescription?.text, sections.qualifications?.text].filter(Boolean).join(' ')
    );
    item.excerptEn = extractExcerptFromText(combined, 340);
    item.closingDate = extractClosingDate(combined);
    if (!item.salaryEn) item.salaryEn = extractSalaryHint(combined);
  });

  return {
    channel: sourceChannel,
    items: relevant,
    count: relevant.length,
    note: all.length > relevant.length ? `${all.length} listed, ${relevant.length} screened` : ''
  };
}

async function fetchWaGovJobs() {
  const sourceChannel = 'WA Gov Jobs (search.jobs.wa.gov.au)';
  const urls = [
    'https://search.jobs.wa.gov.au/jobs/search?query=talent+register',
    'https://search.jobs.wa.gov.au/jobs/search?query=administration+officer',
    'https://search.jobs.wa.gov.au/jobs/search?query=records+OR+data+OR+systems',
    'https://search.jobs.wa.gov.au/jobs/search?query=ICT+OR+support+OR+analyst',
    'https://search.jobs.wa.gov.au/jobs/search?query=accommodation+OR+housing+regional',
    'https://search.jobs.wa.gov.au/jobs/search?query=ports+OR+PTA'
  ];
  const all = [];
  const seen = new Set();

  for (const url of urls) {
    try {
      const res = await fetchWithTimeout(url, { headers: { 'User-Agent': UA } });
      if (!res.ok) continue;
      const html = await res.text();
      const parsed = parseClinchListHtml(html, {
        baseUrl: 'https://search.jobs.wa.gov.au',
        defaultCompanyEn: 'WA Government Agency',
        sourceChannel
      });
      for (const item of parsed) {
        if (seen.has(item.url) || isExcludedTradeOrClinicalTitle(item.titleEn)) continue;
        seen.add(item.url);
        all.push(item);
      }
    } catch {
      // continue
    }
  }

  const subset = all.slice(0, 16);
  const kept = [];
  await runWithConcurrency(subset, 4, async (item) => {
    const res = await fetchWithTimeout(item.url, { headers: { 'User-Agent': UA } }, 8_000);
    if (!res.ok) return;
    const html = await res.text();
    const d = parseGenericDetailHtml(html, item.titleEn);
    if (d.isClosed) return;
    item.titleEn = d.titleEn || item.titleEn;
    if (d.companyEn) item.companyEn = d.companyEn;
    if (d.locationEn) item.locationEn = d.locationEn;
    if (d.salaryEn) item.salaryEn = d.salaryEn;
    if (d.workTypeEn) item.workTypeEn = d.workTypeEn;
    if (d.closingDate) item.closingDate = d.closingDate;
    if (d.excerptEn) item.excerptEn = d.excerptEn;
    if (d.postedRaw) {
      const p = parsePostedDaysAgo(d.postedRaw);
      item.postedDate = p.postedDate;
      item.daysOpen = p.daysOpen;
    }
    kept.push(item);
  });

  return {
    channel: sourceChannel,
    items: kept,
    count: kept.length,
    note: all.length > kept.length ? `${all.length} links found, ${kept.length} open verified` : ''
  };
}

async function fetchAscJobs() {
  const sourceChannel = 'ASC 官网 (Henderson / 国防)';
  try {
    const res = await fetchWithTimeout('https://careeropportunities.asc.com.au/jobs/search', {
      headers: { 'User-Agent': UA }
    });
    if (!res.ok) return { channel: sourceChannel, items: [], count: 0, note: `HTTP ${res.status}` };
    const html = await res.text();
    const all = parseClinchListHtml(html, {
      baseUrl: 'https://careeropportunities.asc.com.au',
      defaultCompanyEn: 'ASC (Australian Submarine Corporation)',
      sourceChannel
    }).filter((j) => !isExcludedTradeOrClinicalTitle(j.titleEn) && !NON_WA_URL_RE.test(j.url));

    const subset = all.slice(0, 8);
    const kept = [];
    await runWithConcurrency(subset, 4, async (item) => {
      const dRes = await fetchWithTimeout(item.url, { headers: { 'User-Agent': UA } }, 8_000);
      if (!dRes.ok) return;
      const dHtml = await dRes.text();
      const d = parseGenericDetailHtml(dHtml, item.titleEn);
      if (d.isClosed) return;
      if (!WA_LOCATION_RE.test(`${d.locationEn} ${item.url} ${item.titleEn}`)) return;
      item.locationEn = d.locationEn || 'Henderson, WA';
      item.closingDate = d.closingDate;
      item.salaryEn = d.salaryEn;
      item.excerptEn = d.excerptEn;
      if (d.postedRaw) {
        const p = parsePostedDaysAgo(d.postedRaw);
        item.postedDate = p.postedDate;
        item.daysOpen = p.daysOpen;
      }
      kept.push(item);
    });
    return { channel: sourceChannel, items: kept, count: kept.length, note: '' };
  } catch (err) {
    return { channel: sourceChannel, items: [], count: 0, note: err?.message || 'fetch failed' };
  }
}

async function fetchSuccessFactorsPortal({ listUrl, companyEn, sourceChannel }) {
  try {
    const res = await fetchWithTimeout(listUrl, { headers: { 'User-Agent': UA } });
    if (!res.ok) return { channel: sourceChannel, items: [], count: 0, note: `HTTP ${res.status}` };
    const html = await res.text();
    const all = parseSuccessFactorsHtml(html, {
      baseUrl: listUrl,
      companyEn,
      sourceChannel
    }).filter((j) => !isExcludedTradeOrClinicalTitle(j.titleEn));

    const subset = all.slice(0, 6);
    const kept = [];
    await runWithConcurrency(subset, 3, async (item) => {
      const dRes = await fetchWithTimeout(item.url, { headers: { 'User-Agent': UA } }, 8_000);
      if (!dRes.ok) return;
      const dHtml = await dRes.text();
      const d = parseGenericDetailHtml(dHtml, item.titleEn);
      if (d.isClosed) return;
      item.excerptEn = d.excerptEn;
      item.closingDate = d.closingDate;
      item.salaryEn = d.salaryEn;
      kept.push(item);
    });
    return { channel: sourceChannel, items: kept, count: kept.length, note: '' };
  } catch (err) {
    return { channel: sourceChannel, items: [], count: 0, note: err?.message || 'fetch failed' };
  }
}

async function fetchLgAssistWaJobs() {
  const sourceChannel = 'LG Assist (WA地方议会)';
  try {
    const res = await fetchWithTimeout('https://www.lgassist.com.au/western-australia-wa', {
      headers: { 'User-Agent': UA }
    });
    if (!res.ok) return { channel: sourceChannel, items: [], count: 0, note: `HTTP ${res.status}` };
    const html = await res.text();
    const all = parseLgAssistListHtml(html, { sourceChannel })
      .filter((j) => !isExcludedTradeOrClinicalTitle(j.titleEn));

    const subset = all.slice(0, 12);
    const kept = [];
    await runWithConcurrency(subset, 4, async (item) => {
      const dRes = await fetchWithTimeout(item.url, { headers: { 'User-Agent': UA } }, 8_000);
      if (!dRes.ok) return;
      const dHtml = await dRes.text();
      const d = parseGenericDetailHtml(dHtml, item.titleEn);
      if (d.isClosed) return;
      if (d.companyEn) item.companyEn = d.companyEn;
      if (d.locationEn) item.locationEn = d.locationEn;
      item.closingDate = d.closingDate;
      item.salaryEn = d.salaryEn;
      item.excerptEn = d.excerptEn;
      if (d.postedRaw) {
        const p = parsePostedDaysAgo(d.postedRaw);
        item.postedDate = p.postedDate;
        item.daysOpen = p.daysOpen;
      }
      kept.push(item);
    });
    return { channel: sourceChannel, items: kept, count: kept.length, note: '' };
  } catch (err) {
    return { channel: sourceChannel, items: [], count: 0, note: err?.message || 'fetch failed' };
  }
}

async function fetchCouncilDirectWaJobs() {
  const sourceChannel = 'Council Direct (WA议会)';
  try {
    const res = await fetchWithTimeout('https://www.councildirect.com.au/jobs?location=Western+Australia', {
      headers: { 'User-Agent': UA }
    });
    if (!res.ok) return { channel: sourceChannel, items: [], count: 0, note: `HTTP ${res.status}` };
    const html = await res.text();
    const all = parseCouncilDirectListHtml(html, { sourceChannel })
      .filter((j) => !isExcludedTradeOrClinicalTitle(j.titleEn));

    const subset = all.slice(0, 8);
    const kept = [];
    await runWithConcurrency(subset, 4, async (item) => {
      const dRes = await fetchWithTimeout(item.url, { headers: { 'User-Agent': UA } }, 8_000);
      if (!dRes.ok) return;
      const dHtml = await dRes.text();
      const d = parseGenericDetailHtml(dHtml, item.titleEn);
      if (d.isClosed) return;
      if (!WA_LOCATION_RE.test(`${d.locationEn} ${d.excerptEn}`)) return;
      if (d.companyEn) item.companyEn = d.companyEn;
      if (d.locationEn) item.locationEn = d.locationEn;
      item.closingDate = d.closingDate;
      item.salaryEn = d.salaryEn;
      item.excerptEn = d.excerptEn;
      kept.push(item);
    });
    return { channel: sourceChannel, items: kept, count: kept.length, note: '' };
  } catch (err) {
    return { channel: sourceChannel, items: [], count: 0, note: err?.message || 'fetch failed' };
  }
}

async function fetchWaterCorpJobs() {
  const sourceChannel = 'Water Corporation 官网';
  try {
    const res = await fetchWithTimeout('https://www.livehire.com/careers/watercorporation/jobs', {
      headers: { 'User-Agent': UA }
    });
    if (!res.ok) return { channel: sourceChannel, items: [], count: 0, note: `HTTP ${res.status}` };
    const html = await res.text();
    const all = parseLiveHireListHtml(html, {
      companyEn: 'Water Corporation',
      sourceChannel
    }).filter((j) => !isExcludedTradeOrClinicalTitle(j.titleEn));

    const subset = all.slice(0, 6);
    const kept = [];
    await runWithConcurrency(subset, 3, async (item) => {
      const dRes = await fetchWithTimeout(item.url, { headers: { 'User-Agent': UA } }, 8_000);
      if (!dRes.ok) return;
      const dHtml = await dRes.text();
      const d = parseGenericDetailHtml(dHtml, item.titleEn);
      if (d.isClosed) return;
      item.locationEn = d.locationEn || 'Perth, WA';
      item.closingDate = d.closingDate;
      item.salaryEn = d.salaryEn;
      item.excerptEn = d.excerptEn;
      kept.push(item);
    });
    return { channel: sourceChannel, items: kept, count: kept.length, note: '' };
  } catch (err) {
    return { channel: sourceChannel, items: [], count: 0, note: err?.message || 'fetch failed' };
  }
}

/**
 * Runs all configured direct WA niche portals in parallel (fault-isolated).
 */
export async function fetchAllNichePortals() {
  const tasks = [
    fetchWorkdayTenant({
      tenant: 'austal',
      site: 'ASA',
      siteUrl: 'https://austal.wd105.myworkdayjobs.com/en-US/ASA',
      companyEn: 'Austal Australia',
      sourceChannel: 'Austal 官网 (Henderson)',
      searchTexts: ['']
    }),
    fetchWorkdayTenant({
      tenant: 'alsglobal',
      site: 'External',
      siteUrl: 'https://alsglobal.wd103.myworkdayjobs.com/en-US/External',
      companyEn: 'ALS Global',
      sourceChannel: 'ALS Global 官网',
      searchTexts: ['Perth', 'Canning Vale']
    }),
    fetchSmartRecruitersTenant({
      companySlug: 'SGS',
      companyEn: 'SGS Australia',
      sourceChannel: 'SGS 官网 (SmartRecruiters)',
      queries: ['Perth', 'Welshpool']
    }),
    fetchWaGovJobs(),
    fetchAscJobs(),
    fetchSuccessFactorsPortal({
      listUrl: 'https://careers.westernpower.com.au/go/View-all-jobs/4688410/',
      companyEn: 'Western Power',
      sourceChannel: 'Western Power 官网'
    }),
    fetchSuccessFactorsPortal({
      listUrl: 'https://careers.civmec.com.au/go/Current-Opportunities-with-Civmec/5262710/',
      companyEn: 'Civmec',
      sourceChannel: 'Civmec 官网 (Henderson)'
    }),
    fetchLgAssistWaJobs(),
    fetchCouncilDirectWaJobs(),
    fetchWaterCorpJobs()
  ];

  const settled = await Promise.allSettled(tasks);
  const allItems = [];
  const portalCounts = [];
  const seenKeys = new Set();

  for (const s of settled) {
    if (s.status !== 'fulfilled' || !s.value) continue;
    const { channel, items, count, note } = s.value;
    portalCounts.push({ channel, count, note });
    for (const item of items || []) {
      const ct = companyTitleKey(item.companyEn, item.titleEn);
      const dedupeKey = `${item.url}|${ct}`;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);
      allItems.push(item);
    }
  }

  return {
    items: allItems,
    portalCounts,
    portalsScanned: tasks.length
  };
}
