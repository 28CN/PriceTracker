import type { Metadata } from 'next';

import VerifyEmailPanel from '@/components/VerifyEmailPanel';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Verify email · PriceTracker',
  robots: { index: false, follow: false }
};

export default async function VerifyEmailPage({
  searchParams
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  return (
    <main className="auth-page">
      <VerifyEmailPanel token={token || ''} />
    </main>
  );
}
