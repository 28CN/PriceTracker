import type { Metadata } from 'next';
import { Bell, CheckCircle2, Clock, Eye, Mail, Settings } from 'lucide-react';
import AccountSettings, { type AccountSettingsData } from '@/components/AccountSettings';
import AdminMfaPanel from '@/components/AdminMfaPanel';
import CategoryPrivacyControls from '@/components/CategoryPrivacyControls';
import ExtensionTokensSection, { type ExtensionTokenItem } from '@/components/ExtensionTokensSection';
import InfoTip from '@/components/InfoTip';
import type { ShareLinkStatus } from '@/components/PartnerLinkSection';
import { requireViewer } from '@/lib/auth';
import { fetchCategories } from '@/lib/queries';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import Link from 'next/link';
import { redirect } from 'next/navigation';

function describeLatestAlert(
  alert: { status: string; sent_at: string | null; created_at: string } | null
): string {
  if (!alert) return 'No goal price email queued yet.';
  if (alert.status === 'sent' && alert.sent_at) {
    const sent = new Date(alert.sent_at);
    const when = Number.isNaN(sent.getTime())
      ? alert.sent_at
      : sent.toLocaleString('en-AU', { timeZone: 'Australia/Sydney' });
    return `Last goal email sent ${when}.`;
  }
  if (alert.status === 'pending' || alert.status === 'retry') {
    return 'Next goal email is queued.';
  }
  if (alert.status === 'processing') return 'Goal email is sending now.';
  if (alert.status === 'failed') return 'Last goal email failed to send.';
  if (alert.status === 'cancelled') return 'Last goal email was cancelled.';
  return `Last goal email: ${alert.status}.`;
}

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

export const metadata: Metadata = {
  title: 'Account · PriceTracker',
  robots: { index: false, follow: false }
};

export default async function AccountPage({
  searchParams
}: {
  searchParams: Promise<{ security?: string }>;
}) {
  const viewer = await requireViewer('/account');
  // Demo is read-only: no settings to change.
  if (viewer.isDemo) redirect('/');
  const { security } = await searchParams;
  const securityRequired = security === 'required';
  const supabase = await createServerSupabaseClient();
  const [
    { data: profile },
    { data: privateAccount },
    { data: preferences },
    categories,
    shareLinkResult,
    extensionTokensResult
  ] = await Promise.all([
    supabase
      .from('profiles')
      .select('username, display_name, bio, avatar_path, watchlist_visibility, public_slug')
      .eq('id', viewer.id)
      .single(),
    supabase
      .from('account_private')
      .select(
        'contact_email, contact_email_verified_at, phone_e164, phone_country, allow_product_improvement'
      )
      .eq('user_id', viewer.id)
      .single(),
    supabase
      .from('notification_preferences')
      .select(
        'target_price_email, popular_deals_email, personalised_recommendations_email, digest_frequency, timezone'
      )
      .eq('user_id', viewer.id)
      .single(),
    fetchCategories(supabase, viewer.id).catch(() => []),
    supabase
      .from('share_links')
      .select('created_at, last_viewed_at')
      .eq('owner_id', viewer.id)
      .is('revoked_at', null)
      .maybeSingle(),
    supabase
      .from('extension_tokens')
      .select('id, label, created_at, last_used_at')
      .eq('owner_id', viewer.id)
      .is('revoked_at', null)
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false })
  ]);

  const initialExtensionTokens: ExtensionTokenItem[] =
    !extensionTokensResult.error && Array.isArray(extensionTokensResult.data)
      ? (
          extensionTokensResult.data as Array<{
            id: string;
            label: string | null;
            created_at: string;
            last_used_at: string | null;
          }>
        ).map((row) => ({
          id: row.id,
          label: row.label || 'extension',
          createdAt: row.created_at,
          lastUsedAt: row.last_used_at ?? null
        }))
      : [];

  const initialShareLink: ShareLinkStatus =
    !shareLinkResult.error && shareLinkResult.data
      ? {
          active: true,
          createdAt: shareLinkResult.data.created_at ?? null,
          lastViewedAt: shareLinkResult.data.last_viewed_at ?? null
        }
      : { active: false, createdAt: null, lastViewedAt: null };

  if (!profile || !privateAccount || !preferences) {
    throw new Error('Account setup is incomplete. Run the latest Supabase migration.');
  }

  let latestAlert: {
    status: string;
    sent_at: string | null;
    last_error: string | null;
    created_at: string;
  } | null = null;
  try {
    const admin = createAdminSupabaseClient();
    const { data, error } = await admin
      .from('email_outbox')
      .select('status, sent_at, last_error, created_at')
      .eq('user_id', viewer.id)
      .eq('kind', 'target_price')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!error && data) latestAlert = data;
  } catch (error) {
    console.error('[account] could not read alert status:', error);
  }

  const initial: AccountSettingsData = {
    userId: viewer.id,
    username: profile.username,
    displayName: profile.display_name || '',
    bio: profile.bio || '',
    avatarPath: profile.avatar_path,
    watchlistVisibility:
      profile.watchlist_visibility === 'public' ? 'public' : 'private',
    publicSlug: profile.public_slug || '',
    contactEmail: privateAccount.contact_email || '',
    contactEmailVerified: Boolean(privateAccount.contact_email_verified_at),
    phone: privateAccount.phone_e164 || '',
    phoneCountry: privateAccount.phone_country || 'AU',
    allowProductImprovement: privateAccount.allow_product_improvement === true,
    targetPriceEmail: preferences.target_price_email === true,
    popularDealsEmail: preferences.popular_deals_email === true,
    personalisedRecommendationsEmail:
      preferences.personalised_recommendations_email === true,
    digestFrequency: ['daily', 'weekly'].includes(preferences.digest_frequency)
      ? preferences.digest_frequency
      : 'instant',
    timezone: preferences.timezone || 'Australia/Sydney'
  };

  return (
    <main>
      <header className="account-page-heading">
        <div className="account-heading-row">
          <span className="page-head-icon" aria-hidden="true">
            <Settings size={20} strokeWidth={1.9} />
          </span>
          <h1>Account</h1>
        </div>
        {viewer.isAdmin ? (
          <Link className="button secondary" href="/manage">
            Manage featured products
          </Link>
        ) : null}
      </header>
      {securityRequired ? (
        <div className="security-required-banner" role="alert">
          Please update your password before continuing.
        </div>
      ) : null}
      <div className="account-settings">
        <section className="settings-section alert-status">
          <h2 className="section-heading-icon">
            <Bell size={18} aria-hidden="true" />
            Goal price email
          </h2>
          <ul className="alert-status-list">
            <li>
              {privateAccount.contact_email_verified_at ? (
                <CheckCircle2 size={15} className="alert-status-ok" aria-hidden="true" />
              ) : (
                <Mail size={15} aria-hidden="true" />
              )}
              <span>
                Email: <strong>{privateAccount.contact_email_verified_at ? 'Verified' : 'Not verified'}</strong>
              </span>
            </li>
            <li>
              <Bell size={15} aria-hidden="true" />
              <span>
                Weekly goal alerts: <strong>{preferences.target_price_email ? 'On' : 'Off'}</strong>
              </span>
            </li>
            <li>
              <Clock size={15} aria-hidden="true" />
              <span>{describeLatestAlert(latestAlert)}</span>
            </li>
          </ul>
        </section>
      </div>
      <AccountSettings
        initial={initial}
        initialShareLink={initialShareLink}
        isDemo={viewer.isDemo}
        forceSecurityOpen={securityRequired}
      />
      <ExtensionTokensSection initialTokens={initialExtensionTokens} />
      {categories.length > 0 ? (
        <div className="account-settings">
          <section className="settings-section">
            <span className="eyebrow">Public profile</span>
            <div className="partner-link-heading">
              <h2 className="section-heading-icon">
                <Eye size={18} aria-hidden="true" />
                Category visibility
              </h2>
              <InfoTip label="About hidden categories">
                On a public list, categories show unless you hide them. Products without a category always show.
              </InfoTip>
            </div>
            <CategoryPrivacyControls categories={categories} />
          </section>
        </div>
      ) : null}
      {viewer.isAdmin ? <div className="account-settings admin-security-wrap"><AdminMfaPanel /></div> : null}
    </main>
  );
}
