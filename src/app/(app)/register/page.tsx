import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import AuthPanel from '@/components/AuthPanel';
import { getViewer } from '@/lib/auth';
import { safeNextPath } from '@/lib/authValidation';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Create account · PriceTracker',
  robots: { index: false, follow: false }
};

export default async function RegisterPage({
  searchParams
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const viewer = await getViewer();
  const { next } = await searchParams;
  const rawNext = Array.isArray(next) ? next[0] : next;
  const safeNext = rawNext ? safeNextPath(rawNext) : undefined;
  if (viewer) redirect(safeNextPath(rawNext));

  return (
    <main className="auth-page">
      <AuthPanel mode="register" nextPath={safeNext && safeNext !== '/' ? safeNext : undefined} />
    </main>
  );
}
