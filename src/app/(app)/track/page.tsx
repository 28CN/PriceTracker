import type { Metadata } from 'next';
import Link from 'next/link';

import TrackPicker from '@/components/TrackPicker';
import TrackPopupStyle, { TRACK_POPUP_CLASS } from '@/components/TrackPopupStyle';
import { filterOutArchived, loadArchivedProductIds } from '@/lib/archivedProducts';
import { requireViewer } from '@/lib/auth';
import { filterActiveCategories } from '@/lib/categoryName';
import { fetchCategories } from '@/lib/queries';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import {
  extractTrackUrl,
  parseTrackFrom,
  parseTrackImage,
  parseTrackPrice,
  suggestedName,
  trackPathFor,
  type TrackCandidate,
  type TrackParams
} from '@/lib/trackLink';
import type { CategoryView } from '@/lib/types';

import styles from './Track.module.css';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

export const metadata: Metadata = {
  title: 'Track product · PriceTracker',
  robots: { index: false, follow: false }
};

type RawCandidateRow = {
  id: string;
  name: string;
  category_id: string | null;
  image_url: string | null;
  created_at: string | null;
  tracked_links:
    | Array<{
        id: string;
        url: string | null;
        retailer: string | null;
        image_url: string | null;
      }>
    | null;
};

export default async function TrackPage({
  searchParams
}: {
  searchParams: Promise<TrackParams>;
}) {
  const params = await searchParams;
  const viewer = await requireViewer(trackPathFor(params));
  const popupMode = parseTrackFrom(params.from) === 'ext';

  const url = extractTrackUrl(params);
  if (!url) {
    return (
      <main className={popupMode ? TRACK_POPUP_CLASS : undefined}>
        {popupMode ? <TrackPopupStyle /> : null}
        <div className={`${styles.shell}${popupMode ? ` ${styles.shellPopup}` : ''}`}>
          <header className={styles.header}>
            <h1 className={styles.title}>Track in PriceTracker</h1>
          </header>
          <section className={styles.statusCard} role="status">
            <h2 className={styles.statusTitle}>No shop link found</h2>
            <p className={styles.statusBody}>
              Open a product page in a shop and share it here, or paste a link on the Add page.
            </p>
            <div className={styles.actionRow}>
              {popupMode ? (
                <a href="/add" target="_blank" rel="noopener" className={styles.primaryBtn}>
                  Go to Add
                </a>
              ) : (
                <Link href="/add" className={styles.primaryBtn}>
                  Go to Add
                </Link>
              )}
            </div>
          </section>
        </div>
      </main>
    );
  }

  const name = suggestedName(params);
  const imageUrl = parseTrackImage(params.image);
  const price = parseTrackPrice(params.price);

  const supabase = await createServerSupabaseClient();
  let candidates: TrackCandidate[] = [];
  let categories: CategoryView[] = [];
  let loadError: string | null = null;

  try {
    const [productsRes, fetchedCategories, archivedIds] = await Promise.all([
      supabase
        .from('products')
        .select('id, name, category_id, image_url, created_at, tracked_links(id, url, retailer, image_url, removed_at)')
        .eq('owner_id', viewer.id)
        .order('created_at', { ascending: false })
        .limit(300),
      fetchCategories(supabase, viewer.id),
      loadArchivedProductIds(supabase, viewer.id)
    ]);

    if (productsRes.error) {
      console.error('[track] load failed:', productsRes.error.message);
      loadError = 'Could not load your list right now. Try again.';
      categories = fetchedCategories;
    } else {
      const rows = filterOutArchived(
        (productsRes.data ?? []) as unknown as RawCandidateRow[],
        archivedIds
      );
      candidates = rows.map((row) => ({
        id: row.id,
        name: row.name,
        imageUrl: row.image_url ?? null,
        createdAt: row.created_at ?? null,
        links: (row.tracked_links ?? [])
          .filter((link) => !(link as { removed_at?: string | null }).removed_at)
          .filter((link): link is { id: string; url: string; retailer: string | null; image_url: string | null } =>
            Boolean(link.url)
          )
          .map((link) => ({
            id: link.id,
            url: link.url,
            retailer: link.retailer ?? '',
            imageUrl: link.image_url ?? null
          }))
      }));
      categories = filterActiveCategories(
        fetchedCategories,
        rows.map((row) => ({ categoryId: row.category_id }))
      );
    }
  } catch (error) {
    console.error('[track] load failed:', error instanceof Error ? error.message : error);
    loadError = 'Could not load your list right now. Try again.';
  }

  return (
    <main className={popupMode ? TRACK_POPUP_CLASS : undefined}>
      {popupMode ? <TrackPopupStyle /> : null}
      {loadError ? (
        <div className={`${styles.shell}${popupMode ? ` ${styles.shellPopup}` : ''}`}>
          <div className={`${styles.notice} ${styles.noticeError}`} role="alert">
            <span>{loadError}</span>
          </div>
        </div>
      ) : null}
      <TrackPicker
        url={url}
        initialName={name}
        imageUrl={imageUrl}
        price={price}
        candidates={candidates}
        categories={categories}
        readOnly={viewer.isDemo}
        popupMode={popupMode}
      />
    </main>
  );
}
