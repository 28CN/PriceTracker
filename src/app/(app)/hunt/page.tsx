import { redirect } from 'next/navigation';

import DiecastBoard from '@/components/DiecastBoard';
import diecastData from '@/data/diecast-board.json';
import { requireViewer } from '@/lib/auth';
import type { DiecastBoardData } from '@/lib/diecastBoard';
import { fetchLayoutPreferences } from '@/lib/layoutPreferences';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

export default async function HuntPage() {
  const viewer = await requireViewer('/hunt');
  if (viewer.isDemo) {
    redirect('/');
  }
  const prefs = await fetchLayoutPreferences(viewer.id);

  return (
    <DiecastBoard
      data={diecastData as DiecastBoardData}
      isPinnedInNav={prefs.experimental.diecastBoard}
      initialHiddenIds={prefs.diecastHidden}
    />
  );
}
