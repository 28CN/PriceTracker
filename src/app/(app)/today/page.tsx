import type { Metadata } from 'next';

import InfoTip from '@/components/InfoTip';
import PocketView from '@/components/PocketView';
import { requireViewer } from '@/lib/auth';
import { returnPathWithParams } from '@/lib/authValidation';
import { loadCollectionMarks, type CollectionMark } from '@/lib/collection';
import { buildPocketView } from '@/lib/pocketView';
import { loadPurchases, type Purchase } from '@/lib/purchases';
import { restockSuggestions } from '@/lib/restock';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { loadWatch, type WatchView } from '@/lib/watchData';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

export const metadata: Metadata = {
  title: 'At a shop · PriceTracker',
  robots: { index: false, follow: false }
};

export default async function TodayPage({
  searchParams
}: {
  searchParams?: Promise<{ shop?: string | string[] }>;
}) {
  const params = searchParams ? await searchParams : undefined;
  const viewer = await requireViewer(returnPathWithParams('/today', params ?? {}, ['shop']));
  const supabase = await createServerSupabaseClient();
  const rawShop = Array.isArray(params?.shop) ? params?.shop[0] : params?.shop;
  const initialShop = typeof rawShop === 'string' && rawShop.trim() !== '' ? rawShop.trim() : null;

  const [watchOutcome, purchases, collectionMarks] = await Promise.all([
    loadWatch(supabase, viewer.id).then(
      (data): { view: WatchView; loadError: false } => ({ view: data, loadError: false }),
      (): { view: null; loadError: true } => ({ view: null, loadError: true })
    ),
    viewer.isDemo ? Promise.resolve([] as Purchase[]) : loadPurchases(supabase, viewer.id),
    viewer.isDemo ? Promise.resolve([] as CollectionMark[]) : loadCollectionMarks(supabase, viewer.id)
  ]);

  const { view: watch, loadError } = watchOutcome;
  const pocket = watch
    ? buildPocketView({
        products: watch.products,
        watchItems: watch.items,
        restockSuggestions: restockSuggestions(purchases),
        collectionMarks
      })
    : null;

  return (
    <main className="watch-page pocket-page">
      <header className="watch-head">
        <h1 className="watch-title">
          At a shop
          <InfoTip label="About At a shop">
            Pick the shop you are in to see items below goal, worth buying now, due for restock, or wanted.
          </InfoTip>
        </h1>
      </header>

      {loadError || !pocket ? (
        <div className="alert" role="alert">
          Could not load your shop list. Try again.
        </div>
      ) : (
        <PocketView view={pocket} readOnly={viewer.isDemo} initialShop={initialShop} />
      )}
    </main>
  );
}
