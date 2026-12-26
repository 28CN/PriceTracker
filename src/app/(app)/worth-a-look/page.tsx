import { Star } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';

import DealsWorthALook from '@/components/DealsWorthALook';
import styles from '@/components/DealsWorthALook.module.css';
import { requireViewer } from '@/lib/auth';
import { matchDeals } from '@/lib/dealMatch';
import { updatedAgoLabel, type DealRow, type FeedStatusRow } from '@/lib/deals';
import { DEAL_ROW_COLUMNS, loadBrandPrefs } from '@/lib/dealsForYou';
import { buildDealsWorthALook } from '@/lib/dealsWorthALook';
import { fetchLayoutPreferences } from '@/lib/layoutPreferences';
import type { PricePoint } from '@/lib/priceInsight';
import { fetchProducts } from '@/lib/queries';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { ProductView } from '@/lib/types';
import { computeUsualPrice } from '@/lib/usualPrice';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

export const metadata: Metadata = {
  title: 'Deals worth a look · PriceTracker',
  robots: { index: false, follow: false }
};

type DailyMinRow = {
  product_id: string;
  day: string;
  min_price: number | string;
};

export default async function DealsWorthALookPage() {
  const viewer = await requireViewer('/worth-a-look');
  const prefs = await fetchLayoutPreferences(viewer.id);

  if (!prefs.experimental.dealsWorthALook) {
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

  const supabase = await createServerSupabaseClient();
  const now = Date.now();

  // Strictly read-only queries against stored Supabase rows; never fetches OzBargain.
  const [dealsResult, statusResult, products, brandPrefs] = await Promise.all([
    supabase
      .from('ozb_deals')
      .select(DEAL_ROW_COLUMNS)
      .eq('is_expired', false)
      .order('posted_at', { ascending: false })
      .limit(400),
    supabase.from('ozb_feed_status').select('shop, last_ok_at, last_attempt_at'),
    fetchProducts(supabase, viewer.id, { includeCheckStates: false }).catch(
      () => [] as ProductView[]
    ),
    loadBrandPrefs(supabase, viewer.id)
  ]);

  if (dealsResult.error) {
    return (
      <main className={styles.page}>
        <div className="alert" role="alert">
          Could not load saved deals. Try again.
        </div>
      </main>
    );
  }

  const deals = (dealsResult.data ?? []) as DealRow[];
  const statuses = (statusResult.data ?? []) as FeedStatusRow[];

  // Compute real usual prices only for tracked items that actually matched a deal.
  const matchableProducts = products.map((product) => ({
    id: product.id,
    name: product.name,
    categoryName: product.categoryName,
    links: product.links.filter((link) => link.isActive).map((link) => ({ url: link.url }))
  }));
  const prelimMatches = matchDeals(deals, matchableProducts, brandPrefs);
  const matchedProductIds = [
    ...new Set(
      [...prelimMatches.values()].flatMap((entry) =>
        entry.kind === 'item' ? [entry.id] : []
      )
    )
  ];

  const usualByProductId = new Map<string, number>();
  if (matchedProductIds.length > 0) {
    const fromDay = new Date(now - 90 * 86_400_000).toISOString().slice(0, 10);
    const { data: dailyData } = await supabase
      .from('price_link_daily')
      .select('product_id, day, min_price')
      .in('product_id', matchedProductIds)
      .gte('day', fromDay)
      .order('day', { ascending: true });

    const byProduct = new Map<string, PricePoint[]>();
    for (const row of (dailyData ?? []) as DailyMinRow[]) {
      const price = Number(row.min_price);
      if (!Number.isFinite(price)) continue;
      const list = byProduct.get(row.product_id) ?? [];
      list.push({ at: `${row.day}T00:00:00.000Z`, price });
      byProduct.set(row.product_id, list);
    }

    const nowDate = new Date(now);
    for (const [productId, points] of byProduct) {
      const computed = computeUsualPrice(points, { now: nowDate });
      if (!computed.lowConfidence && computed.currentUsual !== null) {
        usualByProductId.set(productId, computed.currentUsual);
      }
    }
  }

  const view = buildDealsWorthALook({
    deals,
    products,
    prefs: brandPrefs,
    usualByProductId,
    now
  });

  const lastOk = statuses.reduce<string | null>(
    (latest, row) =>
      row.last_ok_at && (!latest || row.last_ok_at > latest) ? row.last_ok_at : latest,
    null
  );

  const updated = lastOk
    ? {
        at: lastOk,
        label: updatedAgoLabel(lastOk, now),
        exact: new Date(lastOk).toLocaleString('en-AU', {
          timeZone: 'Australia/Perth',
          dateStyle: 'medium',
          timeStyle: 'short'
        })
      }
    : null;

  return (
    <main>
      <DealsWorthALook view={view} updated={updated} />
    </main>
  );
}
