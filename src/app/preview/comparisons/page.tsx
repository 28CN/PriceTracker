import { Columns2 } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import SavedComparisons from '@/components/SavedComparisons';
import styles from '@/components/SavedComparisons.module.css';
import type { ComparisonWatchSnapshot, SavedComparison } from '@/lib/savedComparisons';
import type { LinkView, ProductView } from '@/lib/types';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Saved comparisons preview',
  robots: { index: false, follow: false }
};

type PreviewScenario = 'default' | 'empty' | 'disabled';

function parseScenario(raw?: string | string[]): PreviewScenario {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value === 'empty' || value === 'disabled') return value;
  return 'default';
}

function sampleLink(partial: {
  id: string;
  retailer: string;
  url: string;
  price: number;
  stale?: boolean;
  at?: string;
  packSize?: string | null;
}): LinkView {
  return {
    id: partial.id,
    retailer: partial.retailer,
    url: partial.url,
    isActive: true,
    stockStatus: 'in_stock',
    latestPrice: partial.price,
    priceStale: partial.stale ?? false,
    latestAt: partial.at ?? '2026-12-25T03:00:00.000Z',
    packSize: partial.packSize ?? null,
    imageUrl: null,
    imageCandidates: [],
    createdAt: '2026-09-01T00:00:00.000Z'
  };
}

const SAMPLE_PRODUCTS: ProductView[] = [
  {
    id: 'pv-moccona-400',
    name: 'Moccona Classic Medium Roast Coffee 400g',
    categoryId: 'cat-coffee',
    categoryName: 'Pantry',
    targetPrice: 24,
    imageUrl: null,
    lowestPrice: 22,
    lowestRetailer: 'Coles',
    links: [
      sampleLink({
        id: 'l-moc-coles',
        retailer: 'Coles',
        url: 'https://www.coles.com.au/product/moccona-classic-400g',
        price: 22,
        packSize: '400g'
      })
    ]
  },
  {
    id: 'pv-nescafe-200',
    name: 'Nescafe Gold Smooth Instant Coffee 200g',
    categoryId: 'cat-coffee',
    categoryName: 'Pantry',
    targetPrice: 12,
    imageUrl: null,
    lowestPrice: 14,
    lowestRetailer: 'The Reject Shop',
    links: [
      sampleLink({
        id: 'l-nes-trs',
        retailer: 'The Reject Shop',
        url: 'https://www.rejectshop.com.au/p/nescafe-gold-200g',
        price: 14,
        packSize: '200g'
      })
    ]
  },
  {
    id: 'pv-lavazza-1kg',
    name: 'Lavazza Qualita Oro Coffee Beans 1kg',
    categoryId: 'cat-coffee',
    categoryName: 'Pantry',
    targetPrice: 28,
    imageUrl: null,
    lowestPrice: 30,
    lowestRetailer: 'Amazon AU',
    links: [
      sampleLink({
        id: 'l-lav-amz',
        retailer: 'Amazon AU',
        url: 'https://www.amazon.com.au/dp/B07LAVAZZA1KG',
        price: 30,
        packSize: '1kg'
      })
    ]
  },
  {
    id: 'pv-vittoria-500',
    name: 'Vittoria Mountain Grown Ground Coffee 500g',
    categoryId: 'cat-coffee',
    categoryName: 'Pantry',
    targetPrice: 18,
    imageUrl: null,
    lowestPrice: null,
    lowestRetailer: null,
    links: [
      sampleLink({
        id: 'l-vit-ww',
        retailer: 'Woolworths',
        url: 'https://www.woolworths.com.au/shop/productdetails/vittoria-500g',
        price: 16,
        stale: true,
        at: '2026-12-07T02:00:00.000Z',
        packSize: '500g'
      })
    ]
  },
  {
    id: 'pv-coke-125',
    name: 'Coca-Cola Classic Soft Drink 1.25L',
    categoryId: 'cat-drinks',
    categoryName: 'Drinks',
    targetPrice: 2.2,
    imageUrl: null,
    lowestPrice: 2.15,
    lowestRetailer: 'Coles',
    links: [
      sampleLink({
        id: 'l-coke-coles',
        retailer: 'Coles',
        url: 'https://www.coles.com.au/product/coca-cola-1-25l',
        price: 2.15,
        packSize: '1.25L'
      })
    ]
  },
  {
    id: 'pv-coke-24pk',
    name: 'Coca-Cola Classic Cans 24 x 375mL',
    categoryId: 'cat-drinks',
    categoryName: 'Drinks',
    targetPrice: 20,
    imageUrl: null,
    lowestPrice: 21,
    lowestRetailer: 'Kmart',
    links: [
      sampleLink({
        id: 'l-coke-kmart',
        retailer: 'Kmart',
        url: 'https://www.kmart.com.au/product/coca-cola-24pk',
        price: 21,
        packSize: '24 x 375mL'
      })
    ]
  }
];

const SAMPLE_WATCH: ComparisonWatchSnapshot[] = [
  {
    id: 'pv-moccona-400',
    usual: 28,
    saving: 0.21,
    verdict: 'real_discount',
    allTimeLow: { price: 20, at: '2026-10-14' },
    position: { level: 'low', days: 45, cheaperThanPct: 88 }
  },
  {
    id: 'pv-lavazza-1kg',
    usual: 38,
    saving: 0.21,
    verdict: 'real_discount',
    allTimeLow: { price: 27, at: '2026-11-28' },
    position: { level: 'low', days: 40, cheaperThanPct: 85 }
  },
  {
    id: 'pv-nescafe-200',
    usual: 15,
    saving: 0.06,
    verdict: 'no_discount',
    allTimeLow: { price: 11, at: '2026-11-05' },
    position: { level: 'middle', days: 30, cheaperThanPct: 40 }
  },
  {
    id: 'pv-coke-125',
    usual: 3.6,
    saving: 0.4,
    verdict: 'real_discount',
    allTimeLow: { price: 2.0, at: '2026-10-01' },
    position: { level: 'low', days: 50, cheaperThanPct: 92 }
  }
];

const SAMPLE_COMPARISONS: SavedComparison[] = [
  {
    id: 'cmp-coffee',
    name: 'Coffee per 100g',
    compareBy: 'unit',
    productIds: ['pv-lavazza-1kg', 'pv-moccona-400', 'pv-nescafe-200', 'pv-vittoria-500'],
    updatedAt: '2026-12-26T02:00:00.000Z'
  },
  {
    id: 'cmp-drinks',
    name: 'Coca-Cola bottle vs cans',
    compareBy: 'unit',
    productIds: ['pv-coke-125', 'pv-coke-24pk'],
    updatedAt: '2026-12-26T02:00:00.000Z'
  }
];

export default async function SavedComparisonsPreviewPage({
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
      <main className={styles.gatePage}>
        <header className={styles.head}>
          <div className={styles.titleRow}>
            <span className={styles.titleIcon} aria-hidden="true">
              <Columns2 size={20} strokeWidth={1.9} />
            </span>
            <h1 className={styles.title}>Saved comparisons</h1>
          </div>
          <span className={styles.badge}>Experimental · Off</span>
        </header>
        <section className={styles.gateCard}>
          <p className={styles.gateText}>
            Saved comparisons is an optional experimental tool and starts turned off. Turn it on in
            Account settings to save side-by-side comparisons of any tracked items.
          </p>
          <Link href="/account#experimental-features" className="button">
            Open Experimental settings
          </Link>
        </section>
      </main>
    );
  }

  return (
    <main>
      <SavedComparisons
        products={SAMPLE_PRODUCTS}
        watchSnapshots={SAMPLE_WATCH}
        initialComparisons={scenario === 'empty' ? [] : SAMPLE_COMPARISONS}
        previewLocalOnly
      />
    </main>
  );
}
