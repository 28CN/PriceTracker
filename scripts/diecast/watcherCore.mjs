// Pure helper functions for the Diecast AU Release Watcher.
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

const DIECAST_BRAND_RE = /\b(?:hot\s*wheels|hotwheels|matchbox|tomica|diecast|sth|super\s*treasure|treasure\s*hunt|super\s*chase|pantone|car\s*culture|silver\s*series|team\s*transport|moving\s*parts|power\s*grabs|monster\s*trucks?)\b/i;

const GLOBAL_LEAK_RE =
  /\b(?:202[67]\s*(?:case|mix|wave)|case\s*[d-q]|mix\s*[1-9]|pantone|super\s*(?:t-?hunt|treasure\s*hunt|chase)|sth|silver\s*series|car\s*culture|monster\s*trucks?\s*(?:th|treasure)|moving\s*parts|power\s*grabs|team\s*transport|boulevard)\b/i;

const RSS_SPECULATION_RE = /\b(?:wish\s*list|wishlist|dream\s*case|poll|voting|vote|オブ・ザ・イヤー|投票)\b/i;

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

export function buildWatchlist(boardJson) {
  const items = Array.isArray(boardJson?.items) ? boardJson.items : [];
  const comingMap = new Map();
  const outByGroup = new Map();

  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const brand = String(item.brand || '').trim();
    const line = String(item.line || '').trim();
    const year = Number(item.year) || 0;
    const caseOrMix = String(item.caseOrMix || '').trim();
    const castingName = String(item.castingName || '').trim();
    const key = `${brand}|${line}|${year}|${caseOrMix}`;
    if (!caseOrMix || !year) continue;

    if (item.auStatus === 'coming') {
      if (!comingMap.has(key)) {
        comingMap.set(key, {
          key,
          brand,
          line,
          year,
          caseOrMix,
          caseOrder: Number(item.caseOrder) || 0,
          castings: [],
          keywords: buildWaveKeywords(year, caseOrMix, line, castingName)
        });
      }
      const entry = comingMap.get(key);
      if (castingName && !entry.castings.includes(castingName)) {
        entry.castings.push(castingName);
        for (const kw of buildWaveKeywords(year, caseOrMix, line, castingName)) {
          if (!entry.keywords.includes(kw)) entry.keywords.push(kw);
        }
      }
    } else if (item.auStatus === 'out') {
      const groupKey = `${brand}|${line}`;
      if (!outByGroup.has(groupKey)) outByGroup.set(groupKey, []);
      outByGroup.get(groupKey).push({
        key,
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
    for (const w of list) uniq.set(w.key, w);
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

  return { comingWaves, recentOutWaves };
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

export function parseRssFeed(xmlText, sourceName) {
  const xml = String(xmlText || '');
  const items = [];

  // RSS 2.0 <item>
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
        kindHint: 'rss',
        title,
        url,
        publishedAt: Number.isFinite(parsedDate) ? new Date(parsedDate).toISOString() : null,
        snippet: desc.slice(0, 280)
      });
    }
    return items;
  }

  // Atom <entry>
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
      kindHint: 'rss',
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
  const allWaves = [...(watchlist?.comingWaves || []), ...(watchlist?.recentOutWaves || [])];
  for (const w of allWaves) {
    const caseMatch = w.caseOrMix.match(/^Case\s+([A-Z])$/i);
    if (caseMatch) {
      const letter = caseMatch[1].toUpperCase();
      const re = new RegExp(`\\b(?:${w.year}\\s*${letter}\\s*case|${w.year}\\s*case\\s*${letter}|${String(w.year).slice(2)}${letter})\\b`, 'i');
      if (re.test(text)) {
        matched.push(`${w.year} ${w.line} ${w.caseOrMix}`.trim());
        continue;
      }
    }
    if (/pantone/i.test(w.caseOrMix) && /pantone/i.test(lower)) {
      const mixNum = (w.caseOrMix.match(/(\d+)/) || [])[1];
      if (!mixNum || new RegExp(`pantone[\\s\\w-]{0,16}mix\\s*${mixNum}|mix\\s*${mixNum}[\\s\\w-]{0,16}pantone`, 'i').test(text)) {
        matched.push(`${w.year} ${w.caseOrMix}`);
        continue;
      }
    }
    for (const c of w.castings || []) {
      const clean = c.replace(/['"]/g, '').toLowerCase().trim();
      if (clean.length >= 10 && lower.includes(clean)) {
        matched.push(`${w.year} ${w.line} ${w.caseOrMix} (${c})`.trim());
        break;
      }
    }
  }
  return [...new Set(matched)];
}

export function classifySignal(post, watchlist) {
  const title = String(post?.title || '');
  const snippet = String(post?.snippet || '');
  const text = `${title} ${snippet}`.trim();
  const isRss = post?.kindHint === 'rss';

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
    /r\/(?:hotwheels|matchbox)/i.test(String(post?.source || ''));

  const hasStrongAuSignal = unambiguousStores.length > 0 || hasPerthCity || hasEastCoast || hasAuGeneral;
  const matchedWaves = matchWaves(text, watchlist);

  if (!hasDiecastContext) {
    return {
      keep: false,
      kind: 'ignore',
      region: 'global',
      stores: [],
      matchedWaves,
      score: 0,
      reason: 'no diecast context'
    };
  }

  // Reject clear US-only retail posts unless an unambiguous AU retailer/city is also present.
  if (hasUsOnly && !hasStrongAuSignal) {
    return {
      keep: false,
      kind: 'ignore',
      region: 'global',
      stores: [],
      matchedWaves,
      score: 0,
      reason: 'US-only store/state signal'
    };
  }

  // Reject ambiguous "Target" / "Costco" with no AU indicator.
  if (!hasStrongAuSignal && !hasWaToken && ambiguousStores.length > 0 && !isRss) {
    return {
      keep: false,
      kind: 'ignore',
      region: 'global',
      stores: [],
      matchedWaves,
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
    return {
      keep: true,
      kind: 'au_sighting',
      region,
      stores,
      matchedWaves,
      score,
      reason: `AU sighting (${region})`
    };
  }

  if (isRss && !RSS_SPECULATION_RE.test(text) && (matchedWaves.length > 0 || GLOBAL_LEAK_RE.test(text))) {
    return {
      keep: true,
      kind: 'new_leak',
      region: 'global',
      stores: [],
      matchedWaves,
      score: matchedWaves.length > 0 ? 55 : 40,
      reason: 'global wave leak'
    };
  }

  return {
    keep: false,
    kind: 'ignore',
    region: 'global',
    stores: [],
    matchedWaves,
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

export function buildGeminiPrompt(watchlist, candidates, todayIso) {
  const comingSummary = (watchlist?.comingWaves || [])
    .slice(0, 14)
    .map((w) => `- ${w.year} ${w.brand} ${w.line} ${w.caseOrMix}: ${(w.castings || []).slice(0, 3).join(', ')}`)
    .join('\n');

  const outSummary = (watchlist?.recentOutWaves || [])
    .slice(0, 6)
    .map((w) => `- ${w.year} ${w.brand} ${w.line} ${w.caseOrMix}`)
    .join('\n');

  const candidateLines = (candidates || [])
    .slice(0, 20)
    .map((c, idx) => {
      const tag = c.classification?.kind === 'au_sighting' ? `[${c.classification.region}]` : '[leak]';
      return `${idx + 1}. ${tag} (${c.source}${c.publishedAt ? `, ${c.publishedAt.slice(0, 10)}` : ''}) ${c.title} | ${c.url}`;
    })
    .join('\n');

  return [
    `Today is ${todayIso}. You are monitoring Australian retail peg sightings for Hot Wheels, Matchbox, and Tomica diecast waves.`,
    'Target AU stores: Kmart AU, Big W, Target AU, The Reject Shop, Coles, Woolworths, Toyworld / Mr Toys, Toymate, Costco AU.',
    'Target AU regions: Perth/WA (highest priority), Melbourne/VIC, Sydney/NSW, Brisbane/QLD, Adelaide/SA.',
    '',
    'Coming waves to watch:',
    comingSummary || '(none)',
    '',
    'Recently released waves (still watch for Perth arrival):',
    outSummary || '(none)',
    '',
    'Candidate items from RSS/Reddit (verify and deduplicate):',
    candidateLines || '(none)',
    '',
    'Tasks:',
    '1. Use Google Search to check recent (last 10-14 days) Australian collector sightings on Reddit, YouTube, or public forums for the coming waves above (or Perth arrival of recent waves).',
    '2. Verify the candidate items above. STRICTLY DROP US-only Target/Walmart/Dollar Tree sightings, "when does it release?" questions, wishlists, and non-AU posts.',
    '3. Return ONLY valid JSON matching this schema (empty arrays if nothing confirmed):',
    '{"auSightings":[{"region":"perth"|"east_coast"|"au_general","wave":"2027 Case D","stores":["Kmart"],"summaryZh":"简短中文说明","sourceTitle":"exact title","sourceUrl":"https://...","publishedDate":"YYYY-MM-DD","confidence":"high"|"medium"}],"newLeaks":[{"wave":"2027 Case E","summaryZh":"简短中文说明","sourceTitle":"exact title","sourceUrl":"https://...","publishedDate":"YYYY-MM-DD"}]}'
  ].join('\n');
}

export function parseGeminiResponse(rawText, groundingChunks = []) {
  const empty = { auSightings: [], newLeaks: [] };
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

  const validRegions = new Set(['perth', 'east_coast', 'au_general']);
  const groundingUrls = new Set(
    (Array.isArray(groundingChunks) ? groundingChunks : [])
      .map((c) => normalizeUrl(c?.web?.uri || c?.uri || ''))
      .filter(Boolean)
  );

  const auSightings = (Array.isArray(parsed.auSightings) ? parsed.auSightings : [])
    .filter((x) => x && typeof x === 'object' && String(x.wave || '').trim() && String(x.summaryZh || '').trim())
    .map((x) => {
      const region = validRegions.has(x.region) ? x.region : 'au_general';
      const sourceUrl = normalizeUrl(x.sourceUrl || '');
      return {
        region,
        wave: String(x.wave).trim().slice(0, 80),
        stores: Array.isArray(x.stores)
          ? x.stores.map((s) => String(s).trim()).filter(Boolean).slice(0, 5)
          : [],
        summaryZh: String(x.summaryZh).trim().slice(0, 220),
        sourceTitle: String(x.sourceTitle || x.wave).trim().slice(0, 140),
        sourceUrl,
        publishedDate: String(x.publishedDate || '').slice(0, 10),
        confidence: x.confidence === 'high' ? 'high' : 'medium',
        grounded: sourceUrl ? groundingUrls.has(sourceUrl) : false
      };
    });

  const newLeaks = (Array.isArray(parsed.newLeaks) ? parsed.newLeaks : [])
    .filter((x) => x && typeof x === 'object' && String(x.wave || '').trim() && String(x.summaryZh || '').trim())
    .map((x) => ({
      wave: String(x.wave).trim().slice(0, 80),
      summaryZh: String(x.summaryZh).trim().slice(0, 220),
      sourceTitle: String(x.sourceTitle || x.wave).trim().slice(0, 140),
      sourceUrl: normalizeUrl(x.sourceUrl || ''),
      publishedDate: String(x.publishedDate || '').slice(0, 10)
    }));

  return { auSightings, newLeaks };
}

function regionLabel(region) {
  if (region === 'perth') return '【珀斯本地已现身】';
  if (region === 'east_coast') return '【东岸已上架·珀斯预警】';
  return '【澳洲上架线索】';
}

/**
 * @param {{
 *   dateIso: string,
 *   auSightings: Array<Record<string, any>>,
 *   newLeaks: Array<Record<string, any>>,
 *   sourcesUsed?: string[],
 *   isTest?: boolean
 * }} params
 */
export function renderAlertEmail({ dateIso, auSightings, newLeaks, sourcesUsed = [], isTest = false }) {
  const auCount = (auSightings || []).length;
  const leakCount = (newLeaks || []).length;

  let subject;
  if (isTest && auCount === 0 && leakCount === 0) {
    subject = `[小车监控测试] ${dateIso} 链路正常（暂无新澳洲批次线索）`;
  } else if (auSightings.some((x) => x.region === 'perth')) {
    subject = `[珀斯现身!] ${auSightings.filter((x) => x.region === 'perth')[0].wave} 等 ${auCount} 条小车线索`;
  } else if (auCount > 0) {
    subject = `[澳洲小车上架] ${auSightings[0].wave} 等 ${auCount} 条新线索`;
  } else {
    subject = `[小车情报] ${leakCount} 条新批次/配比更新 (${dateIso})`;
  }

  const textLines = [
    `Diecast AU Release Watcher — ${dateIso}`,
    `看板地址: https://pricetracker-au.vercel.app/hunt`,
    sourcesUsed.length > 0 ? `本次已检查信源: ${sourcesUsed.join(', ')}` : '',
    ''
  ].filter((l, i, arr) => l !== '' || arr[i - 1] !== '');

  if (isTest && auCount === 0 && leakCount === 0) {
    textLines.push('这是一封测试/状态邮件：定时任务和 Resend 发信链路已打通，本次未发现新的澳洲上架线索。');
  }

  if (auCount > 0) {
    textLines.push('=== 澳洲货架线索 ===');
    for (const s of auSightings) {
      const storePart = s.stores?.length ? ` @ ${s.stores.join(', ')}` : '';
      textLines.push(`${regionLabel(s.region)} ${s.wave}${storePart}`);
      textLines.push(`  ${s.summaryZh}`);
      if (s.sourceUrl) textLines.push(`  来源: ${s.sourceTitle} -> ${s.sourceUrl}`);
      textLines.push('');
    }
  }

  if (leakCount > 0) {
    textLines.push('=== 海外新批次情报 ===');
    for (const l of newLeaks) {
      textLines.push(`【海外新批次情报】 ${l.wave}`);
      textLines.push(`  ${l.summaryZh}`);
      if (l.sourceUrl) textLines.push(`  来源: ${l.sourceTitle} -> ${l.sourceUrl}`);
      textLines.push('');
    }
  }

  const htmlSections = [];
  if (isTest && auCount === 0 && leakCount === 0) {
    htmlSections.push(
      '<p style="margin:12px 0;color:#334155;">这是一封测试/状态邮件：定时任务和 Resend 发信链路已打通，本次未发现新的澳洲上架线索。</p>'
    );
  }

  if (auCount > 0) {
    const rows = auSightings
      .map((s) => {
        const badge = escapeHtml(regionLabel(s.region));
        const badgeColor = s.region === 'perth' ? '#b91c1c' : s.region === 'east_coast' ? '#1d4ed8' : '#475569';
        const stores = s.stores?.length ? ` · ${escapeHtml(s.stores.join(', '))}` : '';
        const date = s.publishedDate ? ` <span style="color:#64748b;font-size:12px;">(${escapeHtml(s.publishedDate)})</span>` : '';
        const link = s.sourceUrl
          ? `<div style="margin-top:4px;font-size:12px;"><a href="${escapeHtml(s.sourceUrl)}" style="color:#2563eb;">${escapeHtml(s.sourceTitle || s.sourceUrl)}</a></div>`
          : '';
        return `<li style="margin:10px 0;padding:10px 12px;border:1px solid #e2e8f0;border-radius:8px;list-style:none;">
          <div><strong style="color:${badgeColor};">${badge}</strong> <strong>${escapeHtml(s.wave)}</strong>${stores}${date}</div>
          <div style="margin-top:4px;color:#1e293b;">${escapeHtml(s.summaryZh)}</div>
          ${link}
        </li>`;
      })
      .join('');
    htmlSections.push(`<h3 style="margin:16px 0 8px;font-size:15px;">澳洲货架线索 (${auCount})</h3><ul style="padding:0;margin:0;">${rows}</ul>`);
  }

  if (leakCount > 0) {
    const rows = newLeaks
      .map((l) => {
        const date = l.publishedDate ? ` <span style="color:#64748b;font-size:12px;">(${escapeHtml(l.publishedDate)})</span>` : '';
        const link = l.sourceUrl
          ? `<div style="margin-top:4px;font-size:12px;"><a href="${escapeHtml(l.sourceUrl)}" style="color:#2563eb;">${escapeHtml(l.sourceTitle || l.sourceUrl)}</a></div>`
          : '';
        return `<li style="margin:8px 0;padding:8px 12px;border:1px solid #e2e8f0;border-radius:8px;list-style:none;">
          <div><strong style="color:#475569;">【海外新批次情报】</strong> <strong>${escapeHtml(l.wave)}</strong>${date}</div>
          <div style="margin-top:4px;color:#1e293b;">${escapeHtml(l.summaryZh)}</div>
          ${link}
        </li>`;
      })
      .join('');
    htmlSections.push(`<h3 style="margin:16px 0 8px;font-size:15px;">海外新批次情报 (${leakCount})</h3><ul style="padding:0;margin:0;">${rows}</ul>`);
  }

  const html = `<!doctype html>
<html lang="zh-CN"><body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:640px;margin:0 auto;padding:16px;color:#0f172a;line-height:1.5;">
  <h2 style="margin:0 0 6px;font-size:18px;">澳洲小车批次监控 · ${escapeHtml(dateIso)}</h2>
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

export function renderStepSummary({ dateIso, auSightings, newLeaks, stats, emailStatus }) {
  const lines = [
    `### Diecast AU Release Watcher (${dateIso})`,
    '',
    `- Coming waves watched: **${stats.comingWaves}** (plus **${stats.recentOutWaves}** recent released waves)`,
    `- RSS fetched: **${stats.rssFetched}** | Reddit fetched: **${stats.redditFetched}** | Candidates after filter: **${stats.candidates}**`,
    `- Reddit OAuth: \`${stats.redditStatus}\` | Gemini Search: \`${stats.geminiStatus}\` | Email: \`${emailStatus}\``,
    `- Final new signals: **${auSightings.length}** AU sightings, **${newLeaks.length}** global leaks`,
    ''
  ];

  if (auSightings.length > 0) {
    lines.push('#### AU Sightings', '');
    for (const s of auSightings) {
      const store = s.stores?.length ? ` (${s.stores.join(', ')})` : '';
      lines.push(`- ${regionLabel(s.region)} **${s.wave}**${store}: ${s.summaryZh}${s.sourceUrl ? ` ([link](${s.sourceUrl}))` : ''}`);
    }
    lines.push('');
  }

  if (newLeaks.length > 0) {
    lines.push('#### New Leaks', '');
    for (const l of newLeaks) {
      lines.push(`- **${l.wave}**: ${l.summaryZh}${l.sourceUrl ? ` ([link](${l.sourceUrl}))` : ''}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}
