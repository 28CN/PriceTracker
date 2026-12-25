import type { Metadata } from 'next';
import Link from 'next/link';

import ExtensionConnectClient from '@/components/ExtensionConnectClient';
import { requireViewer } from '@/lib/auth';
import { buildAuthSwitchHref } from '@/lib/authValidation';
import { connectPathFor, connectReturnPath } from '@/lib/extensionReturn';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

export const metadata: Metadata = {
  title: 'Connect extension · PriceTracker',
  robots: { index: false, follow: false }
};

export default async function ExtensionConnectPage({
  searchParams
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const { next } = await searchParams;
  const connectPath = connectPathFor(next);
  // Signed out: login brings the person back here with `next` kept, and once the
  // extension is connected they continue to `next` (same-site paths only).
  const viewer = await requireViewer(connectPath);

  if (viewer.isDemo) {
    return (
      <main className="about-page">
        <section className="about-section glass-surface" role="status">
          <h1>Connect extension</h1>
          <p>
            The example list is view-only and cannot connect a browser extension. Sign in to your own account to connect.
          </p>
          <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap', marginTop: 'var(--space-3)' }}>
            <Link className="button primary" href={buildAuthSwitchHref('/register', connectPath)}>
              Create account
            </Link>
            <Link className="button secondary" href="/">
              Back to list
            </Link>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="about-page">
      <ExtensionConnectClient username={viewer.username} next={connectReturnPath(next)} />
    </main>
  );
}
