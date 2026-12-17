import type { Metadata } from 'next';

import RecoveryPanel from '@/components/RecoveryPanel';

export const metadata: Metadata = {
  title: 'Forgot password · PriceTracker',
  robots: { index: false, follow: false }
};

export default function ForgotPasswordPage() {
  return (
    <main className="auth-page">
      <RecoveryPanel mode="request" />
    </main>
  );
}
