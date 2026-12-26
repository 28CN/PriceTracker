import { headers } from 'next/headers';

import DashboardWorkspace from '@/components/DashboardWorkspace';
import GuestLanding from '@/components/GuestLanding';
import { getViewer } from '@/lib/auth';
import type { CategoryLayout } from '@/lib/categoryLayout';
import { filterActiveCategories } from '@/lib/categoryName';
import type { FollowsResponse } from '@/lib/follows';
import { loadFollows } from '@/lib/followsData';
import { fetchLayoutPreferences } from '@/lib/layoutPreferences';
import { groupProductsByCategory } from '@/lib/productSort';
import { fetchCategories, fetchProducts } from '@/lib/queries';
import { rememberServerTiming } from '@/lib/installServerTiming';
import { serverTimingHeader } from '@/lib/serverTiming';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { CategoryView, ProductView } from '@/lib/types';

// Prices change behind the scenes, so never serve a cached snapshot. Marking the
// route dynamic is not enough on its own: Vercel's Data Cache would still answer
// the Supabase queries from an old snapshot, and it outlives redeploys.
export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

async function loadInitialFollows(
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>,
  userId: string
): Promise<FollowsResponse | undefined> {
  try {
    const result = await loadFollows(supabase, userId);
    if (!result.ok) {
      console.error('[home] follows load failed:', result.error);
      return undefined;
    }
    return result.data;
  } catch (error) {
    console.error('[home] follows load failed:', error instanceof Error ? error.message : error);
    return undefined;
  }
}

async function loadList(userId: string) {
  const supabase = await createServerSupabaseClient();
  const [products, categories, prefs, initialFollows] = await Promise.all([
    fetchProducts(supabase, userId),
    fetchCategories(supabase, userId),
    fetchLayoutPreferences(userId),
    loadInitialFollows(supabase, userId)
  ]);
  return { products, categories, layout: prefs.categoryLayout, initialFollows };
}

export default async function HomePage() {
  const started = performance.now();
  const headerList = await headers();
  const authMs = Number(headerList.get('x-pt-auth-ms') || 0);
  const requestId = headerList.get('x-pt-req') || '';
  const marker = headerList.get('x-pt-auth');

  if (marker === 'anon') {
    rememberServerTiming(requestId, serverTimingHeader({ auth: authMs, list: 0, render: performance.now() - started }));
    return <GuestLanding />;
  }

  const listStarted = performance.now();
  // Profile and the product list both need the database. Start them together.
  const viewerPromise = getViewer();
  let products: ProductView[] = [];
  let categories: CategoryView[] = [];
  let loadError: string | null = null;
  let layout: CategoryLayout | null = null;
  let initialFollows: FollowsResponse | undefined;

  try {
    if (marker) {
      const [loaded] = await Promise.all([loadList(marker), viewerPromise]);
      products = loaded.products;
      categories = loaded.categories;
      layout = loaded.layout;
      initialFollows = loaded.initialFollows;
    }
  } catch (error) {
    console.error('[home] load failed:', error instanceof Error ? error.message : error);
    loadError = 'Could not load your products right now. Try again.';
  }

  const viewer = await viewerPromise;
  if (!marker && viewer) {
    try {
      const loaded = await loadList(viewer.id);
      products = loaded.products;
      categories = loaded.categories;
      layout = loaded.layout;
      initialFollows = loaded.initialFollows;
    } catch (error) {
      console.error('[home] load failed:', error instanceof Error ? error.message : error);
      loadError = 'Could not load your products right now. Try again.';
    }
  }
  const listMs = performance.now() - listStarted;
  rememberServerTiming(
    requestId,
    serverTimingHeader({ auth: authMs, list: viewer ? listMs : 0, render: performance.now() - started - (viewer ? listMs : 0) })
  );
  if (!viewer) return <GuestLanding />;

  const groups = groupProductsByCategory(products);
  const activeCategories = filterActiveCategories(categories, products);

  return (
    <DashboardWorkspace
      products={products}
      categories={activeCategories}
      groups={groups}
      savedLayout={layout}
      isDemo={viewer.isDemo}
      accountHref={viewer.isDemo ? null : '/account'}
      loadError={loadError}
      initialFollows={initialFollows}
    />
  );
}
