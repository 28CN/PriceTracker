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
  searchParams: Promise<{ next?: string }>;
}) {
  const viewer = await getViewer();
  const { next } = await searchParams;
  if (viewer) redirect(safeNextPath(next));

  return (
    <main className="auth-page">
      <AuthPanel mode="register" nextPath={next} />
    </main>
  );
}
