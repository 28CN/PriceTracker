import { redirect } from 'next/navigation';

import DiecastBoard from '@/components/DiecastBoard';
import diecastData from '@/data/diecast-board.json';
import { requireViewer } from '@/lib/auth';
import type { DiecastBoardData } from '@/lib/diecastBoard';
import { DIECAST_HIDDEN_PREFERENCE_KEY, parseDiecastHidden } from '@/lib/diecastHidden';
import { fetchLayoutPreferences } from '@/lib/layoutPreferences';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

export default async function HuntPage() {
  const viewer = await requireViewer('/hunt');
  if (viewer.isDemo) {
    redirect('/');
  }
  const supabase = await createServerSupabaseClient();
  const [prefs, hiddenResult] = await Promise.all([
    fetchLayoutPreferences(viewer.id),
    supabase
      .from('user_preferences')
      .select('value')
      .eq('user_id', viewer.id)
      .eq('key', DIECAST_HIDDEN_PREFERENCE_KEY)
      .maybeSingle()
  ]);

  const initialHiddenIds = hiddenResult.error
    ? []
    : parseDiecastHidden(hiddenResult.data?.value);

  return (
    <DiecastBoard
      data={diecastData as DiecastBoardData}
      isPinnedInNav={prefs.experimental.diecastBoard}
      initialHiddenIds={initialHiddenIds}
    />
  );
}
