import type { Metadata } from 'next';

import UnsubscribePanel from '@/components/UnsubscribePanel';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Email preferences · PriceTracker',
  robots: { index: false, follow: false }
};

export default async function UnsubscribePage({
  searchParams
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  return (
    <main className="auth-page">
      <UnsubscribePanel token={token || ''} />
    </main>
  );
}
