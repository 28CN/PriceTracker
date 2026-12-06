// "Bought it": a private log of purchases, and the spend and savings it adds up to.
// Pure helpers plus one small loader; the API routes and Price watch use them.

export type Purchase = {
  id: string;
  productId: string | null;
  productName: string;
  shop: string | null;
  price: number;
  quantity: number;
  usualPrice: number | null;
  /** YYYY-MM-DD, Perth calendar. */
  boughtOn: string;
};

export type PurchaseInput = {
  productId: string | null;
  productName: string;
  shop: string | null;
  price: number;
  quantity: number;
  usualPrice: number | null;
  boughtOn: string;
};

export type PurchaseSummary = {
  thisMonth: { spent: number; saved: number; count: number };
  last12: { spent: number; saved: number; count: number };
  byMonth: Array<{ month: string; spent: number; saved: number }>;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_PRICE = 100000;

const perthDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Australia/Perth',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
});

/** Today in Perth as YYYY-MM-DD. */
export function perthToday(now: Date = new Date()): string {
  return perthDay.format(now);
}

export const isUuid = (value: unknown): value is string => typeof value === 'string' && UUID_RE.test(value);

const cents = (value: number) => Math.round(value * 100) / 100;

function parseMoney(value: unknown): number | null {
  const num = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof num !== 'number' || !Number.isFinite(num) || num < 0 || num >= MAX_PRICE) return null;
  return cents(num);
}

function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const text = value.replace(/\s+/g, ' ').trim().slice(0, max);
  return text === '' ? null : text;
}

export function parsePurchaseInput(
  body: unknown,
  now: Date = new Date()
): { ok: true; value: PurchaseInput } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') return { ok: false, error: 'Send the purchase details.' };
  const raw = body as Record<string, unknown>;

  const productName = cleanText(raw.productName, 200);
  if (!productName) return { ok: false, error: 'Add the item name.' };

  const price = parseMoney(raw.price);
  if (price === null) return { ok: false, error: 'Enter a price from $0 to $99,999.' };

  let quantity = 1;
  if (raw.quantity !== undefined && raw.quantity !== null && raw.quantity !== '') {
    quantity = Number(raw.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 999) {
      return { ok: false, error: 'Quantity must be a whole number from 1 to 999.' };
    }
  }

  let usualPrice: number | null = null;
  if (raw.usualPrice !== undefined && raw.usualPrice !== null && raw.usualPrice !== '') {
    usualPrice = parseMoney(raw.usualPrice);
    if (usualPrice === null) return { ok: false, error: 'Usual price is not valid.' };
  }

  let productId: string | null = null;
  if (raw.productId !== undefined && raw.productId !== null && raw.productId !== '') {
    if (!isUuid(raw.productId)) return { ok: false, error: 'Item is not valid.' };
    productId = raw.productId;
  }

  const today = perthToday(now);
  let boughtOn = today;
  if (raw.boughtOn !== undefined && raw.boughtOn !== null && raw.boughtOn !== '') {
    if (typeof raw.boughtOn !== 'string' || !DATE_RE.test(raw.boughtOn)) {
      return { ok: false, error: 'Date is not valid.' };
    }
    const parsed = new Date(`${raw.boughtOn}T00:00:00Z`);
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== raw.boughtOn) {
      return { ok: false, error: 'Date is not valid.' };
    }
    // Allow one day ahead for time zone slack.
    const limit = new Date(`${today}T00:00:00Z`).getTime() + 86_400_000;
    if (parsed.getTime() > limit) return { ok: false, error: 'Date cannot be in the future.' };
    boughtOn = raw.boughtOn;
  }

  return {
    ok: true,
    value: { productId, productName, shop: cleanText(raw.shop, 80), price, quantity, usualPrice, boughtOn }
  };
}

function totals(rows: Purchase[]) {
  let spent = 0;
  let saved = 0;
  for (const row of rows) {
    spent += row.price * row.quantity;
    if (row.usualPrice !== null) saved += Math.max(0, row.usualPrice - row.price) * row.quantity;
  }
  return { spent: cents(spent), saved: cents(saved), count: rows.length };
}

/** Spend and savings, by Perth calendar month. Saved counts only rows with a usual price. */
export function summarisePurchases(rows: Purchase[], now: Date = new Date()): PurchaseSummary {
  const today = perthToday(now);
  const thisMonthKey = today.slice(0, 7);
  const [year, month] = today.split('-').map(Number);
  const startOfWindow = new Date(Date.UTC(year, month - 1 - 11, 1)).toISOString().slice(0, 7);

  const inWindow = rows.filter((row) => row.boughtOn.slice(0, 7) >= startOfWindow);
  const months = new Map<string, Purchase[]>();
  for (const row of inWindow) {
    const key = row.boughtOn.slice(0, 7);
    months.set(key, [...(months.get(key) ?? []), row]);
  }

  return {
    thisMonth: totals(rows.filter((row) => row.boughtOn.slice(0, 7) === thisMonthKey)),
    last12: totals(inWindow),
    byMonth: [...months.entries()]
      .toSorted(([a], [b]) => b.localeCompare(a))
      .slice(0, 6)
      .map(([key, list]) => ({ month: key, spent: totals(list).spent, saved: totals(list).saved }))
  };
}

type PurchaseRow = {
  id: string;
  product_id: string | null;
  product_name: string;
  shop: string | null;
  price: number | string;
  quantity: number;
  usual_price: number | string | null;
  bought_on: string;
};

export function purchaseFromRow(row: PurchaseRow): Purchase {
  return {
    id: row.id,
    productId: row.product_id,
    productName: row.product_name,
    shop: row.shop,
    price: Number(row.price),
    quantity: row.quantity,
    usualPrice: row.usual_price === null ? null : Number(row.usual_price),
    boughtOn: row.bought_on
  };
}

export const PURCHASE_COLUMNS = 'id, product_id, product_name, shop, price, quantity, usual_price, bought_on';

type PurchaseReader = {
  from: (table: 'purchases') => {
    select: (columns: string) => {
      eq: (column: string, value: string) => {
        order: (column: string, options: { ascending: boolean }) => {
          order: (column: string, options: { ascending: boolean }) => {
            limit: (count: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
          };
        };
      };
    };
  };
};

/** Newest first, up to 200. Any error gives an empty list so Price watch never fails on it. */
export async function loadPurchases(db: unknown, ownerId: string): Promise<Purchase[]> {
  try {
    const { data, error } = await (db as PurchaseReader)
      .from('purchases')
      .select(PURCHASE_COLUMNS)
      .eq('owner_id', ownerId)
      .order('bought_on', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(200);
    if (error || !Array.isArray(data)) return [];
    return (data as PurchaseRow[]).map(purchaseFromRow);
  } catch {
    return [];
  }
}
