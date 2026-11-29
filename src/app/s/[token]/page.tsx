import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { after } from 'next/server';
import { cache } from 'react';

import CategoryList from '@/components/CategoryList';
import DashboardHero from '@/components/DashboardHero';
import { groupProductsByCategory } from '@/lib/productSort';
import { fetchProducts } from '@/lib/queries';
import { hashShareToken, isShareTokenShape, shouldTouchLastViewed } from '@/lib/shareLink';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import type { ProductView } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

type PageProps = { params: Promise<{ token: string }> };

type ShareLinkRow = {
  id: string;
  owner_id: string;
  last_viewed_at: string | null;
};

type OwnerProfile = {
  display_name: string | null;
  username: string;
  bio: string | null;
};

const findLiveShareLink = cache(async (token: string): Promise<ShareLinkRow | null> => {
  if (!isShareTokenShape(token)) return null;
  const admin = createAdminSupabaseClient();
  const { data, error } = await admin
    .from('share_links')
    .select('id, owner_id, last_viewed_at')
    .eq('token_hash', hashShareToken(token))
    .is('revoked_at', null)
    .maybeSingle();
  if (error) {
    console.error('[share link] could not look up link:', error.message);
    return null;
  }
  const row = data as ShareLinkRow | null;
  return row?.owner_id ? row : null;
});

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { token } = await params;
  const shareLink = await findLiveShareLink(token);
  if (!shareLink) notFound();
  return {
    title: 'Shared list · PriceTracker',
    robots: { index: false, follow: false }
  };
}

export default async function SharedListPage({ params }: PageProps) {
  const { token } = await params;
  const shareLink = await findLiveShareLink(token);
  if (!shareLink) notFound();

  const admin = createAdminSupabaseClient();
  if (shouldTouchLastViewed(shareLink.last_viewed_at)) {
    after(async () => {
      try {
        await admin
          .from('share_links')
          .update({ last_viewed_at: new Date().toISOString() })
          .eq('id', shareLink.id)
          .is('revoked_at', null);
      } catch {
        // Best-effort timestamp update; ignore errors.
      }
    });
  }

  const [profileResult, products] = await Promise.all([
    admin
      .from('profiles')
      .select('display_name, username, bio')
      .eq('id', shareLink.owner_id)
      .maybeSingle(),
    fetchProducts(admin, shareLink.owner_id).catch((error) => {
      console.error('[share link] could not load products:', error);
      return [] as ProductView[];
    })
  ]);

  const profile = profileResult.data as OwnerProfile | null;
  const name = profile?.display_name || profile?.username || '';
  const groups = groupProductsByCategory(products);

  return (
    <main>
      <DashboardHero
        products={products}
        accountHref={null}
        title={name ? `${name}'s tracked prices` : 'Tracked prices'}
      />
      {profile?.bio ? <p className="public-profile-bio">{profile.bio}</p> : null}
      {products.length > 0 ? (
        <CategoryList groups={groups} savedLayout={null} readOnly />
      ) : (
        <div className="card empty">
          <h2>No tracked products yet</h2>
          <p className="hint">Nothing on this list yet.</p>
        </div>
      )}
    </main>
  );
}
