/**
 * Weekly deals that come back on a fixed schedule, checked on the chains'
 * own pages. Edit here; keep `checked` and the source links current.
 * Days are ISO weekdays in Perth time: 1 = Monday ... 7 = Sunday.
 */
export type WeeklyDeal = {
  id: string;
  chain: string;
  day: number | number[] | 'daily';
  title: string;
  detail: string;
  app?: boolean;
  window?: string;
  cycle?: string;
  sources: { label: string; url: string }[];
  checked: string;
};

export const WEEKLY_CHECKED = '2026-12-17';

export const WEEKLY_DEALS: WeeklyDeal[] = [
  {
    id: 'grilld-meat-free-monday',
    chain: 'grilld',
    day: 1,
    title: 'Meat Free Monday',
    detail: '2-for-1 veggie burgers dine-in every Monday with your Relish coupon',
    app: true,
    window: 'Dine-in',
    cycle: 'Every Monday',
    sources: [{ label: "Grill'd Meat Free Monday", url: 'https://grilld.com.au/promo/meat-free-monday' }],
    checked: WEEKLY_CHECKED
  },
  {
    id: 'nandos-weekday-lunch',
    chain: 'nandos',
    day: [1, 2, 3, 4],
    title: 'Lunch under $15',
    detail: 'Selected lunch meals under $15 Monday to Thursday until 2pm',
    window: 'Mon–Thu until 2pm',
    cycle: 'Mon–Thu',
    sources: [{ label: "Nando's Australia", url: 'https://www.nandos.com.au/' }],
    checked: WEEKLY_CHECKED
  },
  {
    id: 'dominos-tuesyay',
    chain: 'dominos',
    day: 2,
    title: 'Tuesyay',
    detail: 'Large pizza pick-up deals every Tuesday, selected stores',
    cycle: 'Every Tuesday',
    sources: [
      { label: "Domino's terms", url: 'https://www.dominos.com.au/landing-pages/pizza-perks-terms-conditions/' },
      { label: "Domino's offers", url: 'https://www.dominos.com.au/offers' }
    ],
    checked: WEEKLY_CHECKED
  },
  {
    id: 'pizzahut-2for1-tuesday',
    chain: 'pizzahut',
    day: 2,
    title: '2 For 1 Tuesdays',
    detail: 'Buy one large pizza, get one free for pick-up at participating stores',
    cycle: 'Every Tuesday',
    sources: [{ label: 'Pizza Hut deals', url: 'https://www.pizzahut.com.au/deals' }],
    checked: WEEKLY_CHECKED
  },
  {
    id: 'kfc-wicked-wednesday',
    chain: 'kfc',
    day: 3,
    title: 'Wicked Wednesday',
    detail: 'Changes each week, app or web pick-up',
    app: true,
    cycle: 'Every Wednesday',
    sources: [{ label: 'KFC promos', url: 'https://www.kfc.com.au/promos-rewards' }],
    checked: WEEKLY_CHECKED
  },
  {
    id: 'ikea-family-faves',
    chain: 'ikea',
    day: [3, 4, 5],
    title: '$5 Family Faves',
    detail: 'Selected Swedish Restaurant dishes for $5 with free IKEA Family card at IKEA Perth Innaloo',
    app: true,
    window: 'Wed–Fri',
    cycle: 'Wed–Fri',
    sources: [{ label: 'IKEA Family offers', url: 'https://www.ikea.com/au/en/offers/family-offers/' }],
    checked: WEEKLY_CHECKED
  },
  {
    id: 'dominos-super-saturday',
    chain: 'dominos',
    day: 6,
    title: 'Super Saturday',
    detail: 'Buy a large Traditional or Premium, second large from $1, pick-up',
    cycle: 'Every Saturday',
    sources: [
      { label: "Domino's terms", url: 'https://www.dominos.com.au/landing-pages/pizza-perks-terms-conditions/' },
      { label: "Domino's offers", url: 'https://www.dominos.com.au/offers' }
    ],
    checked: WEEKLY_CHECKED
  },
  {
    id: 'hj-shake-and-win',
    chain: 'hungryjacks',
    day: 'daily',
    title: 'Shake & Win',
    detail: 'Two shakes a day in the app; prize lasts 30 min',
    app: true,
    cycle: 'Every day',
    sources: [{ label: "Hungry Jack's vouchers", url: 'https://www.hungryjacks.com.au/vouchers' }],
    checked: WEEKLY_CHECKED
  },
  {
    id: 'hj-seasonal-vouchers',
    chain: 'hungryjacks',
    day: 'daily',
    title: 'Voucher sheet',
    detail: 'Rotating combo & burger vouchers in-store or via code (current summer set valid until 26 Jan 2027)',
    cycle: 'Every day',
    sources: [{ label: "Hungry Jack's vouchers", url: 'https://www.hungryjacks.com.au/vouchers' }],
    checked: WEEKLY_CHECKED
  },
  {
    id: 'maccas-mcsmart',
    chain: 'mcdonalds',
    day: 'daily',
    title: 'McSmart & Loose Change',
    detail: 'Everyday value combos (McSmart Saver from $6.95 in-app, McSmart Meal $7.95) and Loose Change menu',
    cycle: 'Every day',
    sources: [{ label: "McDonald's value range", url: 'https://www.mcdonalds.com/au/en-au/value.html' }],
    checked: WEEKLY_CHECKED
  },
  {
    id: 'ct-lunch-value',
    chain: 'chickentreat',
    day: 'daily',
    title: '$5.95 Lunch Deal',
    detail: 'Classic Chicken Roll & regular chips from $5.95 daily until 4pm at WA metro stores (until 12 Jan 2027)',
    window: 'Daily until 4pm',
    cycle: 'Every day',
    sources: [{ label: 'Chicken Treat lunch deal', url: 'https://www.chickentreat.com.au/chicken-roll-and-chips/' }],
    checked: WEEKLY_CHECKED
  },
  {
    id: 'dominos-value-range',
    chain: 'dominos',
    day: 'daily',
    title: 'Value Pizzas & Bundles',
    detail: 'Everyday Value pizzas and 2 Large Value + 2 Sides from $24 pick-up',
    cycle: 'Every day',
    sources: [{ label: "Domino's offers", url: 'https://www.dominos.com.au/offers' }],
    checked: WEEKLY_CHECKED
  },
  {
    id: 'pizzahut-all-day-value',
    chain: 'pizzahut',
    day: 'daily',
    title: 'All Day & Lunch Deals',
    detail: 'Everyday pick-up pizza and wings bundles',
    cycle: 'Every day',
    sources: [{ label: 'Pizza Hut deals', url: 'https://www.pizzahut.com.au/deals' }],
    checked: WEEKLY_CHECKED
  }
];

export type WeekDay = {
  day: number;
  label: string;
  short: string;
  date: string;
  isToday: boolean;
  isTomorrow: boolean;
  deals: WeeklyDeal[];
};

const NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** Perth's ISO weekday and date (YYYY-MM-DD) for a moment. */
export function perthDay(now: number): { day: number; date: string } {
  const parts = new Intl.DateTimeFormat('en-AU', {
    timeZone: 'Australia/Perth',
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date(now));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  const day = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(get('weekday')) + 1;
  return { day, date: `${get('year')}-${get('month')}-${get('day')}` };
}

function matchesDay(deal: WeeklyDeal, day: number): boolean {
  if (deal.day === 'daily') return false;
  return Array.isArray(deal.day) ? deal.day.includes(day) : deal.day === day;
}

/** Everyday recurring value deals (excluding day-of-week-specific entries). */
export function dailyDealsFor(deals: WeeklyDeal[] = WEEKLY_DEALS): WeeklyDeal[] {
  return deals.filter((deal) => deal.day === 'daily');
}

/** Monday to Sunday of this Perth week, with today and tomorrow marked. */
export function weekFor(now: number, deals: WeeklyDeal[] = WEEKLY_DEALS): WeekDay[] {
  const today = perthDay(now);
  const tomorrow = today.day === 7 ? 1 : today.day + 1;
  return NAMES.map((label, index) => {
    const day = index + 1;
    const date = perthDay(now + (day - today.day) * 86_400_000).date;
    return {
      day,
      label,
      short: label.slice(0, 3),
      date,
      isToday: day === today.day,
      isTomorrow: day === tomorrow,
      deals: deals.filter((deal) => matchesDay(deal, day))
    };
  });
}
