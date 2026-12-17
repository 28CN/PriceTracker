import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import AuthPanel from '@/components/AuthPanel';
import { getViewer } from '@/lib/auth';
import { safeNextPath } from '@/lib/authValidation';
import { isEmailUiEnabled } from '@/lib/emailFeature';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Sign in · PriceTracker',
  robots: { index: false, follow: false }
};

export default async function LoginPage({
  searchParams
}: {
  searchParams: Promise<{
    next?: string;
    demo?: string;
    created?: string;
    reset?: string;
    deleted?: string;
  }>;
}) {
  const viewer = await getViewer();
  const { next, demo, created, reset, deleted } = await searchParams;
  // Someone already signed in (or a refresh that raced the sign-in) still goes
  // where they were headed, e.g. back to the /track picker, not to the dashboard.
  if (viewer) redirect(safeNextPath(next));
  const createdNotice =
    created === '1'
      ? isEmailUiEnabled()
        ? 'Account created. Sign in to start tracking.'
        : 'Account created. Sign in to start tracking. Email features are not available yet, so no verification email was sent.'
      : null;
  const resetNotice =
    reset === '1' ? 'Password updated. Sign in with your new password.' : null;
  const deletedNotice =
    deleted === '1' ? 'Your account and tracked data have been deleted.' : null;
  const demoNotice =
    demo === 'rate_limited'
      ? 'Lots of people are looking at the example right now. Please try again in a few minutes.'
      : demo === 'unavailable'
        ? 'The example isn’t available right now. Please try again later.'
        : null;

  return (
    <main className="auth-page">
      {demoNotice ? <p className="demo-notice" role="status">{demoNotice}</p> : null}
      {createdNotice ? <p className="demo-notice auth-created-notice" role="status">{createdNotice}</p> : null}
      {resetNotice ? <p className="demo-notice auth-created-notice" role="status">{resetNotice}</p> : null}
      {deletedNotice ? <p className="demo-notice" role="status">{deletedNotice}</p> : null}
      <AuthPanel mode="login" nextPath={next} />
    </main>
  );
}
