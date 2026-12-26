import type { Metadata } from 'next';

import ActivityFeed from '@/components/ActivityFeed';
import InfoTip from '@/components/InfoTip';
import { parseActivityKind } from '@/lib/activity';
import { loadActivity } from '@/lib/activityData';
import { requireViewer } from '@/lib/auth';
import { returnPathWithParams } from '@/lib/authValidation';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

export const metadata: Metadata = {
  title: 'Activity · PriceTracker',
  robots: { index: false, follow: false }
};

export default async function ActivityPage({
  searchParams
}: {
  searchParams: Promise<{ kind?: string | string[] }>;
}) {
  const params = await searchParams;
  const viewer = await requireViewer(returnPathWithParams('/activity', params, ['kind']));
  const supabase = await createServerSupabaseClient();
  const now = new Date();
  const activeKind = parseActivityKind(params.kind);
  const view = await loadActivity(supabase, viewer.id, now);

  return (
    <main className="watch-page">
      <header className="watch-head">
        <h1 className="watch-title">
          Activity
          <InfoTip label="About Activity">
            Price drops, goals reached, new finds and items back in stock from the last 30 days.
          </InfoTip>
        </h1>
      </header>

      <ActivityFeed
        entries={view.entries}
        products={view.products}
        activeKind={activeKind}
        now={now}
      />
    </main>
  );
}
