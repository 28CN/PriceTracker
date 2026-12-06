// "Buy now or wait": one plain-words hint from the price insight and sale rhythm.
import type { PriceInsight } from '@/lib/priceInsight';
import type { PricePosition, SaleCycle } from '@/lib/watch';

export type BuyHint = {
  kind: 'buy' | 'wait' | 'fair';
  /** Short pill label. */
  label: string;
  /** Sentence for the InfoTip. */
  text: string;
};

const DAY_MS = 86_400_000;
/** A sale due within this many days makes waiting worthwhile. */
const WAIT_WITHIN_DAYS = 21;
/** Within this share of the lowest price seen counts as already cheap. */
const NEAR_LOW = 0.02;

const dateFormatter = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export function buyHint(input: {
  insight: PriceInsight;
  /** Number of distinct days with a price in the history used. */
  historyDays: number;
  cycle: SaleCycle | null;
  position: PricePosition | null;
  now?: Date;
}): BuyHint | null {
  const { insight, cycle, position } = input;
  const now = input.now ?? new Date();
  if (insight.currentPrice === null) return null;
  if (insight.verdict === 'insufficient_data' && input.historyDays < 8) return null;

  if (insight.verdict === 'fake_discount') {
    return { kind: 'wait', label: 'Wait', text: 'The price was raised before this drop. It is not a real sale.' };
  }

  const pct = insight.discountVsUsual;
  if (insight.isAllTimeLow || insight.verdict === 'real_discount') {
    return {
      kind: 'buy',
      label: 'Buy now',
      text:
        pct !== null && pct >= 0.05
          ? `Good price: ${Math.round(pct * 100)}% below usual.`
          : 'Good price. It is at or near the lowest we have seen.'
    };
  }

  if (cycle) {
    const today = now.toISOString().slice(0, 10);
    const daysAway = Math.round((Date.parse(cycle.next) - Date.parse(today)) / DAY_MS);
    const low = insight.allTimeLow?.price ?? null;
    const alreadyCheap = low !== null && insight.currentPrice <= low * (1 + NEAR_LOW);
    if (daysAway >= 0 && daysAway <= WAIT_WITHIN_DAYS && !alreadyCheap) {
      return {
        kind: 'wait',
        label: 'Wait',
        text: `A sale is usually due around ${dateFormatter.format(new Date(`${cycle.next}T00:00:00Z`))}. Worth waiting.`
      };
    }
  }

  if (position?.level === 'low') {
    return { kind: 'buy', label: 'Buy now', text: 'Cheap compared with the last 90 days.' };
  }
  if (position?.level === 'high') {
    return { kind: 'wait', label: 'Wait', text: 'Dearer than most of the last 90 days.' };
  }
  if (insight.verdict === 'no_discount') {
    return { kind: 'fair', label: 'Fair price', text: 'Usual price. No sale expected soon.' };
  }
  return null;
}
