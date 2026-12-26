import { Star } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import DealsWorthALook from '@/components/DealsWorthALook';
import styles from '@/components/DealsWorthALook.module.css';
import type { DealRow } from '@/lib/deals';
import { buildDealsWorthALook } from '@/lib/dealsWorthALook';
import type { ProductView } from '@/lib/types';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Deals worth a look preview',
  robots: { index: false, follow: false }
};

type PreviewScenario = 'default' | 'empty' | 'disabled';

function parseScenario(raw?: string | string[]): PreviewScenario {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value === 'empty' || value === 'disabled') return value;
  return 'default';
}

const PREVIEW_NOW = Date.parse('2026-12-26T04:00:00.000Z');
const hoursAgo = (h: number) => new Date(PREVIEW_NOW - h * 3_600_000).toISOString();
const hoursAhead = (h: number) => new Date(PREVIEW_NOW + h * 3_600_000).toISOString();

const SAMPLE_PRODUCTS: ProductView[] = [
  {
    id: 'pv-moccona',
    name: 'Moccona Classic Medium Roast Coffee 400g',
    categoryId: 'cat-pantry',
    categoryName: 'Pantry',
    targetPrice: 24,
    imageUrl: null,
    lowestPrice: 25,
    lowestRetailer: 'Kmart',
    links: [
      {
        id: 'l-moc-kmart',
        retailer: 'Kmart',
        url: 'https://www.kmart.com.au/product/moccona-400g',
        isActive: true,
        stockStatus: 'in_stock',
        latestPrice: 25,
        priceStale: false,
        latestAt: hoursAgo(12),
        imageUrl: null,
        imageCandidates: [],
        createdAt: '2026-09-01T00:00:00.000Z'
      }
    ]
  },
  {
    id: 'pv-hw-5pack',
    name: 'Hot Wheels 5-Pack Cars',
    categoryId: 'cat-toys',
    categoryName: 'Toys',
    targetPrice: 9,
    imageUrl: null,
    lowestPrice: 10,
    lowestRetailer: 'Target',
    links: [
      {
        id: 'l-hw-target',
        retailer: 'Target',
        url: 'https://www.target.com.au/p/hot-wheels-5-pack',
        isActive: true,
        stockStatus: 'in_stock',
        latestPrice: 10,
        priceStale: false,
        latestAt: hoursAgo(18),
        imageUrl: null,
        imageCandidates: [],
        createdAt: '2026-09-01T00:00:00.000Z'
      }
    ]
  }
];

const SAMPLE_DEALS: DealRow[] = [
  {
    node_id: 901001,
    title: 'Moccona Classic Medium Roast Coffee 400g $21 (Was $30) @ Coles',
    deal_url: 'https://www.coles.com.au/specials',
    shop: 'coles',
    tab: 'shops',
    votes_pos: 44,
    votes_neg: 2,
    posted_at: hoursAgo(3),
    starts_at: null,
    expires_at: hoursAhead(36),
    first_seen_at: hoursAgo(3),
    image_url: null
  },
  {
    node_id: 901002,
    title: 'Hot Wheels 5-Pack Cars $8 (Was $12) @ Kmart',
    deal_url: 'https://www.kmart.com.au/',
    shop: 'kmart',
    tab: 'shops',
    votes_pos: 26,
    votes_neg: 1,
    posted_at: hoursAgo(6),
    starts_at: null,
    expires_at: null,
    first_seen_at: hoursAgo(6),
    image_url: null
  },
  {
    node_id: 901003,
    title: 'Cetaphil Gentle Skin Cleanser 1L $14.99 (Was $27.99) @ Chemist Warehouse',
    deal_url: 'https://www.chemistwarehouse.com.au/',
    shop: 'chemistwarehouse',
    tab: 'shops',
    votes_pos: 52,
    votes_neg: 1,
    posted_at: hoursAgo(5),
    starts_at: null,
    expires_at: null,
    first_seen_at: hoursAgo(5),
    image_url: null
  },
  {
    node_id: 901004,
    title: 'Finish Quantum Dishwashing Tablets 60 Pack $21 Half Price @ Coles',
    deal_url: 'https://www.coles.com.au/',
    shop: 'coles',
    tab: 'shops',
    votes_pos: 68,
    votes_neg: 3,
    posted_at: hoursAgo(9),
    starts_at: null,
    expires_at: null,
    first_seen_at: hoursAgo(9),
    image_url: null
  },
  {
    node_id: 901005,
    title: 'Energizer Max AA Batteries 24 Pack $15 (Was $28) @ Bunnings',
    deal_url: 'https://www.bunnings.com.au/',
    shop: 'bunnings',
    tab: 'shops',
    votes_pos: 38,
    votes_neg: 2,
    posted_at: hoursAgo(11),
    starts_at: null,
    expires_at: null,
    first_seen_at: hoursAgo(11),
    image_url: null
  },
  {
    node_id: 901006,
    title: 'Bosch 18V Cordless Drill Kit $119 (Was $159) @ Bunnings',
    deal_url: 'https://www.bunnings.com.au/',
    shop: 'bunnings',
    tab: 'shops',
    votes_pos: 19,
    votes_neg: 1,
    posted_at: hoursAgo(15),
    starts_at: null,
    expires_at: hoursAhead(14),
    first_seen_at: hoursAgo(15),
    image_url: null
  },
  {
    node_id: 901007,
    title: 'Sony WH-1000XM5 Wireless Headphones $349 (Was $549) @ Amazon AU',
    deal_url: 'https://www.amazon.com.au/',
    shop: 'amazon',
    tab: 'online',
    votes_pos: 81,
    votes_neg: 4,
    posted_at: hoursAgo(7),
    starts_at: null,
    expires_at: null,
    first_seen_at: hoursAgo(7),
    image_url: null
  },
  // Paused shops included in raw fixture to prove they are honestly skipped and counted.
  {
    node_id: 901008,
    title: 'Cadbury Dairy Milk 180g $3 Half Price @ Woolworths',
    deal_url: 'https://www.woolworths.com.au/',
    shop: 'woolworths',
    tab: 'shops',
    votes_pos: 60,
    votes_neg: 1,
    posted_at: hoursAgo(4),
    starts_at: null,
    expires_at: null,
    first_seen_at: hoursAgo(4),
    image_url: null
  },
  {
    node_id: 901009,
    title: 'LEGO Technic Starter Set $24 (Was $40) @ Big W',
    deal_url: 'https://www.bigw.com.au/',
    shop: 'bigw',
    tab: 'shops',
    votes_pos: 45,
    votes_neg: 1,
    posted_at: hoursAgo(8),
    starts_at: null,
    expires_at: null,
    first_seen_at: hoursAgo(8),
    image_url: null
  }
];

export default async function DealsWorthALookPreviewPage({
  searchParams
}: {
  searchParams: Promise<{ scenario?: string | string[] }>;
}) {
  // Non-production preview for desktop and 390px visual checks only.
  if (process.env.VERCEL_ENV === 'production') notFound();

  const params = await searchParams;
  const scenario = parseScenario(params.scenario);

  if (scenario === 'disabled') {
    return (
      <main className={styles.page}>
        <header className={styles.head}>
          <div className={styles.titleRow}>
            <span className={styles.titleIcon} aria-hidden="true">
              <Star size={20} strokeWidth={1.9} />
            </span>
            <h1 className={styles.title}>Deals worth a look</h1>
          </div>
          <span className={styles.badge}>Experimental · Off</span>
        </header>
        <section className={styles.gateCard}>
          <p className={styles.gateText}>
            Deals worth a look is an optional experimental view and starts turned off. Turn it on in
            Account settings to see a quiet shortlist of saved deals matching your list or strong
            verified savings.
          </p>
          <Link href="/account#experimental-features" className="button">
            Open Experimental settings
          </Link>
        </section>
      </main>
    );
  }

  const view = buildDealsWorthALook({
    deals: scenario === 'empty' ? SAMPLE_DEALS.filter((d) => d.shop === 'woolworths' || d.shop === 'bigw') : SAMPLE_DEALS,
    products: SAMPLE_PRODUCTS,
    usualByProductId: new Map([['pv-moccona', 29]]),
    now: PREVIEW_NOW
  });

  return (
    <main>
      <DealsWorthALook
        view={view}
        updated={{
          at: hoursAgo(1),
          label: '1 hr ago',
          exact: '26 Dec 2026, 11:00 am'
        }}
      />
    </main>
  );
}
