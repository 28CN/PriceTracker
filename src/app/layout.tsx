import type { Metadata, Viewport } from 'next';
import { Figtree } from 'next/font/google';
import { headers } from 'next/headers';
import { Suspense } from 'react';

import AmbientBackground from '@/components/AmbientBackground';
import CurrencyProvider from '@/components/CurrencyProvider';
import ExperimentalProvider from '@/components/ExperimentalProvider';
import PageTransition from '@/components/PageTransition';
import pageMotionStyles from '@/components/PageTransition.module.css';
import TopBar from '@/components/TopBar';
import { getViewer } from '@/lib/auth';
import {
  DEFAULT_EXPERIMENTAL_FEATURES,
  type ExperimentalFeatures
} from '@/lib/experimental';
import {
  fetchCachedFxRate,
  type DisplayCurrency,
  type FxRate
} from '@/lib/fx';
import { INSTALL_CAPTURE_SCRIPT } from '@/lib/installCapture';
import { fetchLayoutPreferences } from '@/lib/layoutPreferences';
import { getSiteUrl } from '@/lib/siteUrl';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { ThemeId } from '@/lib/theme';
import {
  themeBootstrapScript,
  themeOwnerMarker
} from '@/lib/themePreference';

import './globals.css';

// The database is in Tokyo. Functions stay there so each query is not a
// Pacific round trip. See docs/PERFORMANCE.md.
export const preferredRegion = 'hnd1';

const criticalFallbackCss = `
  :where(*){box-sizing:border-box}
  :where(html,body){margin:0;min-height:100%;background:#eef2f7;color:#182030}
  :where(body){font-family:Arial,sans-serif}
  :where(img){max-width:100%;height:auto}
  :where(.app-shell){position:relative;min-height:100vh;overflow:hidden}
  :where(.ambient-background){position:fixed;inset:0;z-index:-1;width:100%;height:100%;pointer-events:none}
  :where(.topbar-inner,.page){width:100%;max-width:1180px;margin-inline:auto}
  :where(.topbar-inner,.topbar-actions,.brand-link){display:flex;align-items:center}
  :where(.topbar-inner){justify-content:space-between;padding:12px 16px}
  :where(.topbar-actions,.brand-link){gap:8px}
  :where(.page){padding:20px 16px 56px}
  :where(.dashboard-hero,.dashboard-overview,.manage-hero,.category-section){overflow:hidden;border:1px solid #d5dde8;border-radius:18px;background:#f7f9fc}
  :where(.card){border:1px solid #d5dde8;border-radius:18px;background:#fff}
  :where(.dashboard-hero,.manage-hero){position:relative;padding:28px;margin-bottom:18px}
  :where(.dashboard-overview){display:flex;align-items:center;justify-content:space-between;gap:18px;padding:18px 22px;margin-bottom:18px}
  :where(.overview-actions,.target-summary,.account-slot){display:flex;align-items:center;gap:10px}
  :where(.target-summary,.account-slot){padding:10px;border:1px solid #dce3ed}
  :where(.hero-art){position:absolute;right:0;top:0;width:40%;max-width:420px;height:auto;opacity:.35}
  :where(.hero-copy,.hero-stats){position:relative;z-index:1}
  :where(.hero-stats){display:flex;gap:8px;flex-wrap:wrap;margin-top:18px}
  :where(.stat-card){padding:10px 12px;border:1px solid #dce3ed;border-radius:12px}
  :where(.category-board,.category-stack,.stack){display:grid;gap:14px}
  :where(.category-body,.card){padding:12px}
  :where(.product-thumb){display:block;width:76px;height:76px;object-fit:contain}
  :where(.empty-illustration){width:150px;height:auto}
  @media(max-width:760px){
    :where(.dashboard-hero,.manage-hero){padding:22px}
    :where(.dashboard-overview){display:grid;padding:18px}
    :where(.hero-art){width:230px;opacity:.2}
    :where(.product-thumb){width:64px;height:64px}
  }
  @media(prefers-color-scheme:dark){
    :where(html,body){background:#0e1410;color:#f1f4ed}
    :where(.dashboard-hero,.dashboard-overview,.manage-hero,.category-section,.card){background:#1a241e;border-color:#2d3b32}
  }
`;

const figtree = Figtree({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-sans'
});

export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  title: 'PriceTracker',
  description: 'Track Australian shop prices for the products you care about',
  applicationName: 'PriceTracker',
  icons: {
    icon: [{ url: '/favicon.svg', type: 'image/svg+xml' }],
    apple: [{ url: '/apple-touch-icon.png' }]
  },
  openGraph: {
    type: 'website',
    locale: 'en_AU',
    siteName: 'PriceTracker',
    title: 'PriceTracker',
    description: 'Track Australian shop prices for the products you care about'
  },
  twitter: {
    card: 'summary',
    title: 'PriceTracker',
    description: 'Track Australian shop prices for the products you care about'
  }
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  colorScheme: 'light dark',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#eef2f7' },
    { media: '(prefers-color-scheme: dark)', color: '#0e1410' }
  ]
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  let accountTheme: ThemeId | null = null;
  let accountCurrency: DisplayCurrency | null = null;
  let accountExperimental: ExperimentalFeatures = { ...DEFAULT_EXPERIMENTAL_FEATURES };
  let fxRate: FxRate | null = null;
  let owner: string | null = null;

  try {
    const marker = (await headers()).get('x-pt-auth');
    const userId = marker && marker !== 'anon' ? marker : null;
    const supabase = await createServerSupabaseClient();
    if (userId) {
      const [viewer, prefs, rate] = await Promise.all([
        getViewer(),
        fetchLayoutPreferences(userId),
        fetchCachedFxRate(supabase)
      ]);
      fxRate = rate;
      if (viewer && !viewer.isDemo) {
        owner = themeOwnerMarker(viewer.id);
        accountTheme = prefs.theme;
        accountCurrency = prefs.currency;
        accountExperimental = prefs.experimental;
      }
    } else {
      fxRate = await fetchCachedFxRate(supabase);
    }
  } catch {
    // Treat any lookup error as defaults so the layout never fails.
  }

  const themeScript = themeBootstrapScript(accountTheme, owner);

  return (
    <html lang="en-AU" className={figtree.variable} suppressHydrationWarning>
      <head>
        <style dangerouslySetInnerHTML={{ __html: criticalFallbackCss }} />
        {/* Keep theme-to-base mapping in sync with src/lib/theme.ts */}
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <script dangerouslySetInnerHTML={{ __html: INSTALL_CAPTURE_SCRIPT }} />
      </head>
      <body>
        <CurrencyProvider
          initialCurrency={accountCurrency}
          fxRate={fxRate}
          accountSync={Boolean(owner)}
        >
          <ExperimentalProvider
            initialExperimental={accountExperimental}
            accountSync={Boolean(owner)}
          >
            <div className={`app-shell ${pageMotionStyles.shellMotion}`}>
              <a className="skip-link" href="#main-content">
                Skip to content
              </a>
              <AmbientBackground />
              <TopBar initialTheme={accountTheme} initialThemeSynced={Boolean(owner)} />
              <PageTransition targetId="main-content" />
              <div id="main-content" className="page" tabIndex={-1}>
                <Suspense>{children}</Suspense>
              </div>
            </div>
          </ExperimentalProvider>
        </CurrencyProvider>
      </body>
    </html>
  );
}
