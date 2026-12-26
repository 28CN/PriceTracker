import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import ManageWorkspace from '@/components/ManageWorkspace';
import { loadArchivedProducts, type ArchivedProductView } from '@/lib/archivedProducts';
import { requireViewer } from '@/lib/auth';
import { filterActiveCategories } from '@/lib/categoryName';
import { fetchCategories, fetchProducts } from '@/lib/queries';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { CategoryView, ProductView } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

export const metadata: Metadata = {
  title: 'Manage products · PriceTracker',
  robots: { index: false, follow: false }
};

export default async function ManagePage() {
  const viewer = await requireViewer('/manage');
  // Demo is read-only: there is nothing to manage.
  if (viewer.isDemo) redirect('/');
  const supabase = await createServerSupabaseClient();
  let categories: CategoryView[] = [];
  let products: ProductView[] = [];
  let archivedProducts: ArchivedProductView[] = [];
  let loadError: string | null = null;

  try {
    [categories, products] = await Promise.all([
      fetchCategories(supabase, viewer.id),
      fetchProducts(supabase, viewer.id, { includeCheckStates: false })
    ]);
    archivedProducts = await loadArchivedProducts(supabase, viewer.id, categories);
  } catch (error) {
    console.error('[manage] load failed:', error instanceof Error ? error.message : error);
    loadError = 'Could not load your list right now. Try again.';
  }

  const activeCategories = filterActiveCategories(categories, products);

  return (
    <main>
      <section className="manage-hero">
        <div>
          <h1>Add and edit products</h1>
        </div>
      </section>

      {loadError ? (
        <div className="alert" style={{ marginTop: 12 }}>
          {loadError}
        </div>
      ) : null}

      <ManageWorkspace
        categories={activeCategories}
        products={products}
        archivedProducts={archivedProducts}
        readOnly={viewer.isDemo}
      />
    </main>
  );
}
