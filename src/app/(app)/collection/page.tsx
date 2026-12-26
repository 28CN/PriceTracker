import type { Metadata } from 'next';
import Link from 'next/link';

import CollectionView from '@/components/CollectionView';
import InfoTip from '@/components/InfoTip';
import PipArt from '@/components/PipArt';
import { requireViewer } from '@/lib/auth';
import { loadCollectionMarks, type CollectionMark } from '@/lib/collection';
import { fetchProducts } from '@/lib/queries';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { ProductView } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

export const metadata: Metadata = {
  title: 'Collection · PriceTracker',
  robots: { index: false, follow: false }
};

export default async function CollectionPage() {
  const viewer = await requireViewer('/collection');

  if (viewer.isDemo) {
    return (
      <main className="watch-page">
        <header className="watch-head">
          <h1 className="watch-title">
            Collection
            <InfoTip label="About Collection">
              Mark items you own or want, group them by brand and case or wave, and see price per car.
            </InfoTip>
          </h1>
        </header>

        <section className="watch-empty glass-surface empty-with-art spot-collection">
          <PipArt scene="pip-collector-car" height={184} className="pip-art-spot" />
          <div className="empty-art-copy">
            <p>The example list cannot be changed. Create your own list to mark items Owned or Wanted.</p>
            <div className="collection-empty-actions">
              <Link className="button primary" href="/register">
                Make my own list
              </Link>
            </div>
          </div>
        </section>
      </main>
    );
  }

  const supabase = await createServerSupabaseClient();
  let products: ProductView[] = [];
  let marks: CollectionMark[] = [];
  let loadError = false;

  try {
    [products, marks] = await Promise.all([
      fetchProducts(supabase, viewer.id),
      loadCollectionMarks(supabase, viewer.id)
    ]);
  } catch {
    loadError = true;
  }

  return <CollectionView products={products} marks={marks} loadError={loadError} />;
}
