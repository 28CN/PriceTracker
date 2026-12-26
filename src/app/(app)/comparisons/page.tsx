import { Columns2 } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';

import SavedComparisons from '@/components/SavedComparisons';
import styles from '@/components/SavedComparisons.module.css';
import { requireViewer } from '@/lib/auth';
import { fetchLayoutPreferences } from '@/lib/layoutPreferences';
import { fetchProducts } from '@/lib/queries';
import {
  parseSavedComparisons,
  SAVED_COMPARISONS_PREFERENCE_KEY,
  type ComparisonWatchSnapshot
} from '@/lib/savedComparisons';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { ProductView } from '@/lib/types';
import { loadWatch } from '@/lib/watchData';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

export const metadata: Metadata = {
  title: 'Saved comparisons · PriceTracker',
  robots: { index: false, follow: false }
};

export default async function SavedComparisonsPage() {
  const viewer = await requireViewer('/comparisons');
  const prefs = await fetchLayoutPreferences(viewer.id);

  if (!prefs.experimental.savedCompare) {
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

  const supabase = await createServerSupabaseClient();
  const [watchOutcome, prefResult] = await Promise.all([
    loadWatch(supabase, viewer.id)
      .then((watch) => ({ ok: true as const, watch }))
      .catch(() => ({ ok: false as const, watch: null })),
    supabase
      .from('user_preferences')
      .select('value')
      .eq('user_id', viewer.id)
      .eq('key', SAVED_COMPARISONS_PREFERENCE_KEY)
      .maybeSingle()
  ]);

  let products: ProductView[] = [];
  let watchSnapshots: ComparisonWatchSnapshot[] = [];
  let loadError: string | null = null;

  if (watchOutcome.ok && watchOutcome.watch) {
    products = watchOutcome.watch.products;
    watchSnapshots = watchOutcome.watch.items.map((item) => ({
      id: item.id,
      usual: item.usual,
      saving: item.saving,
      verdict: item.verdict,
      allTimeLow: item.allTimeLow,
      position: item.position
    }));
  } else {
    try {
      products = await fetchProducts(supabase, viewer.id);
    } catch {
      loadError = 'Could not load your tracked items. Try again.';
    }
  }

  const initialComparisons = prefResult.error
    ? []
    : parseSavedComparisons(prefResult.data?.value);

  return (
    <main>
      {loadError ? (
        <div className="alert" role="alert">
          {loadError}
        </div>
      ) : (
        <SavedComparisons
          products={products}
          watchSnapshots={watchSnapshots}
          initialComparisons={initialComparisons}
          readOnly={viewer.isDemo}
        />
      )}
    </main>
  );
}
