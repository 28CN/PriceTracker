import type { Metadata } from 'next';

import RecoveryPanel from '@/components/RecoveryPanel';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Choose new password · PriceTracker',
  robots: { index: false, follow: false }
};

export default async function ResetPasswordPage({
  searchParams
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  return (
    <main className="auth-page">
      <RecoveryPanel mode="reset" token={token || ''} />
    </main>
  );
}
