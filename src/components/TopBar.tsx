import { Settings2 } from 'lucide-react';
import BrandMark from '@/components/BrandMark';
import Link from 'next/link';
import { Suspense } from 'react';

import { getViewer } from '@/lib/auth';
import type { ThemeId } from '@/lib/theme';

import AccountMenu from './AccountMenu';
import BrandLogo from './BrandLogo';
import ExitDemoButton from './ExitDemoButton';
import MainNav from './MainNav';
import NotificationsBell from './NotificationsBell';
import RefreshButton from './RefreshButton';
import SignInLink from './SignInLink';
import ThemeToggle from './ThemeToggle';

export default async function TopBar({
  initialTheme = null,
  initialThemeSynced = false
}: {
  initialTheme?: ThemeId | null;
  initialThemeSynced?: boolean;
} = {}) {
  const viewer = await getViewer();

  return (
    <>
    <header className="topbar">
      <div className="topbar-inner">
        {viewer?.isDemo ? (
          <ExitDemoButton className="brand-link brand-exit" label="Leave the sample and go to PriceTracker home">
          <span className="brand-mark" aria-hidden="true">
            <BrandMark />
          </span>
          <span className="brand">
            Price<span>Tracker</span>
          </span>
          </ExitDemoButton>
        ) : (
          <BrandLogo />
        )}
        <MainNav signedIn={Boolean(viewer)} placement="top" />
        <div className="topbar-actions">
          {viewer?.isDemo ? null : viewer ? (
            <Link className="button topbar-manage" href="/manage">
              <Settings2 size={16} aria-hidden="true" />
              Manage
            </Link>
          ) : (
            <Suspense
              fallback={
                <Link className="button topbar-signin" href="/login">
                  Sign in
                </Link>
              }
            >
              <SignInLink />
            </Suspense>
          )}
          <ThemeToggle
            accountSync={Boolean(viewer && !viewer.isDemo)}
            initialTheme={initialTheme}
            initialThemeSynced={initialThemeSynced}
          />
          {viewer ? <NotificationsBell /> : null}
          {viewer?.isAdmin ? <RefreshButton /> : null}
          {viewer ? (
            <AccountMenu
              username={viewer.username}
              displayName={viewer.displayName}
              publicSlug={viewer.watchlistPublic ? viewer.publicSlug : null}
              hideSettings={viewer.isDemo}
            />
          ) : null}
        </div>
      </div>
      {viewer?.isDemo ? (
        <div className="demo-banner" role="status">
          <span className="demo-banner-text">You&rsquo;re looking at a sample watchlist.</span>
          <span className="demo-banner-actions">
            <Link className="demo-banner-cta" href="/register">Make my own list</Link>
            <ExitDemoButton />
          </span>
        </div>
      ) : null}
    </header>
    <MainNav signedIn={Boolean(viewer)} placement="bottom" />
    </>
  );
}
