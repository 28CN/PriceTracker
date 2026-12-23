// Pure helper functions for the Diecast AU Release Watcher (V2).
// Zero external dependencies; safe to run on Node 22+ and import from Vitest.

const AU_UNAMBIGUOUS_RETAILERS = [
  { name: 'Kmart', re: /\bkmart\b/i },
  { name: 'Big W', re: /\bbig\s*w\b/i },
  { name: 'The Reject Shop', re: /\breject\s*shop\b/i },
  { name: 'Coles', re: /\bcoles\b/i },
  { name: 'Woolworths', re: /\b(?:woolworths|woolies)\b/i },
  { name: 'Toyworld', re: /\b(?:toyworld|mr\.?\s*toys)\b/i },
  { name: 'Toymate', re: /\btoymate\b/i },
  { name: 'Myer', re: /\bmyer\b/i },
  { name: 'Repco', re: /\brepco\b/i }
];

const AMBIGUOUS_RETAILERS = [
  { name: 'Target', re: /\btarget\b/i },
  { name: 'Costco', re: /\bcostco\b/i }
];

const US_ONLY_RE =
  /\b(?:walmart|dollar\s*tree|dollar\s*general|family\s*dollar|meijer|kroger|publix|h-?e-?b|walgreens|cvs|autozone|o'?reilly|advance\s*auto|menards|hy-?vee|ralphs|fred\s*meyer|safeway|california|texas|florida|ohio|michigan|pennsylvania|new\s*york|illinois|georgia|arizona|colorado|seattle|oregon|nevada|north\s*carolina|south\s*carolina|virginia|indiana|wisconsin|minnesota|missouri|tennessee|red\s*edition|zamac)\b/i;

const PERTH_CITY_RE =
  /\b(?:perth|western\s*australia|fremantle|joondalup|cannington|midland|rockingham|mandurah|bunbury|karrinyup|carousel|morley|belmont|cockburn|innaloo|claremont|armadale|wanneroo)\b/i;

const WA_TOKEN_RE = /\bWA\b/;

const EAST_COAST_RE =
  /\b(?:melbourne|sydney|brisbane|adelaide|canberra|hobart|darwin|gold\s*coast|sunshine\s*coast|geelong|newcastle|wollongong|ballarat|bendigo|victoria|vic|nsw|new\s*south\s*wales|qld|queensland|act|tasmania|tas|south\s*australia)\b/i;

const AU_GENERAL_RE = /\b(?:australia|australian|aussie|aus|oz)\b/i;

const DIECAST_BRAND_RE =
  /\b(?:hot\s*wheels|hotwheels|matchbox|tomica|diecast|sth|super\s*treasure|treasure\s*hunt|super\s*chase|pantone|car\s*culture|silver\s*series|team\s*transport|moving\s*parts|power\s*grabs|monster\s*trucks?|superstar\s*speeders|racer\s*verse|pop\s*culture)\b/i;

const HIGH_VALUE_RE =
  /\b(?:sth|super\s*t-?hunt|super\s*treasure|treasure\s*hunt|super\s*chase|0\/5|redline\s*th|pantone|metal\s*base|ferrari|porsche|skyline|gt-?r|civic\s*type\s*r|holden|scrubba\s*dub|batmobile|transformers|superstar\s*speeders|racer\s*verse|pop\s*culture|spongebob|ss\s*georgie|paper\s*boat|disney|mickey|marvel|spider-?man|back\s*to\s*the\s*future|mario|fast\s*(?:&|and)\s*furious|initial\s*d|evangelion|ghibli|pok[eé]mon|one\s*piece|dragon\s*ball|g\.?i\.?\s*joe|it\s*chapter\s*one)\b/i;

const GLOBAL_LEAK_RE =
  /\b(?:202[67]\s*(?:case|mix|wave)|case\s*[d-q]|mix\s*[1-9]|pantone|super\s*(?:t-?hunt|treasure\s*hunt|chase)|sth|silver\s*series|car\s*culture|monster\s*trucks?\s*(?:th|treasure)|moving\s*parts|power\s*grabs|team\s*transport|boulevard|superstar\s*speeders|racer\s*verse|pop\s*culture|ss\s*georgie)\b/i;

const RSS_SPECULATION_RE = /\b(?:wish\s*list|wishlist|dream\s*case|poll|voting|vote|オブ・ザ・イヤー|投票)\b/i;

const SEARCH_NOISE_RE =
  /\b(?:stunt\s*show|restoration|forza\s*horizon|vlogmas|clay|custom\s*build|diecast\s*custom|fan\s*mail|christmas\s*tree|1960s\s*kids)\b/i;

const VALID_AU_STATUSES = new Set(['out', 'coming', 'archived']);
const VALID_REGIONS = new Set(['perth', 'east_coast', 'au_general']);

const HTML_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' '
};

export function decodeHtmlEntities(input) {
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

export function stripTagsAndCdata(input) {
  return decodeHtmlEntities(
    String(input || '')
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/\s+/g, ' ')
    .trim();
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
    for (const param of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'ref']) {
      u.searchParams.delete(param);
    }
    return u.toString().replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export function normalizeWaveKey(rawWave) {
  const s = String(rawWave || '')
    .replace(/\|/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s) return '';

  // Canonical Hot Wheels Mainline case key (e.g. "2027 Case E", "Hot Wheels Mainline 2027 Case E")
  const hwCase = s.match(/(?:^|\b)(202[5-9])\s+(?:hot\s*wheels\s+)?(?:mainline\s+)?case\s+([a-z])\b/i);
  if (hwCase) {
    return `hw-mainline-${hwCase[1]}-${hwCase[2].toLowerCase()}`;
  }
  const hwCaseRev = s.match(/(?:^|\b)(202[5-9])\s+([a-z])\s+case\b/i);
  if (hwCaseRev) {
    return `hw-mainline-${hwCaseRev[1]}-${hwCaseRev[2].toLowerCase()}`;
  }

  // Canonical Car Culture mix key (e.g. "2027 Car Culture Mix A" or "2027 Car Culture Mix 1")
  const ccMix = s.match(/(202[5-9])[\s\w-]*car\s*culture[\s\w-]*mix\s+([a-z0-9]+)/i);
  if (ccMix) {
    return `hw-car-culture-${ccMix[1]}-mix-${ccMix[2].toLowerCase()}`;
  }

  // Canonical Silver Series Pantone mix key
  const pantoneMix = s.match(/(202[5-9])?[\s\w-]*pantone[\s\w-]*mix\s+([a-z0-9]+)/i);
  if (pantoneMix) {
    const yr = pantoneMix[1] || '2027';
    return `hw-pantone-${yr}-mix-${pantoneMix[2].toLowerCase()}`;
  }

  // Fallback kebab-case slug
  return s
    .toLowerCase()
    .replace(/\bhot\s*wheels\b/g, 'hw')
    .replace(/\bmatchbox\b/g, 'mbx')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
}

function buildWaveKeywords(year, caseOrMix, line, castingName) {
  const kws = [];
  const caseMatch = caseOrMix.match(/^Case\s+([A-Z])$/i);
  if (caseMatch) {
    const letter = caseMatch[1].toUpperCase();
    kws.push(`${year} ${letter} case`, `${year} case ${letter}`, `${String(year).slice(2)}${letter}`);
  }
  const mixMatch = caseOrMix.match(/^Mix\s+([A-Z0-9]+)$/i);
  if (mixMatch) {
    kws.push(`${year} ${line} mix ${mixMatch[1]}`.trim());
  }
  if (/pantone/i.test(caseOrMix) || /pantone/i.test(line)) {
    kws.push(`pantone ${caseOrMix}`.trim());
  }
  if (castingName) {
    const shortName = castingName.replace(/['"]/g, '').trim();
    if (shortName.length >= 4) kws.push(shortName.toLowerCase());
  }
  return kws;
}

export function buildWatchlist(boardJson) {
  const items = Array.isArray(boardJson?.items) ? boardJson.items : [];
  const comingMap = new Map();
  const outByGroup = new Map();
  const outWaveKeys = new Set();

  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const brand = String(item.brand || '').trim();
    const line = String(item.line || '').trim();
    const year = Number(item.year) || 0;
    const caseOrMix = String(item.caseOrMix || '').trim();
    const castingName = String(item.castingName || '').trim();
    if (!caseOrMix || !year) continue;

    const boardWaveKey = `${brand}|${line}|${year}|${caseOrMix}`;
    const waveKey = normalizeWaveKey(`${year} ${brand} ${line} ${caseOrMix}`);

    if (item.auStatus === 'coming') {
      if (!comingMap.has(boardWaveKey)) {
        comingMap.set(boardWaveKey, {
          key: boardWaveKey,
          boardWaveKey,
          waveKey,
          brand,
          line,
          year,
          caseOrMix,
          caseOrder: Number(item.caseOrder) || 0,
          castings: [],
          keywords: buildWaveKeywords(year, caseOrMix, line, castingName)
        });
      }
      const entry = comingMap.get(boardWaveKey);
      if (castingName && !entry.castings.includes(castingName)) {
        entry.castings.push(castingName);
        for (const kw of buildWaveKeywords(year, caseOrMix, line, castingName)) {
          if (!entry.keywords.includes(kw)) entry.keywords.push(kw);
        }
      }
    } else if (item.auStatus === 'out') {
      if (waveKey) outWaveKeys.add(waveKey);
      const groupKey = `${brand}|${line}`;
      if (!outByGroup.has(groupKey)) outByGroup.set(groupKey, []);
      outByGroup.get(groupKey).push({
        key: boardWaveKey,
        boardWaveKey,
        waveKey,
        brand,
        line,
        year,
        caseOrMix,
        caseOrder: Number(item.caseOrder) || 0
      });
    }
  }

  const comingWaves = [...comingMap.values()].sort(
    (a, b) => a.year - b.year || a.caseOrder - b.caseOrder || a.brand.localeCompare(b.brand)
  );

  const recentOutWaves = [];
  for (const [groupKey, list] of outByGroup.entries()) {
    const uniq = new Map();
    for (const w of list) uniq.set(w.boardWaveKey, w);
    const sorted = [...uniq.values()].sort(
      (a, b) => b.year - a.year || b.caseOrder - a.caseOrder
    );
    const take = groupKey === 'Hot Wheels|Mainline' ? 2 : 1;
    if (
      groupKey === 'Hot Wheels|Mainline' ||
      groupKey === 'Hot Wheels|Car Culture' ||
      groupKey === 'Hot Wheels|Silver Series' ||
      groupKey === 'Matchbox|Moving Parts' ||
      groupKey === 'Matchbox|Basics'
    ) {
      for (const w of sorted.slice(0, take)) recentOutWaves.push(w);
    }
  }

  return { comingWaves, recentOutWaves, outWaveKeys };
}

function extractTag(block, tagName) {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)</${tagName}>`, 'i');
  const m = block.match(re);
  return m ? m[1] : '';
}

function extractAtomLink(block) {
  const alt = block.match(/<link[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["'][^>]*\/?>/i);
  if (alt) return alt[1];
  const any = block.match(/<link[^>]*href=["']([^"']+)["'][^>]*\/?>/i);
  return any ? any[1] : '';
}

export function parseRssFeed(xmlText, sourceName, kindHint = 'rss') {
  const xml = String(xmlText || '');
  const items = [];

  const rssMatches = xml.match(/<item(?:\s[^>]*)?>[\s\S]*?<\/item>/gi) || [];
  if (rssMatches.length > 0) {
    for (const block of rssMatches) {
      const title = stripTagsAndCdata(extractTag(block, 'title'));
      const url = normalizeUrl(stripTagsAndCdata(extractTag(block, 'link')));
      const guid = stripTagsAndCdata(extractTag(block, 'guid'));
      const pubDateRaw = stripTagsAndCdata(extractTag(block, 'pubDate') || extractTag(block, 'dc:date'));
      const desc = stripTagsAndCdata(extractTag(block, 'description') || extractTag(block, 'content:encoded'));
      const parsedDate = pubDateRaw ? Date.parse(pubDateRaw) : Number.NaN;
      if (!title || !url) continue;
      items.push({
        id: url || guid || `${sourceName}:${title}`,
        source: sourceName,
        kindHint,
        title,
        url,
        publishedAt: Number.isFinite(parsedDate) ? new Date(parsedDate).toISOString() : null,
        snippet: desc.slice(0, 280)
      });
    }
    return items;
  }

  const atomMatches = xml.match(/<entry(?:\s[^>]*)?>[\s\S]*?<\/entry>/gi) || [];
  for (const block of atomMatches) {
    const title = stripTagsAndCdata(extractTag(block, 'title'));
    const rawLink = extractAtomLink(block) || stripTagsAndCdata(extractTag(block, 'id'));
    const url = normalizeUrl(decodeHtmlEntities(rawLink));
    const dateRaw = stripTagsAndCdata(extractTag(block, 'published') || extractTag(block, 'updated'));
    const summary = stripTagsAndCdata(extractTag(block, 'summary') || extractTag(block, 'content'));
    const parsedDate = dateRaw ? Date.parse(dateRaw) : Number.NaN;
    if (!title || !url) continue;
    items.push({
      id: url,
      source: sourceName,
      kindHint,
      title,
      url,
      publishedAt: Number.isFinite(parsedDate) ? new Date(parsedDate).toISOString() : null,
      snippet: summary.slice(0, 280)
    });
  }
  return items;
}

function matchWaves(text, watchlist) {
  const lower = text.toLowerCase();
  const matched = [];
  const matchedBoardKeys = [];
  const allWaves = [...(watchlist?.comingWaves || []), ...(watchlist?.recentOutWaves || [])];
  for (const w of allWaves) {
    const caseMatch = w.caseOrMix.match(/^Case\s+([A-Z])$/i);
    if (caseMatch) {
      const letter = caseMatch[1].toUpperCase();
      const re = new RegExp(`\\b(?:${w.year}\\s*${letter}\\s*case|${w.year}\\s*case\\s*${letter}|${String(w.year).slice(2)}${letter})\\b`, 'i');
      if (re.test(text)) {
        matched.push(`${w.year} ${w.line} ${w.caseOrMix}`.trim());
        if (w.boardWaveKey) matchedBoardKeys.push(w.boardWaveKey);
        continue;
      }
    }
    if (/pantone/i.test(w.caseOrMix) && /pantone/i.test(lower)) {
      const mixNum = (w.caseOrMix.match(/(\d+)/) || [])[1];
      if (!mixNum || new RegExp(`pantone[\\s\\w-]{0,16}mix\\s*${mixNum}|mix\\s*${mixNum}[\\s\\w-]{0,16}pantone`, 'i').test(text)) {
        matched.push(`${w.year} ${w.caseOrMix}`);
        if (w.boardWaveKey) matchedBoardKeys.push(w.boardWaveKey);
        continue;
      }
    }
    for (const c of w.castings || []) {
      const clean = c.replace(/['"]/g, '').toLowerCase().trim();
      if (clean.length >= 10 && lower.includes(clean)) {
        matched.push(`${w.year} ${w.line} ${w.caseOrMix} (${c})`.trim());
        if (w.boardWaveKey) matchedBoardKeys.push(w.boardWaveKey);
        break;
      }
    }
  }
  return {
    matchedWaves: [...new Set(matched)],
    matchedBoardKeys: [...new Set(matchedBoardKeys)]
  };
}

export function classifySignal(post, watchlist) {
  const title = String(post?.title || '');
  const snippet = String(post?.snippet || '');
  const text = `${title} ${snippet}`.trim();
  const isRss = post?.kindHint === 'rss';
  const isSearch = post?.kindHint === 'search';

  if (SEARCH_NOISE_RE.test(text)) {
    return {
      keep: false,
      kind: 'ignore',
      region: 'global',
      stores: [],
      matchedWaves: [],
      matchedBoardKeys: [],
      isHighValue: false,
      score: 0,
      reason: 'non-retail video/event noise'
    };
  }

  const unambiguousStores = AU_UNAMBIGUOUS_RETAILERS.filter((s) => s.re.test(text)).map((s) => s.name);
  const ambiguousStores = AMBIGUOUS_RETAILERS.filter((s) => s.re.test(text)).map((s) => s.name);
  const hasUsOnly = US_ONLY_RE.test(text);
  const hasPerthCity = PERTH_CITY_RE.test(text);
  const hasWaToken = WA_TOKEN_RE.test(text) && !hasUsOnly;
  const hasEastCoast = EAST_COAST_RE.test(text);
  const hasAuGeneral = AU_GENERAL_RE.test(text);
  const hasDiecastContext =
    isRss ||
    DIECAST_BRAND_RE.test(text) ||
    /(?:r\/(?:hotwheels|matchbox)|hotwheels|matchbox|diecast)/i.test(String(post?.source || ''));

  const hasStrongAuSignal = unambiguousStores.length > 0 || hasPerthCity || hasEastCoast || hasAuGeneral;
  const { matchedWaves, matchedBoardKeys } = matchWaves(text, watchlist);
  const isHighValue = matchedWaves.length > 0 || HIGH_VALUE_RE.test(text);

  if (!hasDiecastContext) {
    return {
      keep: false,
      kind: 'ignore',
      region: 'global',
      stores: [],
      matchedWaves,
      matchedBoardKeys,
      isHighValue: false,
      score: 0,
      reason: 'no diecast context'
    };
  }

  if (isSearch && !hasStrongAuSignal && !hasWaToken) {
    return {
      keep: false,
      kind: 'ignore',
      region: 'global',
      stores: [],
      matchedWaves,
      matchedBoardKeys,
      isHighValue,
      score: 0,
      reason: 'search result missing AU signal'
    };
  }

  if (hasUsOnly && !hasStrongAuSignal) {
    return {
      keep: false,
      kind: 'ignore',
      region: 'global',
      stores: [],
      matchedWaves,
      matchedBoardKeys,
      isHighValue,
      score: 0,
      reason: 'US-only store/state signal'
    };
  }

  if (!hasStrongAuSignal && !hasWaToken && ambiguousStores.length > 0 && !isRss) {
    return {
      keep: false,
      kind: 'ignore',
      region: 'global',
      stores: [],
      matchedWaves,
      matchedBoardKeys,
      isHighValue,
      score: 0,
      reason: 'ambiguous store without AU location'
    };
  }

  if (hasStrongAuSignal || (hasWaToken && unambiguousStores.length + ambiguousStores.length > 0)) {
    const region = hasPerthCity || hasWaToken ? 'perth' : hasEastCoast ? 'east_coast' : 'au_general';
    const stores = [...unambiguousStores, ...ambiguousStores];
    let score = region === 'perth' ? 100 : region === 'east_coast' ? 85 : 65;
    if (stores.length > 0) score += 10;
    if (matchedWaves.length > 0) score += 20;
    if (isHighValue) score += 10;
    return {
      keep: true,
      kind: 'au_sighting',
      region,
      stores,
      matchedWaves,
      matchedBoardKeys,
      isHighValue,
      score,
      reason: `AU sighting (${region})`
    };
  }

  // Global RSS leaks are retained only for Gemini context and Actions Step Summary — NEVER emailed alone.
  if (isRss && !RSS_SPECULATION_RE.test(text) && (matchedWaves.length > 0 || GLOBAL_LEAK_RE.test(text))) {
    return {
      keep: true,
      kind: 'new_leak',
      region: 'global',
      stores: [],
      matchedWaves,
      matchedBoardKeys,
      isHighValue,
      score: matchedWaves.length > 0 ? 55 : 40,
      reason: 'global wave leak (log only)'
    };
  }

  return {
    keep: false,
    kind: 'ignore',
    region: 'global',
    stores: [],
    matchedWaves,
    matchedBoardKeys,
    isHighValue,
    score: 0,
    reason: 'not AU sighting or relevant leak'
  };
}

export function dedupeKeyForItem(item) {
  const url = normalizeUrl(item?.url || item?.sourceUrl || '');
  if (url) return `url:${url}`;
  const title = String(item?.title || item?.sourceTitle || '').trim().toLowerCase();
  const wave = String(item?.wave || '').trim().toLowerCase();
  return `txt:${wave}|${title}`;
}

export function filterNewItems(items, seenMap, maxAgeDays = 14, nowMs = Date.now()) {
  const cutoffMs = nowMs - maxAgeDays * 86_400_000;
  const seen = seenMap || {};
  const batchKeys = new Set();
  const out = [];

  for (const item of items || []) {
    const key = dedupeKeyForItem(item);
    if (!key || key in seen || batchKeys.has(key)) continue;
    if (item.publishedAt) {
      const ts = Date.parse(item.publishedAt);
      if (Number.isFinite(ts) && ts < cutoffMs) continue;
    }
    batchKeys.add(key);
    out.push(item);
  }
  return out;
}

export function pruneSeenState(seenMap, maxAgeDays = 60, nowMs = Date.now()) {
  const cutoffMs = nowMs - maxAgeDays * 86_400_000;
  const out = {};
  for (const [key, iso] of Object.entries(seenMap || {})) {
    const ts = Date.parse(String(iso || ''));
    if (Number.isFinite(ts) && ts >= cutoffMs) {
      out[key] = iso;
    }
  }
  return out;
}

/**
 * @param {any} watchlist
 * @param {Array<any>} candidates
 * @param {string} todayIso
 * @param {Record<string, any>} [alertedWaves]
 * @param {boolean} [groundingEnabled]
 */
export function buildGeminiPrompt(watchlist, candidates, todayIso, alertedWaves = {}, groundingEnabled = false) {
  const comingSummary = (watchlist?.comingWaves || [])
    .slice(0, 16)
    .map((w) => `- key="${w.boardWaveKey}" | ${w.year} ${w.brand} ${w.line} ${w.caseOrMix}: ${(w.castings || []).slice(0, 3).join(', ')}`)
    .join('\n');

  const outSummary = (watchlist?.recentOutWaves || [])
    .slice(0, 6)
    .map((w) => `- ${w.waveKey} | ${w.year} ${w.brand} ${w.line} ${w.caseOrMix}`)
    .join('\n');

  const alertedKeys = Object.entries(alertedWaves || {})
    .slice(-30)
    .map(([k, v]) => `${k}(${(v?.stages || []).join(',')})`)
    .join(', ');

  const hasCandidates = (candidates || []).length > 0;
  const candidateLines = (candidates || [])
    .slice(0, 20)
    .map((c, idx) => {
      const tag = c.classification?.kind === 'au_sighting' ? `[${c.classification.region}]` : '[rss-context]';
      return `${idx + 1}. ${tag} (${c.source}${c.publishedAt ? `, ${c.publishedAt.slice(0, 10)}` : ''}) ${c.title} | ${c.url}`;
    })
    .join('\n');

  const taskNote = groundingEnabled
    ? [
        'Use Google Search right now to find recent (last 14 days) Australian retail shelf sightings of Hot Wheels and Matchbox at Kmart AU, Big W, Target AU, The Reject Shop, Coles, Woolworths, Toyworld, Toymate, and Costco AU. Search for:',
        '  1) Hot Wheels 2027 Mainline cases (Case D, E, F, G) found in Australia / Melbourne / Sydney / Brisbane / Perth (Reddit r/HotWheels, YouTube, collector blogs)',
        '  2) Hot Wheels Superstar Speeders, RacerVerse, Pop Culture (e.g. SS Georgie paper boat), Car Culture, and Silver Series Pantone Mix 2 spotted in Australian stores',
        '  3) Matchbox 2026/2027 Basics, Moving Parts, or Power Grabs / Super Chase found at Kmart AU, Big W, Coles, or Woolworths',
        'ONLY cite real URLs returned by Google Search — never guess or fabricate URLs. Always include 1-3 real recent Australian diecast retail/shelf-hunt posts in "recentAuProof" (even for already-out waves). Do NOT put already-out East Coast waves into "auSightings".'
      ].join('\n')
    : 'Evaluate ONLY the candidate items listed below. NEVER invent URLs — copy sourceUrl VERBATIM from a candidate item above.';

  const candidateBlock =
    !groundingEnabled || hasCandidates
      ? [
          '',
          'Candidate items (global RSS leaks MUST NOT be reported unless confirmed on AU retail shelves):',
          candidateLines || '(none)'
        ]
      : [];

  const jsonShape = groundingEnabled
    ? '{"checkedSummaryZh":"用1句简短中文总结本次联网搜到的澳洲最新货架实况（即使auSightings为空也要写）","recentAuProof":[{"title":"exact post or video title found via Google Search","url":"https://...","date":"YYYY-MM-DD"}],"auSightings":[{"waveKey":"hw-mainline-2027-e","matchedBoardWaveKey":"Hot Wheels|Mainline|2027|Case E","region":"perth"|"east_coast"|"au_general","wave":"2027 Case E","valueReason":"Mainline STH/TH","stores":["Kmart"],"summaryZh":"简短中文说明","sourceTitle":"exact title","sourceUrl":"https://...","publishedDate":"YYYY-MM-DD","confidence":"high"|"medium"}]}'
    : '{"checkedSummaryZh":"用1句简短中文总结本次筛选结果","auSightings":[{"waveKey":"hw-mainline-2027-e","matchedBoardWaveKey":"Hot Wheels|Mainline|2027|Case E","region":"perth"|"east_coast"|"au_general","wave":"2027 Case E","valueReason":"Mainline STH/TH","stores":["Kmart"],"summaryZh":"简短中文说明","sourceTitle":"exact title","sourceUrl":"https://...","publishedDate":"YYYY-MM-DD","confidence":"high"|"medium"}]}';

  return [
    `Today is ${todayIso}. You are a strict zero-spam Australian retail shelf watcher for Hot Wheels, Matchbox, and Tomica.`,
    'AU stores: Kmart AU, Big W, Target AU, The Reject Shop, Coles, Woolworths, Toyworld / Mr Toys, Toymate, Costco AU.',
    'AU regions: Perth/WA (highest priority), Melbourne/VIC, Sydney/NSW, Brisbane/QLD, Adelaide/SA.',
    taskNote,
    '',
    'Coming waves currently tracked on our site (set matchedBoardWaveKey ONLY to an EXACT key below when confirmed on AU pegs; otherwise null):',
    comingSummary || '(none)',
    '',
    'Waves ALREADY marked Out on our site (ONLY report these if newly spotted in Perth/WA; ignore East Coast repeats):',
    outSummary || '(none)',
    '',
    `Already-alerted wave keys (skip duplicate stages): ${alertedKeys || '(none)'}`,
    ...candidateBlock,
    '',
    'STRICT HIGH-VALUE AU-ONLY INCLUDE RULES:',
    '1. Confirmed Australian retail sightings (last 10-14 days, Reddit / YouTube / forums) of:',
    '   - Official Chases: Mainline STH/TH cases, Matchbox Super Chase, Car Culture 0/5, Monster Trucks Redline TH, Silver Series hidden chases (e.g. Pantone).',
    '   - Silver Series / Car Culture / Team Transport / 2-Pack featuring Metal Base, Ferrari, Porsche, GT-R/Skyline, Civic Type R, Holden, or viral Super Rigs / Track Fleet haulers.',
    '   - Hot Wheels Superstar Speeders, RacerVerse, Pop Culture, and globally famous movie/anime/cartoon collabs (e.g. SpongeBob, Disney/Mickey, Marvel, IT "SS Georgie" paper boat, Transformers, Back to the Future, iconic anime/movie releases).',
    '2. STRICTLY DROP:',
    '   - Ordinary Silver/Culture mixes with no chase, no metal base standout, and no major brand/IP (e.g. generic Sonic/Batman fillers).',
    '   - Global-only leaks or overseas pre-orders NOT yet spotted on Australian shelves.',
    '   - US-only Target/Walmart/Dollar Tree sightings, "when does it release?" questions, and wishlists.',
    '   - Vague store haul posts with no case or casting name.',
    '',
    'Return ONLY valid JSON (always include checkedSummaryZh even when auSightings is empty):',
    jsonShape
  ].join('\n');
}

export function parseGeminiResponse(rawText, groundingChunks = []) {
  const empty = { auSightings: [], checkedSummaryZh: '', recentAuProof: [] };
  const text = String(rawText || '').trim();
  if (!text) return empty;

  let jsonStr = text;
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) {
    jsonStr = fenced[1].trim();
  } else {
    const firstBrace = text.indexOf('{');
    const lastBrace = text.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      jsonStr = text.slice(firstBrace, lastBrace + 1);
    }
  }

  let parsed;
  try {
    parsed = JSON.parse(jsonStr);
  } catch {
    return empty;
  }
  if (!parsed || typeof parsed !== 'object') return empty;

  const groundingUrls = new Set(
    (Array.isArray(groundingChunks) ? groundingChunks : [])
      .map((c) => normalizeUrl(c?.web?.uri || c?.uri || ''))
      .filter(Boolean)
  );

  const auSightings = (Array.isArray(parsed.auSightings) ? parsed.auSightings : [])
    .filter((x) => x && typeof x === 'object' && String(x.wave || '').trim() && String(x.summaryZh || '').trim())
    .map((x) => {
      const wave = String(x.wave).trim().slice(0, 80);
      const region = VALID_REGIONS.has(x.region) ? x.region : 'au_general';
      const sourceUrl = normalizeUrl(x.sourceUrl || '');
      const rawKey = String(x.waveKey || '').trim();
      const waveKey = rawKey ? normalizeWaveKey(rawKey) : normalizeWaveKey(wave);
      const matchedBoardWaveKey =
        typeof x.matchedBoardWaveKey === 'string' && x.matchedBoardWaveKey.trim()
          ? x.matchedBoardWaveKey.trim()
          : null;
      return {
        waveKey,
        matchedBoardWaveKey,
        region,
        wave,
        valueReason: String(x.valueReason || '').trim().slice(0, 120),
        stores: Array.isArray(x.stores)
          ? x.stores.map((s) => String(s).trim()).filter(Boolean).slice(0, 5)
          : [],
        summaryZh: String(x.summaryZh).trim().slice(0, 220),
        sourceTitle: String(x.sourceTitle || wave).trim().slice(0, 140),
        sourceUrl,
        publishedDate: String(x.publishedDate || '').slice(0, 10),
        confidence: x.confidence === 'high' ? 'high' : 'medium',
        grounded: sourceUrl ? groundingUrls.has(sourceUrl) : false
      };
    });

  const checkedSummaryZh =
    typeof parsed.checkedSummaryZh === 'string' ? parsed.checkedSummaryZh.trim().slice(0, 240) : '';

  const recentAuProof = (Array.isArray(parsed.recentAuProof) ? parsed.recentAuProof : [])
    .map((x) => {
      if (!x || typeof x !== 'object') return null;
      const title = String(x.title || '').trim().slice(0, 140);
      const url = normalizeUrl(x.url || '');
      if (!title || !url) return null;
      return {
        title,
        url,
        date: String(x.date || '').trim().slice(0, 10)
      };
    })
    .filter(Boolean)
    .slice(0, 5);

  return { auSightings, checkedSummaryZh, recentAuProof };
}

/**
 * Extracts text, tool search queries, inline url_citation annotations, and usage
 * from a Gemini Interactions API (/v1beta/interactions) response.
 * @param {Record<string, any> | null | undefined} data
 * @returns {{ status: string, stepTypes: string[], text: string, webSearchQueries: string[], citations: Array<{ url: string, title: string }>, usage: Record<string, any> | null }}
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
          const url = normalizeUrl(ann.url || '');
          if (!url || citationSeen.has(url)) continue;
          citationSeen.add(url);
          citations.push({
            url,
            title: String(ann.title || '').trim().slice(0, 140)
          });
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
    usage: data?.usage && typeof data.usage === 'object' ? data.usage : null
  };
}

/**
 * Wave-level zero-spam gate: keeps only high-confidence AU sightings with valid URLs,
 * dedupes against repo-tracked alertedWaves, and suppresses East Coast repeats for waves
 * already marked "out" in diecast-board.json.
 * @param {Array<Record<string, any>>} auSightings
 * @param {Record<string, any>} alertedWaves
 * @param {{ outWaveKeys?: Set<string> }} watchlist
 */
export function filterAlertableSightings(auSightings, alertedWaves = {}, watchlist = {}) {
  const outKeys = watchlist?.outWaveKeys instanceof Set ? watchlist.outWaveKeys : new Set();
  const batchSeen = new Set();
  const kept = [];

  for (const s of auSightings || []) {
    if (!s || typeof s !== 'object') continue;
    if (!VALID_REGIONS.has(s.region)) continue;
    if (s.confidence !== 'high') continue;
    const sourceUrl = normalizeUrl(s.sourceUrl || '');
    if (!sourceUrl) continue;

    const waveKey = s.waveKey ? normalizeWaveKey(s.waveKey) : normalizeWaveKey(s.wave);
    if (!waveKey) continue;

    const stage = s.region === 'perth' ? 'perth' : 'east_coast';
    const existingStages = Array.isArray(alertedWaves?.[waveKey]?.stages)
      ? alertedWaves[waveKey].stages
      : [];

    if (existingStages.includes(stage)) continue;
    if (stage === 'east_coast' && existingStages.length > 0) continue;
    if (outKeys.has(waveKey) && stage !== 'perth') continue;

    const batchKey = `${waveKey}|${stage}`;
    if (batchSeen.has(batchKey)) continue;
    batchSeen.add(batchKey);

    kept.push({ ...s, waveKey, sourceUrl, stage });
  }

  return kept;
}

/**
 * Option B auto-promotion: flips matched "coming" items to "out" in a cloned board object.
 * Never invents new items or modifies already-out/archived items.
 * @param {Record<string, any>} boardJson
 * @param {Array<Record<string, any>>} alertableSightings
 * @param {string} todayIso
 * @returns {{ nextBoard: Record<string, any>, promotedItems: Array<{ id: string, boardWaveKey: string, castingName: string }>, promotedWaveKeys: string[], changed: boolean }}
 */
export function applyComingPromotions(boardJson, alertableSightings, todayIso) {
  const validComingKeys = new Set(buildWatchlist(boardJson).comingWaves.map((w) => w.boardWaveKey));
  const promoteKeys = new Set();

  for (const s of alertableSightings || []) {
    if (
      s &&
      s.confidence === 'high' &&
      normalizeUrl(s.sourceUrl || '') &&
      typeof s.matchedBoardWaveKey === 'string' &&
      validComingKeys.has(s.matchedBoardWaveKey)
    ) {
      promoteKeys.add(s.matchedBoardWaveKey);
    }
  }

  if (promoteKeys.size === 0) {
    return {
      nextBoard: boardJson,
      promotedItems: [],
      promotedWaveKeys: [],
      changed: false
    };
  }

  const nextBoard = structuredClone(boardJson);
  const promotedItems = [];

  for (const item of nextBoard.items || []) {
    const key = `${String(item.brand || '').trim()}|${String(item.line || '').trim()}|${Number(item.year) || 0}|${String(item.caseOrMix || '').trim()}`;
    if (item.auStatus === 'coming' && promoteKeys.has(key)) {
      item.auStatus = 'out';
      promotedItems.push({
        id: item.id,
        boardWaveKey: key,
        castingName: item.castingName
      });
    }
  }

  if (promotedItems.length > 0) {
    nextBoard.updatedAt = todayIso;
  }

  return {
    nextBoard,
    promotedItems,
    promotedWaveKeys: [...new Set(promotedItems.map((x) => x.boardWaveKey))],
    changed: promotedItems.length > 0
  };
}

export function validateBoardJson(boardJson, expectedItemCount) {
  if (!boardJson || typeof boardJson !== 'object') {
    throw new Error('Board JSON must be an object.');
  }
  if (boardJson.version !== 2) {
    throw new Error(`Unexpected board version: ${boardJson.version}`);
  }
  if (!Array.isArray(boardJson.items)) {
    throw new Error('Board JSON items must be an array.');
  }
  if (typeof expectedItemCount === 'number' && boardJson.items.length !== expectedItemCount) {
    throw new Error(`Board item count changed unexpectedly: ${boardJson.items.length} !== ${expectedItemCount}`);
  }
  for (const item of boardJson.items) {
    if (!VALID_AU_STATUSES.has(item?.auStatus)) {
      throw new Error(`Invalid auStatus for ${item?.id}: ${item?.auStatus}`);
    }
  }
  return true;
}

/**
 * @param {Record<string, any>} [alertedWaves]
 * @param {Array<Record<string, any>>} [sightings]
 * @param {string} [nowIso]
 * @returns {Record<string, { wave: string, firstSeenAt: string, lastSeenAt: string, stages: string[], lastSourceUrl: string }>}
 */
export function recordAlertedWaves(alertedWaves = {}, sightings = [], nowIso = new Date().toISOString()) {
  const next = structuredClone(alertedWaves || {});
  for (const s of sightings || []) {
    const waveKey = s.waveKey ? normalizeWaveKey(s.waveKey) : normalizeWaveKey(s.wave);
    if (!waveKey) continue;
    const stage = s.stage || (s.region === 'perth' ? 'perth' : 'east_coast');
    const prev = next[waveKey] || {
      wave: s.wave,
      firstSeenAt: nowIso,
      lastSeenAt: nowIso,
      stages: [],
      lastSourceUrl: s.sourceUrl || ''
    };
    const stages = Array.isArray(prev.stages) ? [...prev.stages] : [];
    if (!stages.includes(stage)) stages.push(stage);
    next[waveKey] = {
      wave: s.wave || prev.wave,
      firstSeenAt: prev.firstSeenAt || nowIso,
      lastSeenAt: nowIso,
      stages,
      lastSourceUrl: s.sourceUrl || prev.lastSourceUrl || ''
    };
  }
  return next;
}

function regionLabel(region) {
  if (region === 'perth') return '【珀斯本地已现身】';
  if (region === 'east_coast') return '【东岸已上架·珀斯预警】';
  return '【澳洲上架线索】';
}

/**
 * Generates a concise copy-paste Chinese instruction for Antigravity to follow up.
 * @param {Array<Record<string, any>>} uncuratedSightings
 * @param {Array<Record<string, any>>} promotedSightings
 */
export function buildAntigravityPrompt(uncuratedSightings = [], promotedSightings = []) {
  const lines = [];
  if (uncuratedSightings.length > 0) {
    const desc = uncuratedSightings
      .map((s) => {
        const where = [s.stores?.join('/'), s.region === 'perth' ? 'Perth' : s.region === 'east_coast' ? '东岸' : 'AU']
          .filter(Boolean)
          .join(' ');
        return `${s.wave}（${where}${s.sourceUrl ? `，${s.sourceUrl}` : ''}）`;
      })
      .join('、');
    lines.push(`澳洲已上架新批次：${desc}。请核实后补进 Diecast 看板（配准确卡片图、做曝光审计），并用 --ids 查闲鱼价后直接推 main。`);
  }
  if (promotedSightings.length > 0) {
    const waves = [...new Set(promotedSightings.map((s) => s.wave))].join('、');
    lines.push(`GitHub Actions 已自动将 ${waves} 标为 Out，请顺手用 --ids 补查它们的闲鱼参考价。`);
  }
  return lines.join('\n');
}

/**
 * @param {{
 *   dateIso: string,
 *   promotedSightings?: Array<Record<string, any>>,
 *   uncuratedSightings?: Array<Record<string, any>>,
 *   sourcesUsed?: string[],
 *   isTest?: boolean,
 *   comingCount?: number
 * }} params
 */
export function renderAlertEmail({
  dateIso,
  promotedSightings = [],
  uncuratedSightings = [],
  sourcesUsed = [],
  isTest = false,
  comingCount = 0
}) {
  const all = [...promotedSightings, ...uncuratedSightings];
  const hasPerth = all.some((x) => x.region === 'perth');
  const promotedCount = promotedSightings.length;
  const uncuratedCount = uncuratedSightings.length;

  let subject;
  if (isTest && all.length === 0) {
    subject = `[小车监控测试] ${dateIso} 零骚扰模式已就绪（当前盯防 ${comingCount} 批）`;
  } else if (hasPerth) {
    const first = all.find((x) => x.region === 'perth');
    subject = `[珀斯现身!] ${first.wave} 等 ${all.length} 条高价值小车批次`;
  } else if (promotedCount > 0 && uncuratedCount > 0) {
    subject = `[澳洲小车已自动上线] ${promotedSightings[0].wave} + ${uncuratedCount} 批新线索`;
  } else if (promotedCount > 0) {
    subject = `[已自动标为Out] ${promotedSightings[0].wave} 等 ${promotedCount} 批澳洲上架`;
  } else {
    subject = `[澳洲高价值新批次] ${uncuratedSightings[0].wave} 等 ${uncuratedCount} 条`;
  }

  const copyPrompt = buildAntigravityPrompt(uncuratedSightings, promotedSightings);

  const textLines = [
    `Diecast AU Release Watcher — ${dateIso}`,
    '看板地址: https://pricetracker-au.vercel.app/hunt',
    sourcesUsed.length > 0 ? `本次已检查信源: ${sourcesUsed.join(', ')}` : '',
    ''
  ].filter((l, i, arr) => l !== '' || arr[i - 1] !== '');

  if (isTest && all.length === 0) {
    textLines.push(
      `这是一封手动测试邮件：零骚扰模式已生效。平时只有检测到澳洲货架实锤的高价值新批次（或已收录批次首次到珀斯）才会发信；平时完全静默。当前正在盯防 ${comingCount} 批 coming 车款。`
    );
  }

  if (promotedCount > 0) {
    textLines.push('=== ✅ 已自动更新上线到 /hunt（Coming → Out） ===');
    for (const s of promotedSightings) {
      const storePart = s.stores?.length ? ` @ ${s.stores.join(', ')}` : '';
      textLines.push(`${regionLabel(s.region)} ${s.wave}${storePart}`);
      textLines.push(`  ${s.summaryZh}`);
      if (s.valueReason) textLines.push(`  看点: ${s.valueReason}`);
      if (s.sourceUrl) textLines.push(`  来源: ${s.sourceTitle} -> ${s.sourceUrl}`);
      textLines.push('');
    }
  }

  if (uncuratedCount > 0) {
    textLines.push('=== 🆕 发现未收录的高价值澳洲新批次（建议更新看板） ===');
    for (const s of uncuratedSightings) {
      const storePart = s.stores?.length ? ` @ ${s.stores.join(', ')}` : '';
      textLines.push(`${regionLabel(s.region)} ${s.wave}${storePart}`);
      textLines.push(`  ${s.summaryZh}`);
      if (s.valueReason) textLines.push(`  看点: ${s.valueReason}`);
      if (s.sourceUrl) textLines.push(`  来源: ${s.sourceTitle} -> ${s.sourceUrl}`);
      textLines.push('');
    }
  }

  if (copyPrompt) {
    textLines.push('=== 📋 一键复制给 Antigravity 的更新指令 ===');
    textLines.push(copyPrompt);
  }

  const renderCard = (s) => {
    const badge = escapeHtml(regionLabel(s.region));
    const badgeColor = s.region === 'perth' ? '#b91c1c' : s.region === 'east_coast' ? '#1d4ed8' : '#475569';
    const stores = s.stores?.length ? ` · ${escapeHtml(s.stores.join(', '))}` : '';
    const date = s.publishedDate ? ` <span style="color:#64748b;font-size:12px;">(${escapeHtml(s.publishedDate)})</span>` : '';
    const reason = s.valueReason
      ? `<div style="margin-top:3px;font-size:12px;color:#475569;">看点：${escapeHtml(s.valueReason)}</div>`
      : '';
    const link = s.sourceUrl
      ? `<div style="margin-top:4px;font-size:12px;"><a href="${escapeHtml(s.sourceUrl)}" style="color:#2563eb;">${escapeHtml(s.sourceTitle || s.sourceUrl)}</a></div>`
      : '';
    return `<li style="margin:10px 0;padding:10px 12px;border:1px solid #e2e8f0;border-radius:8px;list-style:none;">
      <div><strong style="color:${badgeColor};">${badge}</strong> <strong>${escapeHtml(s.wave)}</strong>${stores}${date}</div>
      <div style="margin-top:4px;color:#1e293b;">${escapeHtml(s.summaryZh)}</div>
      ${reason}
      ${link}
    </li>`;
  };

  const htmlSections = [];
  if (isTest && all.length === 0) {
    htmlSections.push(
      `<p style="margin:12px 0;padding:10px 12px;background:#f1f5f9;border-radius:8px;color:#334155;">这是一封手动测试邮件：<strong>零骚扰模式已生效</strong>。平时只有检测到澳洲货架实锤的高价值新批次（或已收录批次首次现身珀斯）才会发信；平时完全静默。当前正在盯防 <strong>${comingCount}</strong> 批 <code>coming</code> 车款。</p>`
    );
  }
  if (promotedCount > 0) {
    htmlSections.push(
      `<h3 style="margin:16px 0 8px;font-size:15px;color:#15803d;">✅ 已自动更新上线到 /hunt（Coming → Out，${promotedCount}）</h3><ul style="padding:0;margin:0;">${promotedSightings.map(renderCard).join('')}</ul>`
    );
  }
  if (uncuratedCount > 0) {
    htmlSections.push(
      `<h3 style="margin:16px 0 8px;font-size:15px;">🆕 发现未收录的高价值澳洲新批次（${uncuratedCount}）</h3><ul style="padding:0;margin:0;">${uncuratedSightings.map(renderCard).join('')}</ul>`
    );
  }
  if (copyPrompt) {
    htmlSections.push(
      `<div style="margin:18px 0 4px;padding:12px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;">
        <div style="font-size:13px;font-weight:600;margin-bottom:6px;color:#0f172a;">📋 一键复制给 Antigravity 的更新指令</div>
        <div style="font-size:13px;white-space:pre-line;color:#334155;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">${escapeHtml(copyPrompt)}</div>
      </div>`
    );
  }

  const html = `<!doctype html>
<html lang="zh-CN"><body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:640px;margin:0 auto;padding:16px;color:#0f172a;line-height:1.5;">
  <h2 style="margin:0 0 6px;font-size:18px;">澳洲小车高价值批次提醒 · ${escapeHtml(dateIso)}</h2>
  <p style="margin:0 0 12px;font-size:13px;color:#64748b;">
    <a href="https://pricetracker-au.vercel.app/hunt" style="color:#2563eb;">打开 Diecast Hunt Board (/hunt)</a>
    ${sourcesUsed.length > 0 ? ` · 本次信源: ${escapeHtml(sourcesUsed.join(', '))}` : ''}
  </p>
  ${htmlSections.join('\n')}
</body></html>`;

  return {
    subject,
    html,
    text: textLines.join('\n')
  };
}

const GEMINI_RATES_PER_M = {
  'gemini-3.5-flash-lite': { input: 0.30, output: 2.50 },
  'gemini-3.1-flash-lite': { input: 0.25, output: 1.50 },
  'gemini-3.8-flash': { input: 1.50, output: 7.50 },
  'gemini-3.5-flash': { input: 1.50, output: 7.50 }
};

/**
 * Estimates token cost in USD using published Tier 1 rates (conservative post-Jan-1 rates for Flash).
 * Search grounding queries are reported separately (5,000/mo free on Gemini 3+ paid tier).
 * @param {string} model
 * @param {Record<string, any> | null | undefined} usageMetadata
 * @returns {{ inputTokens: number, outputTokens: number, thoughtTokens: number, totalTokens: number, estTokenUsd: number }}
 */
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
 * @param {{
 *   dateIso: string,
 *   promotedSightings?: Array<Record<string, any>>,
 *   uncuratedSightings?: Array<Record<string, any>>,
 *   rssLeaksLogOnly?: Array<Record<string, any>>,
 *   stats: Record<string, any>,
 *   emailStatus: string
 * }} params
 */
export function renderStepSummary({
  dateIso,
  promotedSightings = [],
  uncuratedSightings = [],
  rssLeaksLogOnly = [],
  stats,
  emailStatus
}) {
  const lines = [
    `### Diecast AU Release Watcher V2.1 (${dateIso})`,
    '',
    `- Coming waves watched: **${stats.comingWaves}** (plus **${stats.recentOutWaves}** recent released waves for Perth arrival)`,
    `- RSS fetched: **${stats.rssFetched}** | Google News AU search: **${stats.searchFetched ?? 0}** | Reddit OAuth: **${stats.redditFetched}** | AU candidates: **${stats.candidates}**`,
    `- Reddit OAuth: \`${stats.redditStatus}\` | Gemini Filter: \`${stats.geminiStatus}\` | Email: \`${emailStatus}\``,
    `- Auto-promoted (\`coming\` → \`out\`): **${promotedSightings.length}** | New uncurated AU high-value waves: **${uncuratedSightings.length}**`
  ];

  if (stats.geminiUsage) {
    const u = stats.geminiUsage;
    const queryCount = Number(stats.geminiSearchQueries ?? 0);
    const chunkCount = Number(stats.geminiGroundingChunks ?? 0);
    lines.push(
      `- Gemini usage: **in=${u.inputTokens}, out=${u.outputTokens}, thoughts=${u.thoughtTokens}** | Search queries: **${queryCount}** (grounding chunks: **${chunkCount}**) | Est. token cost: **~\$${u.estTokenUsd.toFixed(6)} USD**`
    );
  }
  if (stats.geminiSummaryZh) {
    lines.push(`- Gemini search note: ${stats.geminiSummaryZh}`);
  }
  if (Array.isArray(stats.geminiRecentAuProof) && stats.geminiRecentAuProof.length > 0) {
    const proofLinks = stats.geminiRecentAuProof
      .slice(0, 3)
      .map((p) => `[${p.title}](${p.url})${p.date ? ` (${p.date})` : ''}`)
      .join(' · ');
    lines.push(`- Live AU search proof: ${proofLinks}`);
  }
  lines.push('');

  if (promotedSightings.length > 0) {
    lines.push('#### Auto-promoted on `/hunt` (`coming` → `out`)', '');
    for (const s of promotedSightings) {
      const store = s.stores?.length ? ` (${s.stores.join(', ')})` : '';
      lines.push(`- ${regionLabel(s.region)} **${s.wave}**${store}: ${s.summaryZh}${s.sourceUrl ? ` ([link](${s.sourceUrl}))` : ''}`);
    }
    lines.push('');
  }

  if (uncuratedSightings.length > 0) {
    lines.push('#### Uncurated High-Value AU Sightings', '');
    for (const s of uncuratedSightings) {
      const store = s.stores?.length ? ` (${s.stores.join(', ')})` : '';
      lines.push(`- ${regionLabel(s.region)} **${s.wave}**${store}: ${s.summaryZh}${s.sourceUrl ? ` ([link](${s.sourceUrl}))` : ''}`);
    }
    lines.push('');
  }

  if (rssLeaksLogOnly.length > 0) {
    lines.push(`#### Global RSS Context (log only — never triggers email, ${rssLeaksLogOnly.length} shown)`, '');
    for (const l of rssLeaksLogOnly.slice(0, 8)) {
      lines.push(`- ${l.title}${l.url ? ` ([link](${l.url}))` : ''}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}
