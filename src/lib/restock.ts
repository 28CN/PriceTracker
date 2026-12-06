// Restock reminders built from "Bought it" purchase dates.
// Pure helpers; Price watch turns these into rows.
import { perthToday, type Purchase } from '@/lib/purchases';

const DAY_MS = 86_400_000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const RESTOCK_RULES = {
  /** Distinct purchase days needed before suggesting a cadence (gives 2 gaps). */
  minDays: 3,
  /** Shortest and longest typical gap (days) we suggest on. */
  minEveryDays: 5,
  maxEveryDays: 180,
  /** Every gap must sit within 0.5x..1.5x of the median gap. */
  gapTolerance: 0.5,
  /** Show when due within this many days. */
  dueSoonDays: 7,
  /** Drop items overdue by more than this multiple of their typical gap. */
  maxOverdueFactor: 2,
  maxSuggestions: 20
} as const;

export type Suggestion = {
  key: string;
  productId: string | null;
  name: string;
  everyDays: number;
  /** YYYY-MM-DD, Perth calendar. */
  lastBoughtOn: string;
  /** YYYY-MM-DD, Perth calendar. */
  dueOn: string;
  /** Days past dueOn in Perth calendar (negative when not yet due). */
  daysOverdue: number;
  /** Distinct purchase days used to estimate the cadence. */
  buys: number;
};

function parseDayNumber(day: string): number | null {
  if (!DATE_RE.test(day)) return null;
  const ms = Date.parse(`${day}T00:00:00Z`);
  if (Number.isNaN(ms)) return null;
  if (new Date(ms).toISOString().slice(0, 10) !== day) return null;
  return Math.floor(ms / DAY_MS);
}

function formatDayNumber(dayNum: number): string {
  return new Date(dayNum * DAY_MS).toISOString().slice(0, 10);
}

function median(values: number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

type PurchaseGroup = {
  key: string;
  productId: string | null;
  name: string;
  latestDay: number;
  days: Set<number>;
};

/**
 * Household essentials likely due for a restock based on past purchase dates.
 * Most overdue first, capped at 20.
 */
export function restockSuggestions(
  purchases: readonly Purchase[],
  now: Date = new Date(),
  rules = RESTOCK_RULES
): Suggestion[] {
  const todayNum = parseDayNumber(perthToday(now));
  if (todayNum === null || purchases.length === 0) return [];

  const groups = new Map<string, PurchaseGroup>();
  for (const purchase of purchases) {
    const trimmedName = purchase.productName.trim();
    if (!purchase.productId && !trimmedName) continue;
    const dayNum = parseDayNumber(purchase.boughtOn);
    if (dayNum === null) continue;

    const key = purchase.productId ? `id:${purchase.productId}` : `name:${trimmedName.toLowerCase()}`;
    const existing = groups.get(key);
    if (!existing) {
      groups.set(key, {
        key,
        productId: purchase.productId,
        name: trimmedName || purchase.productName,
        latestDay: dayNum,
        days: new Set([dayNum])
      });
    } else {
      existing.days.add(dayNum);
      if (dayNum > existing.latestDay && trimmedName) {
        existing.latestDay = dayNum;
        existing.name = trimmedName;
      }
    }
  }

  const suggestions: Suggestion[] = [];
  for (const group of groups.values()) {
    if (group.days.size < rules.minDays) continue;

    const sortedDays = [...group.days].toSorted((a, b) => a - b);
    const gaps: number[] = [];
    for (let i = 1; i < sortedDays.length; i += 1) {
      gaps.push(sortedDays[i] - sortedDays[i - 1]);
    }

    const every = median(gaps);
    if (every < rules.minEveryDays || every > rules.maxEveryDays) continue;
    if (gaps.some((gap) => Math.abs(gap - every) > every * rules.gapTolerance)) continue;

    const everyDays = Math.round(every);
    const lastDay = sortedDays[sortedDays.length - 1];
    const dueDay = lastDay + everyDays;
    const daysOverdue = todayNum - dueDay;

    if (daysOverdue < -rules.dueSoonDays) continue;
    if (daysOverdue > everyDays * rules.maxOverdueFactor) continue;

    suggestions.push({
      key: group.key,
      productId: group.productId,
      name: group.name,
      everyDays,
      lastBoughtOn: formatDayNumber(lastDay),
      dueOn: formatDayNumber(dueDay),
      daysOverdue,
      buys: sortedDays.length
    });
  }

  return suggestions
    .toSorted((a, b) => b.daysOverdue - a.daysOverdue || a.name.localeCompare(b.name))
    .slice(0, rules.maxSuggestions);
}
