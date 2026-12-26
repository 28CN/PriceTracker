// Collection marks: mark tracked items Owned or Wanted, parse pack sizes for price per car,
// group toy cars by brand, and summarise what you own vs what is left to complete.

export type CollectionStatus = 'owned' | 'wanted';
export type CollectionBrand = 'Hot Wheels' | 'Matchbox' | 'Other';

export const COLLECTION_BRANDS: readonly CollectionBrand[] = ['Hot Wheels', 'Matchbox', 'Other'];

export type CollectionMark = {
  productId: string;
  status: CollectionStatus;
  quantity: number;
  note: string | null;
  updatedAt: string;
};

export type CollectionInput = {
  productId: string;
  status: CollectionStatus;
  quantity: number;
  note: string | null;
};

export type CollectionSummaryRow = {
  status: CollectionStatus;
  quantity: number;
  bestPrice?: number | null;
};

export type CollectionSummary = {
  owned: number;
  wanted: number;
  costToComplete: number;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_PACK_CARS = 200;
const MAX_NOTE_LENGTH = 120;

const PACK_PATTERNS: readonly RegExp[] = [
  /(?<![:/.\d])(\d{1,3})\s*[-\s]?\s*(?:car|vehicle|piece|pc)s?\s+(?:[a-z]+\s+){0,2}(?:multi[-\s]?pack|pack|pk|set)\b/i,
  /(?<![:/.\d])(\d{1,3})\s*[-\s]?\s*(?:multi[-\s]?pack|pack|pk)\b/i,
  /\b(?:multi[-\s]?pack|pack|set|box|case)\s+(?:of\s+)?(\d{1,3})(?![:/.\d])\b/i,
  /(?<![:/.\d])(\d{1,3})\s*[-\s]?\s*(?:cars|vehicles)\b/i
];

export const isCollectionUuid = (value: unknown): value is string =>
  typeof value === 'string' && UUID_RE.test(value);

const cents = (value: number) => Math.round(value * 100) / 100;

/**
 * Number of cars in a multi-pack from the product name (e.g. '5-Pack', '20-Car Gift Pack',
 * 'Multipack of 10', '10 cars'). Returns null when not a multi-pack.
 */
export function parseCarCount(name: string): number | null {
  if (!name) return null;
  for (const pattern of PACK_PATTERNS) {
    const match = pattern.exec(name);
    if (!match) continue;
    const count = Number.parseInt(match[1], 10);
    if (Number.isInteger(count) && count >= 2 && count <= MAX_PACK_CARS) {
      return count;
    }
  }
  return null;
}

/** Price per car for a multi-pack, rounded to cents. Null when price is missing or not a multi-pack. */
export function pricePerCar(price: number | null, name: string): number | null {
  if (price === null || !Number.isFinite(price) || price < 0) return null;
  const count = parseCarCount(name);
  if (count === null || count <= 1) return null;
  return cents(price / count);
}

/** Group toy car items by brand from the product name. */
export function brandOf(name: string): CollectionBrand {
  if (/hot\s*-?\s*wheels/i.test(name)) return 'Hot Wheels';
  if (/match\s*-?\s*box/i.test(name)) return 'Matchbox';
  return 'Other';
}

export function parseCollectionInput(
  body: unknown
): { ok: true; value: CollectionInput } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Send the collection details.' };
  }
  const raw = body as Record<string, unknown>;

  if (!isCollectionUuid(raw.productId)) {
    return { ok: false, error: 'Item is not valid.' };
  }

  if (raw.status !== 'owned' && raw.status !== 'wanted') {
    return { ok: false, error: 'Choose Owned or Wanted.' };
  }

  let quantity = 1;
  if (raw.quantity !== undefined && raw.quantity !== null && raw.quantity !== '') {
    if (typeof raw.quantity !== 'number' && typeof raw.quantity !== 'string') {
      return { ok: false, error: 'Quantity must be a whole number from 1 to 999.' };
    }
    quantity = Number(raw.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 999) {
      return { ok: false, error: 'Quantity must be a whole number from 1 to 999.' };
    }
  }

  let note: string | null = null;
  if (raw.note !== undefined && raw.note !== null) {
    if (typeof raw.note !== 'string') {
      return { ok: false, error: 'Note is not valid.' };
    }
    const cleaned = raw.note.replace(/\s+/g, ' ').trim();
    if (cleaned.length > MAX_NOTE_LENGTH) {
      return { ok: false, error: 'Note must be 120 characters or less.' };
    }
    note = cleaned === '' ? null : cleaned;
  }

  return {
    ok: true,
    value: {
      productId: raw.productId,
      status: raw.status,
      quantity,
      note
    }
  };
}

/** Totals across collection rows: cars owned (sum quantity), items wanted, and cost to complete. */
export function summariseCollection(rows: CollectionSummaryRow[]): CollectionSummary {
  let owned = 0;
  let wanted = 0;
  let costToComplete = 0;

  for (const row of rows) {
    if (row.status === 'owned') {
      owned += Math.max(0, row.quantity);
    } else if (row.status === 'wanted') {
      wanted += 1;
      if (typeof row.bestPrice === 'number' && Number.isFinite(row.bestPrice) && row.bestPrice >= 0) {
        costToComplete += row.bestPrice;
      }
    }
  }

  return {
    owned,
    wanted,
    costToComplete: cents(costToComplete)
  };
}

export type CollectionMarkRow = {
  product_id: string;
  status: string;
  quantity: number;
  note: string | null;
  updated_at?: string | null;
};

export function collectionMarkFromRow(row: CollectionMarkRow): CollectionMark {
  const quantity =
    typeof row.quantity === 'number' && Number.isInteger(row.quantity) && row.quantity >= 1
      ? row.quantity
      : 1;
  return {
    productId: row.product_id,
    status: row.status === 'wanted' ? 'wanted' : 'owned',
    quantity,
    note: typeof row.note === 'string' ? row.note : null,
    updatedAt: typeof row.updated_at === 'string' ? row.updated_at : ''
  };
}

export const COLLECTION_COLUMNS = 'product_id, status, quantity, note, updated_at';
const COLLECTION_FALLBACK_COLUMNS = 'product_id, status, quantity, note';

type CollectionQueryResult = PromiseLike<{
  data: unknown;
  error: { message: string } | null;
}>;

type CollectionReader = {
  from: (table: 'collection_marks') => {
    select: (columns: string) => {
      eq: (column: string, value: string) => CollectionQueryResult & {
        order?: (column: string, options: { ascending: boolean }) => CollectionQueryResult;
      };
    };
  };
};

/**
 * Load the owner's collection marks, newest updated first.
 * Fault-isolated: if updated_at is missing, retries without it; if the table is missing or
 * unreadable, returns an empty list so /collection still renders.
 */
export async function loadCollectionMarks(db: unknown, ownerId: string): Promise<CollectionMark[]> {
  const reader = db as CollectionReader;
  try {
    const query = reader.from('collection_marks').select(COLLECTION_COLUMNS).eq('owner_id', ownerId);
    const { data, error } = query.order
      ? await query.order('updated_at', { ascending: false })
      : await query;
    if (!error && Array.isArray(data)) {
      return (data as CollectionMarkRow[]).map(collectionMarkFromRow);
    }
    if (error && /updated_at/i.test(error.message)) {
      const fallback = await reader
        .from('collection_marks')
        .select(COLLECTION_FALLBACK_COLUMNS)
        .eq('owner_id', ownerId);
      if (!fallback.error && Array.isArray(fallback.data)) {
        return (fallback.data as CollectionMarkRow[]).map(collectionMarkFromRow);
      }
    }
    return [];
  } catch {
    return [];
  }
}
