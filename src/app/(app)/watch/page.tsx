import type { Metadata } from 'next';

import InfoTip from '@/components/InfoTip';
import PriceWatch from '@/components/PriceWatch';
import { requireViewer } from '@/lib/auth';
import { buildCatalogueHighlights, emptyCatalogueHighlights } from '@/lib/catalogueHighlights';
import { loadCatalogueDealInputs } from '@/lib/catalogueHighlightsData';
import { loadPurchases, type Purchase } from '@/lib/purchases';
import { restockSuggestions } from '@/lib/restock';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { loadWatch, type WatchView } from '@/lib/watchData';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

export const metadata: Metadata = {
  title: 'Price watch · PriceTracker',
  robots: { index: false, follow: false }
};

export default async function WatchPage() {
  const viewer = await requireViewer('/watch');
  const supabase = await createServerSupabaseClient();

  const [watchOutcome, purchases, catalogueInputs] = await Promise.all([
    loadWatch(supabase, viewer.id).then(
      (data): { view: WatchView; loadError: false } => ({ view: data, loadError: false }),
      (): { view: null; loadError: true } => ({ view: null, loadError: true })
    ),
    // The sample list has no purchase log.
    viewer.isDemo ? Promise.resolve([] as Purchase[]) : loadPurchases(supabase, viewer.id),
    loadCatalogueDealInputs(supabase, viewer.id).catch(() => ({ deals: [], prefs: [] }))
  ]);

  const { view, loadError } = watchOutcome;
  const restock = restockSuggestions(purchases);
  const catalogueHighlights = view
    ? buildCatalogueHighlights({
        deals: catalogueInputs.deals,
        products: view.products,
        prefs: catalogueInputs.prefs,
        watchItems: view.items
      })
    : emptyCatalogueHighlights();

  return (
    <main className="watch-page">
      <header className="watch-head">
        <h1 className="watch-title">
          Price watch
          <InfoTip label="About Price watch">
            From your saved price history. Sale rhythms need a few months of checks.
          </InfoTip>
        </h1>
      </header>

      {loadError || !view ? (
        <div className="alert" role="alert">
          Could not load prices. Try again.
        </div>
      ) : (
        <PriceWatch
          view={view}
          purchases={purchases}
          restock={restock}
          catalogueHighlights={catalogueHighlights}
        />
      )}
    </main>
  );
}
