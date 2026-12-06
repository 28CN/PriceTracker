import { toNumber } from '@/lib/format';
import { cleanHttpUrl } from '@/lib/productUrl';
import { detectRetailer, isValidHttpUrl } from '@/lib/retailer';
import type { ProductView } from '@/lib/types';

export const LIST_CSV_HEADERS = [
  'Item',
  'Category',
  'Goal',
  'Shop',
  'Link',
  'Price now',
  'Usual price',
  'Lowest ever',
  'Last checked'
] as const;

export const MAX_IMPORT_BYTES = 200 * 1024;
export const MAX_IMPORT_ROWS = 100;
export const MAX_LINKS_PER_PRODUCT = 20;
export const MAX_ITEM_NAME_LENGTH = 200;
export const MAX_RETAILER_NAME_LENGTH = 80;
export const MAX_URL_LENGTH = 2048;
export const MAX_GOAL_PRICE = 1_000_000;

const UTF8_BOM = '\uFEFF';
const FORMULA_TRIGGER_RE = /^[=+\-@\t\r]/;
const NEEDS_QUOTES_RE = /[",\r\n]/;

const perthDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Australia/Perth',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
});

/** Format a Date or ISO timestamp as YYYY-MM-DD in Perth time. */
export function perthIsoDate(value: Date | string | null | undefined): string {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return perthDateFormatter.format(date);
}

/** Filename for list CSV exports using the Perth calendar date. */
export function exportFilename(now: Date = new Date()): string {
  return `pricetracker-list-${perthIsoDate(now)}.csv`;
}

/**
 * Guard against spreadsheet formula injection and apply RFC 4180 quoting.
 * Any cell beginning with =, +, -, @, tab or CR gets a leading apostrophe.
 */
export function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  let text = typeof value === 'number' ? (Number.isFinite(value) ? String(value) : '') : value;
  if (FORMULA_TRIGGER_RE.test(text)) {
    text = `'${text}`;
  }
  if (NEEDS_QUOTES_RE.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/** Serialize rows into an Excel-friendly RFC 4180 CSV with UTF-8 BOM and CRLF line ends. */
export function toCsv(
  rows: ReadonlyArray<ReadonlyArray<string | number | null | undefined>>
): string {
  if (rows.length === 0) return UTF8_BOM;
  const body = rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
  return `${UTF8_BOM}${body}\r\n`;
}

export type ExportLinkStats = {
  usualPrice: number | null;
  lowestEver: number | null;
};

function formatCsvMoney(value: number | string | null | undefined): string {
  const num = toNumber(value);
  return num === null ? '' : num.toFixed(2);
}

/** Convert dashboard ProductView rows (plus optional price_link_stats) into export CSV text. */
export function exportListCsv(
  products: ReadonlyArray<ProductView>,
  statsByLink?: ReadonlyMap<string, ExportLinkStats>
): string {
  const rows: string[][] = [[...LIST_CSV_HEADERS]];

  for (const product of products) {
    const goal = formatCsvMoney(product.targetPrice);
    const category = product.categoryName ?? '';

    if (product.links.length === 0) {
      rows.push([product.name, category, goal, '', '', '', '', '', '']);
      continue;
    }

    for (const link of product.links) {
      const stats = statsByLink?.get(link.id);
      rows.push([
        product.name,
        category,
        goal,
        link.retailer,
        link.url,
        formatCsvMoney(link.latestPrice),
        formatCsvMoney(stats?.usualPrice ?? null),
        formatCsvMoney(stats?.lowestEver ?? null),
        perthIsoDate(link.latestAt)
      ]);
    }
  }

  return toCsv(rows);
}

export type ParsedCsvRecord = {
  /** 1-based record number in the file (header is 1). */
  rowNumber: number;
  cells: string[];
};

export type ParsedCsvResult = {
  rows: string[][];
  records: ParsedCsvRecord[];
  error: string | null;
};

/**
 * RFC 4180 CSV parser supporting UTF-8 BOM, quoted fields, escaped quotes,
 * embedded newlines, and CRLF / LF / CR line endings.
 */
export function parseCsv(input: string): ParsedCsvResult {
  const text = input.startsWith(UTF8_BOM) ? input.slice(1) : input;
  if (text.length === 0) {
    return { rows: [], records: [], error: null };
  }

  const records: ParsedCsvRecord[] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let justClosedQuote = false;
  let fieldStarted = false;
  let recordNumber = 1;

  const pushRecord = () => {
    row.push(field);
    field = '';
    fieldStarted = false;
    justClosedQuote = false;
    const isBlank = row.every((cell) => cell.trim() === '');
    if (!isBlank) {
      records.push({ rowNumber: recordNumber, cells: row });
    }
    row = [];
    recordNumber += 1;
  };

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
          justClosedQuote = true;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (justClosedQuote) {
      if (ch === ',') {
        row.push(field);
        field = '';
        fieldStarted = false;
        justClosedQuote = false;
      } else if (ch === '\r') {
        if (text[i + 1] === '\n') i += 1;
        pushRecord();
      } else if (ch === '\n') {
        pushRecord();
      } else {
        return {
          rows: [],
          records: [],
          error: `Unexpected text after closing quote on row ${recordNumber}.`
        };
      }
      continue;
    }

    if (ch === '"') {
      if (!fieldStarted && field.length === 0) {
        inQuotes = true;
        fieldStarted = true;
      } else {
        return {
          rows: [],
          records: [],
          error: `Unexpected quote on row ${recordNumber}.`
        };
      }
    } else if (ch === ',') {
      row.push(field);
      field = '';
      fieldStarted = false;
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1;
      pushRecord();
    } else if (ch === '\n') {
      pushRecord();
    } else {
      field += ch;
      fieldStarted = true;
    }
  }

  if (inQuotes) {
    return {
      rows: [],
      records: [],
      error: `Unclosed quote on row ${recordNumber}.`
    };
  }

  if (fieldStarted || justClosedQuote || row.length > 0) {
    pushRecord();
  }

  return {
    rows: records.map((record) => record.cells),
    records,
    error: null
  };
}

/** Parse a Goal money cell such as "12.50", "$12.50", "AU$1,200", or empty. */
export function parseGoalMoney(
  raw: string
): { ok: true; value: number | null } | { ok: false; reason: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: null };

  const stripped = trimmed.replace(/^(?:au\$|a\$|aud|\$)\s*/i, '');
  if (!/^(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)$/.test(stripped)) {
    return { ok: false, reason: 'Goal must be a valid amount.' };
  }

  const parsed = Number(stripped.replace(/,/g, ''));
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > MAX_GOAL_PRICE) {
    return { ok: false, reason: 'Goal must be between $0 and $1,000,000.' };
  }

  return { ok: true, value: Math.round(parsed * 100) / 100 };
}

export type ParsedImportRow = {
  /** 1-based row number in the CSV file (header is 1, first item is 2). */
  row: number;
  item: string;
  category: string;
  goalRaw: string;
  goal: number | null;
  shop: string;
  link: string;
  error: string | null;
};

export type ImportProductGroup = {
  name: string;
  category: string | null;
  targetPrice: number | null;
  links: Array<{ url: string; retailer: string; row: number }>;
  rows: number[];
};

export type ListCsvPreview = {
  error: string | null;
  rows: ParsedImportRow[];
  validRowCount: number;
  invalidRowCount: number;
  groups: ImportProductGroup[];
};

export function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).byteLength;
}

/**
 * Parse, validate and group a list CSV for browser preview and server import.
 * Enforces size (200 KB), row count (100), item/shop/goal/URL checks, and
 * groups rows with the same Item name into one product with multiple links.
 */
export function parseListCsv(input: string): ListCsvPreview {
  if (utf8ByteLength(input) > MAX_IMPORT_BYTES) {
    return {
      error: 'File is too large (max 200 KB).',
      rows: [],
      validRowCount: 0,
      invalidRowCount: 0,
      groups: []
    };
  }

  const parsed = parseCsv(input);
  if (parsed.error) {
    return {
      error: parsed.error,
      rows: [],
      validRowCount: 0,
      invalidRowCount: 0,
      groups: []
    };
  }

  if (parsed.records.length === 0) {
    return {
      error: 'This file is empty.',
      rows: [],
      validRowCount: 0,
      invalidRowCount: 0,
      groups: []
    };
  }

  const headerCells = parsed.records[0].cells.map((cell) => cell.trim().toLowerCase());
  const itemIdx = headerCells.indexOf('item');
  if (itemIdx === -1) {
    return {
      error: 'Missing an "Item" column in the first row.',
      rows: [],
      validRowCount: 0,
      invalidRowCount: 0,
      groups: []
    };
  }

  const categoryIdx = headerCells.indexOf('category');
  const goalIdx = headerCells.indexOf('goal');
  const shopIdx = headerCells.indexOf('shop');
  const linkIdx = headerCells.indexOf('link');

  const dataRecords = parsed.records.slice(1);
  if (dataRecords.length === 0) {
    return {
      error: 'No items found in this file.',
      rows: [],
      validRowCount: 0,
      invalidRowCount: 0,
      groups: []
    };
  }

  if (dataRecords.length > MAX_IMPORT_ROWS) {
    return {
      error: `Too many rows (max ${MAX_IMPORT_ROWS}).`,
      rows: [],
      validRowCount: 0,
      invalidRowCount: 0,
      groups: []
    };
  }

  const cellAt = (cells: string[], idx: number): string =>
    idx >= 0 && idx < cells.length ? cells[idx].trim() : '';

  const rows: ParsedImportRow[] = [];
  const groupMap = new Map<string, ImportProductGroup>();
  const seenLinksByGroup = new Map<string, Set<string>>();

  for (const record of dataRecords) {
    const item = cellAt(record.cells, itemIdx);
    const category = cellAt(record.cells, categoryIdx);
    const goalRaw = cellAt(record.cells, goalIdx);
    const shop = cellAt(record.cells, shopIdx);
    const link = cellAt(record.cells, linkIdx);

    let error: string | null = null;
    let goal: number | null = null;

    if (!item) {
      error = 'Missing item name.';
    } else if (item.length > MAX_ITEM_NAME_LENGTH) {
      error = `Item name must be ${MAX_ITEM_NAME_LENGTH} characters or less.`;
    }

    if (!error) {
      const parsedGoal = parseGoalMoney(goalRaw);
      if (!parsedGoal.ok) {
        error = parsedGoal.reason;
      } else {
        goal = parsedGoal.value;
      }
    }

    if (!error && shop.length > MAX_RETAILER_NAME_LENGTH) {
      error = `Shop name must be ${MAX_RETAILER_NAME_LENGTH} characters or less.`;
    }

    if (!error && link) {
      if (link.length > MAX_URL_LENGTH) {
        error = `Link must be ${MAX_URL_LENGTH} characters or less.`;
      } else if (!isValidHttpUrl(link)) {
        error = 'Not a valid web link.';
      }
    }

    if (!error) {
      let group = groupMap.get(item);
      if (!group) {
        group = {
          name: item,
          category: category || null,
          targetPrice: goal,
          links: [],
          rows: []
        };
        groupMap.set(item, group);
        seenLinksByGroup.set(item, new Set());
      } else {
        if (!group.category && category) group.category = category;
        if (group.targetPrice === null && goal !== null) group.targetPrice = goal;
      }

      if (link) {
        const seenLinks = seenLinksByGroup.get(item)!;
        const canonical = cleanHttpUrl(link) || link;
        if (!seenLinks.has(canonical)) {
          if (group.links.length >= MAX_LINKS_PER_PRODUCT) {
            error = `At most ${MAX_LINKS_PER_PRODUCT} links per item.`;
          } else {
            seenLinks.add(canonical);
            group.links.push({
              url: link,
              retailer: shop || detectRetailer(link) || 'Unknown shop',
              row: record.rowNumber
            });
          }
        }
      }

      if (!error) {
        group.rows.push(record.rowNumber);
      }
    }

    rows.push({
      row: record.rowNumber,
      item,
      category,
      goalRaw,
      goal,
      shop,
      link,
      error
    });
  }

  const groups = [...groupMap.values()].filter((group) => group.rows.length > 0);
  const invalidRowCount = rows.filter((row) => row.error !== null).length;
  const validRowCount = rows.length - invalidRowCount;

  return {
    error: null,
    rows,
    validRowCount,
    invalidRowCount,
    groups
  };
}
