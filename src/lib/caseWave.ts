// Conservative Hot Wheels & Matchbox case / wave / series detection from product titles.
// Pure logic: returns null fields when unsure and never guesses from ambiguous tokens.

import { parseCarCount } from './collection';
import { parseUnitSize } from './unitPrice';

export type DiecastBrand = 'Hot Wheels' | 'Matchbox';
export type WaveKind = 'Wave' | 'Mix';
export type DiecastSeries =
  | 'Super Treasure Hunt'
  | 'Treasure Hunt'
  | 'Car Culture'
  | 'Team Transport'
  | 'Boulevard'
  | 'Pop Culture'
  | 'Moving Parts'
  | 'Collectors'
  | 'Premium'
  | 'Mainline'
  | 'Basic';

export type CaseWaveInfo = {
  brand: DiecastBrand | null;
  caseLetter: string | null;
  wave: number | null;
  waveKind: WaveKind | null;
  year: number | null;
  series: DiecastSeries | null;
  packCount: number | null;
};

export type CaseGroupKey = {
  key: string;
  label: string;
  year: number | null;
  caseLetter: string | null;
  wave: number | null;
  waveKind: WaveKind | null;
};

const EMPTY_INFO: CaseWaveInfo = {
  brand: null,
  caseLetter: null,
  wave: null,
  waveKind: null,
  year: null,
  series: null,
  packCount: null
};

const MAX_PACK_COUNT = 200;
const MAX_WAVE_NUMBER = 30;
const MIN_CONTEXT_YEAR = 2000;
const MIN_STANDALONE_YEAR = 2018;
const MAX_YEAR = 2035;

// Known Australian and international retailer suffixes stripped from the end of titles
// so shop names like "Big W", "Kmart", "Target", or "Zing Pop Culture" never pollute detection.
const SHOP_NAMES = [
  'coles(?:\\s+online)?',
  'woolworths(?:\\s+online)?',
  'kmart(?:\\s+australia)?',
  'big\\s*w',
  'target(?:\\s+australia)?',
  'chemist\\s+warehouse',
  'toymate(?:\\s+australia)?',
  'toyworld(?:\\s+australia)?',
  'mr\\s+toys(?:\\s+toyworld)?',
  'casey[\'\u2019]?s\\s+toys',
  'toy\\s+universe',
  'ozzie\\s+collectables',
  'hobbyco',
  'metro\\s+hobbies',
  'popcultcha',
  'zing(?:\\s+pop\\s+culture)?',
  'eb\\s+games(?:\\s+australia)?',
  'jb\\s+hi-?fi',
  'amazon(?:\\.com(?:\\.au)?)?',
  'ebay(?:\\s+australia)?',
  'bunnings(?:\\s+australia)?',
  'supercheap\\s+auto',
  'repco(?:\\s+australia)?',
  'autobarn',
  'priceline(?:\\s+pharmacy)?',
  'terry\\s+white(?:\\s+chemmart)?',
  '(?:the\\s+)?reject\\s+shop',
  'best\\s*&\\s*less',
  'myer',
  'david\\s+jones',
  'catch(?:\\.com\\.au)?',
  'costco(?:\\s+australia)?'
].join('|');

const TRAILING_SHOP_RE = new RegExp(
  `(?:\\s*[|\\u2013\\u2014-]\\s*|\\s+@\\s+)(?:(?:buy|shop)\\s+(?:online\\s+)?(?:at|from)\\s+)?(?:${SHOP_NAMES})\\s*$`,
  'i'
);

const HOT_WHEELS_RE = /\bhot\s*-?\s*wheels\b/i;
const MATCHBOX_RE = /\bmatch\s*-?\s*box\b/i;

// Mattel skips I and O in case codes to avoid confusion with 1 and 0.
const CASE_AFTER_RE = /\bcase\s*(?:[:#-]\s*)?([a-hj-np-z])\b/gi;
const CASE_BEFORE_RE = /(?:^|[\s(\[/,·|\u2013\u2014-])([a-hj-np-z])(?:\s*-\s*|\s+)case\b/gi;

const CASE_CONTAINER_BEFORE_RE =
  /\b(?:in|just\s+in|phone|mobile|iphone|samsung|galaxy|pixel|ipad|tablet|laptop|macbook|pencil|carry|carrying|display|storage|protective|protector|travel|hard|hardtop|soft|silicone|clear|leather|wallet|charging|watch|glasses|sunglasses|switch|brief|suit|book|stair|pillow|show|guitar|camera|tool|vanity|beauty|makeup|cosmetic|jewellery|jewelry|lunch|cooler|drink|beer|wine|water)\s*$/i;

const CASE_LETTER_BEFORE_BLOCK_RE =
  /\b(?:in|with|for|of|as|inside|into|from|by|on|without|has|have|had|plus|includes|including|needs|need|want|wants|buy|get|gets|make|makes|uses|use|is|was|are|be|not|no|only|just|like|than|big|model|class|type|formula|usb|size|vitamin|grade|gen|group|part|option|tier|plan|phase|stage|level|iphone|galaxy|pixel|xbox|playstation|nintendo|switch|schedule|category|section|unit|zone|block|lot|row|bay|aisle)\s*$/i;

const LOWERCASE_A_CONTEXT_RE =
  /(?:\b20\d{2}|hot\s*-?\s*wheels|match\s*-?\s*box|mainline|basic|premium|car\s+culture|moving\s+parts|treasure\s+hunt|(?:mix|wave)\s*#?\s*\d{1,2})[\s(\[/,·|\u2013\u2014-]*$/i;

const CASE_AFTER_NOISE_RE =
  /^(?:'|-[a-z]|\s+(?:for|cover|protector|sleeve|holder|bag|study|studies|only|with|that|is|was|can|will|may)\b)/i;

const AMBIGUOUS_CASE_AFTER_RE = /^\s*[\/&]\s*[a-z]\b/i;
const AMBIGUOUS_CASE_BEFORE_RE = /\b[a-z]\s*[\/&]\s*$/i;

const WAVE_MIX_RE = /\b(wave|mix)\s*(?:#\s*|no\.?\s*|-\s*)?(\d{1,4})\b/gi;
const WAVE_UNIT_AFTER_RE =
  /^\s*-?\s*(?:pack|packs|pk|pc|pcs|piece|pieces|car|cars|vehicle|vehicles|count|ct|g|kg|mg|ml|l|oz|lb|%|box|boxes|bag|bags|tin|tins|can|cans|bottle|bottles)\b/i;
const AMBIGUOUS_WAVE_AFTER_RE = /^\s*(?:&|and)\s*\d+\b/i;

// Common car makes and iconic model names so vehicle model years (e.g. "2020 Ford Bronco")
// are not mistaken for release / case years.
const CAR_MAKE_AFTER_RE =
  /^\s+(?:ford|chevy|chevrolet|dodge|porsche|nissan|mazda|toyota|honda|bmw|mercedes|audi|ferrari|lamborghini|volkswagen|vw|subaru|mitsubishi|jeep|land\s+rover|jaguar|aston\s+martin|mclaren|bugatti|koenigsegg|pagani|pontiac|plymouth|buick|cadillac|oldsmobile|chrysler|gmc|ram|tesla|rivian|volvo|saab|fiat|alfa\s+romeo|lancia|maserati|bentley|rolls-?royce|mini|datsun|acura|lexus|infiniti|hyundai|kia|holden|hsv|corvette|mustang|camaro|civic|skyline|supra|charger|challenger|bronco|wrangler|defender|beetle|golf|gt-?r)\b/i;

const YEAR_WITH_CONTEXT_BEFORE_RE =
  /\b(?:hot\s*-?\s*wheels|match\s*-?\s*box|case|wave|mix|mainline|basic|premium|car\s+culture|moving\s+parts|treasure\s+hunt|team\s+transport|boulevard|pop\s+culture|collectors|assortment|series|release)\s*[:#-]*\s*$/i;

const YEAR_WITH_CONTEXT_AFTER_RE =
  /^\s*(?:[:#-]\s*)?(?:hot\s*-?\s*wheels|match\s*-?\s*box|case\b|[a-hj-np-z](?:\s*-\s*|\s+)case\b|wave\b|mix\b|mainline\b|basic\b|premium\b|car\s+culture\b|moving\s+parts\b|treasure\s+hunt\b|super\s+treasure\s+hunt\b|team\s+transport\b|boulevard\b|pop\s+culture\b|collectors\b|assortment\b|series\b)/i;

const YEAR_RE = /(?<![:/.\d#])((?:19|20)\d{2})(?![:/.\da-z])/gi;

/** Strip trailing retailer names and trademark/noise characters without truncating long titles. */
export function cleanTitleForCaseWave(raw: string): string {
  if (!raw) return '';
  let text = raw
    .replace(/[\u2122\u00ae*]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Strip up to two trailing shop segments (e.g. "Title | Big W - Online" or "Title - Kmart Australia").
  for (let i = 0; i < 2; i += 1) {
    const next = text.replace(TRAILING_SHOP_RE, '').trim();
    if (next === text) break;
    text = next;
  }

  return text.replace(/[\s|–—-]+$/, '').trim();
}

function detectBrand(text: string): DiecastBrand | null {
  const isHw = HOT_WHEELS_RE.test(text);
  const isMb = MATCHBOX_RE.test(text);
  // Conservative: if both brands are named (e.g. "Storage Case for Hot Wheels and Matchbox"), return null.
  if (isHw && isMb) return null;
  if (isHw) return 'Hot Wheels';
  if (isMb) return 'Matchbox';
  return null;
}

function detectCaseLetter(text: string): string | null {
  // 1. Explicit "Case A", "Case: B", "Case #J", "Case-M"
  for (const match of text.matchAll(CASE_AFTER_RE)) {
    const idx = match.index ?? 0;
    const before = text.slice(0, idx);
    const after = text.slice(idx + match[0].length);

    if (CASE_CONTAINER_BEFORE_RE.test(before)) continue;
    if (AMBIGUOUS_CASE_AFTER_RE.test(after)) return null;
    if (CASE_AFTER_NOISE_RE.test(after)) continue;

    return match[1].toUpperCase();
  }

  // 2. Prefix form: "A Case", "2026 A Case", "C-Case", "H Case"
  for (const match of text.matchAll(CASE_BEFORE_RE)) {
    const fullMatch = match[0];
    const letterRaw = match[1];
    const matchStart = match.index ?? 0;
    const letterOffset = fullMatch.indexOf(letterRaw);
    const letterIdx = matchStart + (letterOffset >= 0 ? letterOffset : 0);
    const before = text.slice(0, letterIdx);
    const after = text.slice(matchStart + fullMatch.length);

    if (AMBIGUOUS_CASE_BEFORE_RE.test(before)) return null;
    if (CASE_LETTER_BEFORE_BLOCK_RE.test(before)) continue;
    if (CASE_AFTER_NOISE_RE.test(after)) continue;

    // Guard against English indefinite article "a case" / "A Case of 72".
    if (letterRaw === 'a' && before.trim() !== '' && !LOWERCASE_A_CONTEXT_RE.test(before)) {
      continue;
    }
    if (
      letterRaw.toLowerCase() === 'a' &&
      /^\s+of\b/i.test(after) &&
      !LOWERCASE_A_CONTEXT_RE.test(before)
    ) {
      continue;
    }

    return letterRaw.toUpperCase();
  }

  return null;
}

function detectWave(text: string): { wave: number | null; waveKind: WaveKind | null } {
  for (const match of text.matchAll(WAVE_MIX_RE)) {
    const rawNum = match[2];
    const num = Number.parseInt(rawNum, 10);
    // Skip years like "Mix 2025" in "Mix 2025 Mix 6" and unrealistic numbers.
    if (rawNum.length > 2 || !Number.isInteger(num) || num < 1 || num > MAX_WAVE_NUMBER) {
      continue;
    }

    const idx = match.index ?? 0;
    const after = text.slice(idx + match[0].length);
    if (after.startsWith(':')) continue;
    if (WAVE_UNIT_AFTER_RE.test(after)) continue;
    if (AMBIGUOUS_WAVE_AFTER_RE.test(after)) return { wave: null, waveKind: null };

    const waveKind: WaveKind = match[1].toLowerCase() === 'wave' ? 'Wave' : 'Mix';
    return { wave: num, waveKind };
  }

  return { wave: null, waveKind: null };
}

function detectSeries(
  text: string,
  brand: DiecastBrand | null,
  hasCaseOrWave: boolean
): DiecastSeries | null {
  if (/\bsuper\s+treasure\s+hunt\b/i.test(text)) return 'Super Treasure Hunt';
  if (/\btreasure\s+hunt\b/i.test(text)) return 'Treasure Hunt';
  if (/\bcar\s+culture\b/i.test(text)) return 'Car Culture';
  if (/\bteam\s+transport\b/i.test(text)) return 'Team Transport';
  if (/\bmoving\s+parts\b/i.test(text)) return 'Moving Parts';
  if (brand === 'Hot Wheels' && /\bboulevard\b/i.test(text)) return 'Boulevard';
  if (brand === 'Hot Wheels' && /\bpop\s+culture\b/i.test(text)) return 'Pop Culture';
  if (brand === 'Matchbox' && /\bmatch\s*-?\s*box\s+collectors\b/i.test(text)) return 'Collectors';
  if ((brand !== null || hasCaseOrWave) && /\bpremium\b/i.test(text)) return 'Premium';
  if ((brand !== null || hasCaseOrWave) && /\bmainline\b/i.test(text)) return 'Mainline';
  if ((brand !== null || hasCaseOrWave) && /\bbasic\b/i.test(text)) return 'Basic';
  return null;
}

function detectYear(text: string, hasDiecastSignal: boolean): number | null {
  if (!hasDiecastSignal) return null;

  let fallbackYear: number | null = null;

  for (const match of text.matchAll(YEAR_RE)) {
    const year = Number.parseInt(match[1], 10);
    if (!Number.isInteger(year) || year > MAX_YEAR) continue;

    const idx = match.index ?? 0;
    const before = text.slice(0, idx);
    const after = text.slice(idx + match[0].length);

    // Car model years (e.g. "1969 Dodge Charger", "2020 Ford Bronco") are not release years.
    if (CAR_MAKE_AFTER_RE.test(after)) continue;

    const hasContext =
      YEAR_WITH_CONTEXT_BEFORE_RE.test(before) || YEAR_WITH_CONTEXT_AFTER_RE.test(after);
    if (hasContext && year >= MIN_CONTEXT_YEAR) {
      return year;
    }

    const inParens = /\(\s*$/.test(before) && /^\s*\)/.test(after);
    if ((inParens || fallbackYear === null) && year >= MIN_STANDALONE_YEAR) {
      fallbackYear = year;
    }
  }

  return fallbackYear;
}

function detectPackCount(text: string): number | null {
  const carCount = parseCarCount(text);
  if (carCount !== null) return carCount;

  const unitSize = parseUnitSize(text);
  if (unitSize && unitSize.kind === 'count' && unitSize.items >= 2 && unitSize.items <= MAX_PACK_COUNT) {
    return unitSize.items;
  }

  return null;
}

/**
 * Extract brand, case letter, wave/mix number, release year, series and pack count
 * from a messy product title. Conservative: unknown fields are always null.
 */
export function parseCaseWave(title: string): CaseWaveInfo {
  const cleaned = cleanTitleForCaseWave(title);
  if (!cleaned) return { ...EMPTY_INFO };

  const brand = detectBrand(cleaned);
  const caseLetter = detectCaseLetter(cleaned);
  const { wave, waveKind } = detectWave(cleaned);
  const hasCaseOrWave = caseLetter !== null || wave !== null;
  const series = detectSeries(cleaned, brand, hasCaseOrWave);
  const hasDiecastSignal = brand !== null || hasCaseOrWave || series !== null;
  const year = detectYear(cleaned, hasDiecastSignal);
  const packCount = detectPackCount(cleaned);

  return {
    brand,
    caseLetter,
    wave,
    waveKind,
    year,
    series,
    packCount
  };
}

/**
 * Short human-readable suggestion for the Collection case/wave note input
 * (e.g. "Case A · Mix 2", "2026 Case J", "Wave 3", "2026 Moving Parts").
 * Returns null when nothing useful was detected.
 */
export function formatCaseWaveSuggestion(info: CaseWaveInfo): string | null {
  const parts: string[] = [];

  if (info.caseLetter) {
    parts.push(info.year ? `${info.year} Case ${info.caseLetter}` : `Case ${info.caseLetter}`);
  }

  if (info.wave !== null && info.waveKind) {
    const waveLabel = `${info.waveKind} ${info.wave}`;
    parts.push(!info.caseLetter && info.year ? `${info.year} ${waveLabel}` : waveLabel);
  }

  if (parts.length > 0) {
    return parts.join(' · ');
  }

  if (info.series && info.series !== 'Basic' && info.series !== 'Mainline') {
    return info.year ? `${info.year} ${info.series}` : info.series;
  }

  return null;
}

/** Convenience wrapper: read a product title and return a note suggestion chip string or null. */
export function suggestCaseWaveNote(title: string): string | null {
  return formatCaseWaveSuggestion(parseCaseWave(title));
}

/**
 * Case/wave group key for organising items inside a brand on the Collection page.
 * Prefers an explicit case/wave in the user's saved note when present, otherwise uses
 * what was detected from the product name. Returns null when neither has a case or wave.
 */
export function resolveCaseGroup(productName: string, note: string | null): CaseGroupKey | null {
  const fromName = parseCaseWave(productName);
  const fromNote = note ? parseCaseWave(note) : null;

  const caseLetter = fromNote?.caseLetter ?? fromName.caseLetter;
  const wave = fromNote?.wave ?? fromName.wave;
  const waveKind = fromNote?.wave !== null && fromNote?.waveKind ? fromNote.waveKind : fromName.waveKind;
  const year = fromNote?.year ?? fromName.year;

  if (caseLetter) {
    const label = year ? `${year} Case ${caseLetter}` : `Case ${caseLetter}`;
    return {
      key: `case:${year ?? 0}:${caseLetter}`,
      label,
      year,
      caseLetter,
      wave: null,
      waveKind: null
    };
  }

  if (wave !== null && waveKind) {
    const label = year ? `${year} ${waveKind} ${wave}` : `${waveKind} ${wave}`;
    return {
      key: `wave:${year ?? 0}:${waveKind}:${wave}`,
      label,
      year,
      caseLetter: null,
      wave,
      waveKind
    };
  }

  return null;
}

export type CaseSubgroup<T> = {
  key: string;
  label: string;
  isDetected: boolean;
  items: T[];
};

/**
 * Extra detected labels to show on a Collection row without repeating the group heading
 * or text already present in the user's saved note.
 * E.g. inside "2026 Case A", still shows "Mix 2" and "Treasure Hunt" if detected.
 */
export function extraCaseWaveTags(
  info: CaseWaveInfo,
  group: CaseGroupKey | null,
  note?: string | null
): string[] {
  const tags: string[] = [];
  const noteLower = note ? note.toLowerCase() : '';

  if (info.wave !== null && info.waveKind) {
    // Only show wave tag when the group heading is a Case (not already this Wave/Mix).
    if (!group || group.caseLetter !== null) {
      const waveTag = `${info.waveKind} ${info.wave}`;
      if (!noteLower.includes(waveTag.toLowerCase())) {
        tags.push(waveTag);
      }
    }
  }

  if (info.series && info.series !== 'Basic' && info.series !== 'Mainline') {
    if (!noteLower.includes(info.series.toLowerCase())) {
      tags.push(info.series);
    }
  }

  return tags;
}

/** Sort comparator for case/wave sub-groups inside a brand: newest year, then Case A..Z, then Wave/Mix, then unassigned. */
export function compareCaseGroups(a: CaseGroupKey | null, b: CaseGroupKey | null): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;

  // Case groups before wave-only groups.
  const aIsCase = a.caseLetter !== null;
  const bIsCase = b.caseLetter !== null;
  if (aIsCase !== bIsCase) return aIsCase ? -1 : 1;

  // Newest year first; items with a year before undated ones.
  const aYear = a.year ?? -1;
  const bYear = b.year ?? -1;
  if (aYear !== bYear) return bYear - aYear;

  if (a.caseLetter && b.caseLetter && a.caseLetter !== b.caseLetter) {
    return a.caseLetter.localeCompare(b.caseLetter);
  }

  if (a.wave !== null && b.wave !== null && a.wave !== b.wave) {
    return a.wave - b.wave;
  }

  return a.label.localeCompare(b.label);
}

/**
 * Group items within one brand by their resolved case/wave.
 * Returns null when none of the items have a case or wave so callers can keep a flat list.
 */
export function groupByCase<T>(
  items: readonly T[],
  getGroup: (item: T) => CaseGroupKey | null
): CaseSubgroup<T>[] | null {
  let anyCase = false;
  const buckets = new Map<string, { group: CaseGroupKey | null; items: T[] }>();

  for (const item of items) {
    const group = getGroup(item);
    if (group) anyCase = true;
    const key = group ? group.key : 'none';
    const existing = buckets.get(key);
    if (existing) existing.items.push(item);
    else buckets.set(key, { group, items: [item] });
  }

  if (!anyCase) return null;

  return Array.from(buckets.values())
    .sort((a, b) => compareCaseGroups(a.group, b.group))
    .map(({ group, items: groupedItems }) => ({
      key: group ? group.key : 'none',
      label: group ? group.label : 'No case',
      isDetected: group !== null,
      items: groupedItems
    }));
}
