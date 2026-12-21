'use client';

import {
  AlertTriangle,
  Bell,
  Bookmark,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  LoaderCircle,
  Lock,
  Mail,
  MoreHorizontal,
  ShieldCheck,
  Trash2,
  User
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useEffect, useId, useMemo, useRef, useState } from 'react';

import {
  evaluatePasswordStrength,
  getPasswordValidityMessage,
  readCapsLock
} from '@/lib/authValidation';
import { validatePasswordChange } from '@/lib/passwordChange';
import { validatePublicSlug } from '@/lib/publicSlug';
import { createBrowserSupabaseClient } from '@/lib/supabase/browser';
import { EMAIL_DISABLED_MESSAGE, isEmailUiEnabled } from '@/lib/emailFeature';
import CurrencyToggle from './CurrencyToggle';
import ExperimentalFeaturesSection from './ExperimentalFeaturesSection';
import InfoTip from './InfoTip';
import ListCsvSection from './ListCsvSection';
import PartnerLinkSection, { type ShareLinkStatus } from './PartnerLinkSection';

const EMAIL_UI_ENABLED = isEmailUiEnabled();
const AVATAR_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif'
};

type FieldName =
  | 'displayName'
  | 'bio'
  | 'publicSlug'
  | 'contactEmail'
  | 'phone'
  | 'form';

export type AccountSettingsData = {
  userId: string;
  username: string;
  displayName: string;
  bio: string;
  avatarPath: string | null;
  watchlistVisibility: 'private' | 'public';
  publicSlug: string;
  contactEmail: string;
  contactEmailVerified: boolean;
  phone: string;
  phoneCountry: string;
  allowProductImprovement: boolean;
  targetPriceEmail: boolean;
  popularDealsEmail: boolean;
  personalisedRecommendationsEmail: boolean;
  digestFrequency: 'instant' | 'daily' | 'weekly';
  timezone: string;
};

function Message({ value }: { value: { type: 'ok' | 'error'; text: string } | null }) {
  if (!value) return null;
  return (
    <div className={value.type === 'ok' ? 'form-success' : 'form-error'} role="status">
      {value.text}
    </div>
  );
}

export default function AccountSettings({
  initial,
  initialShareLink,
  isDemo = false,
  forceSecurityOpen = false
}: {
  initial: AccountSettingsData;
  initialShareLink?: ShareLinkStatus;
  isDemo?: boolean;
  forceSecurityOpen?: boolean;
}) {
  const router = useRouter();
  const supabase = useMemo(() => createBrowserSupabaseClient(), []);
  const [avatarPath, setAvatarPath] = useState(initial.avatarPath);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [displayNameValue, setDisplayNameValue] = useState(initial.displayName);
  const [bioValue, setBioValue] = useState(initial.bio);
  const [visibilityValue, setVisibilityValue] = useState<'private' | 'public'>(
    initial.watchlistVisibility
  );
  const [publicSlugValue, setPublicSlugValue] = useState(initial.publicSlug);
  const [copiedPublicLink, setCopiedPublicLink] = useState(false);
  const [otherOptionsOpen, setOtherOptionsOpen] = useState(forceSecurityOpen);
  const [message, setMessage] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<FieldName, string>>>({});
  const fieldRefs = useRef<Partial<Record<FieldName, HTMLElement | null>>>({});

  function setFieldRef(name: FieldName) {
    return (node: HTMLElement | null) => {
      fieldRefs.current[name] = node;
    };
  }

  function showFieldError(field: FieldName, text: string) {
    setFieldErrors({ [field]: text });
    setMessage(null);
    window.requestAnimationFrame(() => {
      const node = fieldRefs.current[field];
      node?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement) {
        node.focus();
      } else {
        const control = node?.querySelector('input, textarea, select');
        if (control instanceof HTMLElement) control.focus();
      }
    });
  }
  const currentPasswordId = useId();
  const newPasswordId = useId();
  const confirmPasswordId = useId();
  const phoneLabelId = useId();
  const [securityMessage, setSecurityMessage] =
    useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [deleteMessage, setDeleteMessage] = useState<string | null>(null);
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showDeletePassword, setShowDeletePassword] = useState(false);
  const [newPasswordValue, setNewPasswordValue] = useState('');
  const [confirmNewPasswordValue, setConfirmNewPasswordValue] = useState('');
  const [currentCapsLockOn, setCurrentCapsLockOn] = useState(false);
  const [newCapsLockOn, setNewCapsLockOn] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [dataMessage, setDataMessage] =
    useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [clearing, setClearing] = useState<'watchlist' | 'price-history' | null>(null);

  useEffect(() => {
    if (!forceSecurityOpen) return;
    setOtherOptionsOpen(true);
    window.requestAnimationFrame(() => {
      const section = document.getElementById('security');
      section?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      const currentInput = document.getElementById(currentPasswordId);
      if (currentInput instanceof HTMLInputElement) {
        currentInput.focus();
      }
    });
  }, [forceSecurityOpen, currentPasswordId]);

  const avatarUrl = avatarPath
    ? supabase.storage.from('avatars').getPublicUrl(avatarPath).data.publicUrl
    : null;
  const normalizedSlugPreview = publicSlugValue.trim().toLowerCase();
  const slugPreviewValid =
    visibilityValue === 'public' &&
    Boolean(normalizedSlugPreview) &&
    !validatePublicSlug(normalizedSlugPreview);
  const newPasswordStrength = evaluatePasswordStrength(newPasswordValue);
  const newPasswordsMismatch =
    confirmNewPasswordValue.length > 0 && confirmNewPasswordValue !== newPasswordValue;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMessage(null);
    setFieldErrors({});
    const form = new FormData(event.currentTarget);
    const visibility = visibilityValue;
    const publicSlug = normalizedSlugPreview;
    if (publicSlug) {
      const slugError = validatePublicSlug(publicSlug);
      if (slugError) {
        showFieldError('publicSlug', slugError);
        setSaving(false);
        return;
      }
    } else if (visibility === 'public') {
      showFieldError('publicSlug', 'Choose a public name before making your watchlist public.');
      setSaving(false);
      return;
    }

    try {
      const response = await fetch('/api/account', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          displayName: displayNameValue,
          bio: bioValue,
          watchlistVisibility: visibility,
          publicSlug,
          contactEmail: EMAIL_UI_ENABLED ? form.get('contactEmail') : initial.contactEmail,
          phone: form.get('phone'),
          phoneCountry: form.get('phoneCountry'),
          allowProductImprovement: form.get('allowProductImprovement') === 'on',
          // Disabled inputs are not submitted, so keep the saved values while email is off.
          targetPriceEmail: EMAIL_UI_ENABLED
            ? form.get('targetPriceEmail') === 'on'
            : initial.targetPriceEmail,
          popularDealsEmail: EMAIL_UI_ENABLED
            ? form.get('popularDealsEmail') === 'on'
            : initial.popularDealsEmail,
          personalisedRecommendationsEmail: EMAIL_UI_ENABLED
            ? form.get('personalisedRecommendationsEmail') === 'on'
            : initial.personalisedRecommendationsEmail,
          digestFrequency: 'weekly',
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || initial.timezone
        })
      });
      const result = (await response.json().catch(() => null)) as
        | { error?: string; field?: FieldName; emailNeedsVerification?: boolean }
        | null;
      if (!response.ok) {
        const field = result?.field;
        const text = result?.error || 'Could not save your settings.';
        if (field && field !== 'form') {
          showFieldError(field, text);
        } else {
          setMessage({ type: 'error', text });
        }
      } else {
        setPublicSlugValue(visibility === 'private' && !publicSlug ? '' : publicSlug);
        setMessage({
          type: 'ok',
          text: result?.emailNeedsVerification
            ? 'Settings saved. Verify the new email before alerts can be delivered.'
            : 'Account settings saved.'
        });
        router.refresh();
      }
    } catch {
      setMessage({ type: 'error', text: 'Could not connect. Please try again.' });
    } finally {
      setSaving(false);
    }
  }

  async function uploadAvatar(file: File | undefined) {
    if (!file) return;
    const extension = AVATAR_EXTENSIONS[file.type];
    if (!extension) {
      setMessage({ type: 'error', text: 'Choose a JPG, PNG, WebP or GIF image.' });
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setMessage({ type: 'error', text: 'Avatar images must be smaller than 2 MB.' });
      return;
    }

    setUploading(true);
    setMessage(null);
    const path = `${initial.userId}/avatar-${Date.now()}.${extension}`;
    try {
      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(path, file, { contentType: file.type, upsert: false });

      if (uploadError) {
        setMessage({ type: 'error', text: uploadError.message });
        return;
      }

      const { error: profileError } = await supabase
        .from('profiles')
        .update({ avatar_path: path })
        .eq('id', initial.userId);
      if (profileError) {
        await supabase.storage.from('avatars').remove([path]);
        setMessage({ type: 'error', text: profileError.message });
        return;
      }

      if (avatarPath) {
        await supabase.storage.from('avatars').remove([avatarPath]);
      }
      setAvatarPath(path);
      setMessage({ type: 'ok', text: 'Profile photo updated.' });
      router.refresh();
    } catch {
      setMessage({ type: 'error', text: 'Could not upload profile photo.' });
    } finally {
      setUploading(false);
    }
  }

  async function removeAvatar() {
    if (!avatarPath || uploading) return;
    setUploading(true);
    setMessage(null);
    try {
      const { error: profileError } = await supabase
        .from('profiles')
        .update({ avatar_path: null })
        .eq('id', initial.userId);
      if (profileError) {
        setMessage({ type: 'error', text: profileError.message });
        return;
      }
      await supabase.storage.from('avatars').remove([avatarPath]);
      setAvatarPath(null);
      setMessage({ type: 'ok', text: 'Profile photo removed.' });
      router.refresh();
    } catch {
      setMessage({ type: 'error', text: 'Could not remove profile photo.' });
    } finally {
      setUploading(false);
    }
  }

  function handleNewPasswordInvalid(event: FormEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const msg = getPasswordValidityMessage(input.value, true);
    if (msg) {
      input.setCustomValidity(msg);
    }
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSecurityMessage(null);
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const currentPassword = String(form.get('currentPassword') || '');
    const newPassword = newPasswordValue;
    const confirmPassword = confirmNewPasswordValue;
    const validationError = validatePasswordChange({
      currentPassword,
      newPassword,
      confirmPassword
    });
    if (validationError) {
      setSecurityMessage({ type: 'error', text: validationError });
      return;
    }
    setChangingPassword(true);
    try {
      const response = await fetch('/api/account/password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword })
      });
      const result = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setSecurityMessage({ type: 'error', text: result?.error || 'Could not change password.' });
        return;
      }
      formElement.reset();
      setNewPasswordValue('');
      setConfirmNewPasswordValue('');
      setShowCurrentPassword(false);
      setShowNewPassword(false);
      setCurrentCapsLockOn(false);
      setNewCapsLockOn(false);
      setSecurityMessage({ type: 'ok', text: 'Password changed.' });
      router.refresh();
    } catch {
      setSecurityMessage({ type: 'error', text: 'Could not connect. Please try again.' });
    } finally {
      setChangingPassword(false);
    }
  }

  async function copyPublicLink() {
    if (!slugPreviewValid || typeof window === 'undefined') return;
    const url = `${window.location.origin}/${normalizedSlugPreview}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedPublicLink(true);
      window.setTimeout(() => setCopiedPublicLink(false), 2000);
    } catch {
      setMessage({ type: 'error', text: `Copy failed. Share /${normalizedSlugPreview} directly.` });
    }
  }

  async function deleteAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (deleting) return;
    setDeleting(true);
    setDeleteMessage(null);
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch('/api/account/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          password: form.get('password'),
          confirmation: form.get('confirmation')
        })
      });
      const result = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setDeleteMessage(result?.error || 'Could not delete the account.');
        return;
      }
      router.push('/login?deleted=1');
      router.refresh();
    } catch {
      setDeleteMessage('Could not connect. Please try again.');
    } finally {
      setDeleting(false);
    }
  }

  async function clearData(scope: 'watchlist' | 'price-history') {
    const label = scope === 'watchlist' ? 'your entire watchlist' : 'all saved price history';
    if (!window.confirm(`Permanently clear ${label}? This cannot be undone.`)) return;
    setClearing(scope);
    setDataMessage(null);
    try {
      const response = await fetch('/api/account/data', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scope })
      });
      const result = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setDataMessage({
          type: 'error',
          text: result?.error || 'Could not clear the selected data.'
        });
        return;
      }
      setDataMessage({
        type: 'ok',
        text: scope === 'watchlist' ? 'Watchlist cleared.' : 'Price history cleared.'
      });
      router.refresh();
    } catch {
      setDataMessage({ type: 'error', text: 'Could not connect. Please try again.' });
    } finally {
      setClearing(null);
    }
  }

  return (
    <div className="account-settings">
      <form onSubmit={save}>
        <section className="settings-section">
          <div className="settings-section-heading">
            <div>
              <span className="eyebrow">Profile</span>
              <h2 className="section-heading-icon">
                <User size={18} aria-hidden="true" />
                How you appear
              </h2>
            </div>
            <div className="avatar-actions">
              <label className="avatar-editor">
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = '';
                    void uploadAvatar(file);
                  }}
                  disabled={uploading}
                />
                <span className="avatar-preview">
                  {avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={avatarUrl} alt="" />
                  ) : (
                    initial.username.slice(0, 1).toUpperCase()
                  )}
                </span>
                <span><Camera size={15} aria-hidden="true" /> {uploading ? 'Uploading…' : 'Change photo'}</span>
              </label>
              {avatarPath ? (
                <button
                  type="button"
                  className="avatar-remove-btn"
                  onClick={removeAvatar}
                  disabled={uploading}
                >
                  <Trash2 size={14} aria-hidden="true" />
                  Remove photo
                </button>
              ) : null}
            </div>
          </div>

          <div className="settings-grid">
            <label className="field">
              <span>Username</span>
              <input value={initial.username} disabled readOnly />
              <small>Used to sign in. Kept private.</small>
            </label>
            <label className="field" ref={setFieldRef('displayName')}>
              <span className="field-meta-row">
                <span>Display name</span>
                <small className="field-char-count">{displayNameValue.length}/60</small>
              </span>
              <input
                name="displayName"
                type="text"
                value={displayNameValue}
                onChange={(event) => setDisplayNameValue(event.currentTarget.value)}
                maxLength={60}
                placeholder="Public display name"
                aria-invalid={Boolean(fieldErrors.displayName)}
              />
              {fieldErrors.displayName ? (
                <small className="field-error">{fieldErrors.displayName}</small>
              ) : null}
            </label>
          </div>
          <label className="field" ref={setFieldRef('bio')}>
            <span className="field-meta-row">
              <span>Bio</span>
              <small className="field-char-count">{bioValue.length}/280</small>
            </span>
            <textarea
              name="bio"
              value={bioValue}
              onChange={(event) => setBioValue(event.currentTarget.value)}
              maxLength={280}
              rows={3}
              placeholder="Short bio (optional)"
              aria-invalid={Boolean(fieldErrors.bio)}
            />
            {fieldErrors.bio ? <small className="field-error">{fieldErrors.bio}</small> : null}
          </label>
        </section>

        <section className="settings-section">
          <div className="settings-section-heading">
            <div>
              <span className="eyebrow">Contact</span>
              <h2 className="section-heading-icon">
                <Mail size={18} aria-hidden="true" />
                Recovery and alerts
              </h2>
            </div>
            {initial.contactEmailVerified ? (
              <span className="verified-badge"><CheckCircle2 size={14} aria-hidden="true" /> Verified</span>
            ) : null}
          </div>
          <div className="settings-grid">
            <label className="field" ref={setFieldRef('contactEmail')}>
              <span>Email</span>
              <input
                name="contactEmail"
                type="email"
                defaultValue={initial.contactEmail}
                disabled={!EMAIL_UI_ENABLED}
                placeholder="you@example.com"
                aria-invalid={Boolean(fieldErrors.contactEmail)}
              />
              {!EMAIL_UI_ENABLED ? (
                <small className="email-disabled-note">{EMAIL_DISABLED_MESSAGE}</small>
              ) : fieldErrors.contactEmail ? (
                <small className="field-error">{fieldErrors.contactEmail}</small>
              ) : (
                <small>
                  {initial.contactEmailVerified
                    ? 'Verified.'
                    : 'Verify before alerts can be sent.'}
                </small>
              )}
            </label>
            <div className="field" ref={setFieldRef('phone')}>
              <span id={phoneLabelId}>Mobile number</span>
              <span className="phone-field">
                <select name="phoneCountry" defaultValue={initial.phoneCountry || 'AU'} aria-label="Country code">
                  <option value="AU">AU +61</option>
                  <option value="NZ">NZ +64</option>
                  <option value="GB">UK +44</option>
                  <option value="US">US +1</option>
                  <option value="CA">CA +1</option>
                  <option value="CN">CN +86</option>
                </select>
                <input
                  name="phone"
                  type="tel"
                  defaultValue={initial.phone}
                  aria-labelledby={phoneLabelId}
                  aria-invalid={Boolean(fieldErrors.phone)}
                />
              </span>
              {fieldErrors.phone ? (
                <small className="field-error">{fieldErrors.phone}</small>
              ) : (
                <small>SMS alerts are off for now.</small>
              )}
            </div>
          </div>
        </section>

        <section className="settings-section">
          <span className="eyebrow">Privacy</span>
          <h2 className="section-heading-icon">
            <Lock size={18} aria-hidden="true" />
            Watchlist and data use
          </h2>
          <label className="choice-row">
            <span>
              <strong>Watchlist visibility</strong>
              <small>Visitors can view, not edit.</small>
            </span>
            <select
              name="watchlistVisibility"
              value={visibilityValue}
              onChange={(event) =>
                setVisibilityValue(event.currentTarget.value === 'public' ? 'public' : 'private')
              }
            >
              <option value="private">Private</option>
              <option value="public">Public</option>
            </select>
          </label>
          <label className="field" ref={setFieldRef('publicSlug')}>
            <span>Public name</span>
            <input
              name="publicSlug"
              type="text"
              value={publicSlugValue}
              onChange={(event) => setPublicSlugValue(event.currentTarget.value)}
              maxLength={30}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="e.g. perth-bargains"
              aria-invalid={Boolean(fieldErrors.publicSlug)}
            />
            {fieldErrors.publicSlug ? (
              <small className="field-error">{fieldErrors.publicSlug}</small>
            ) : slugPreviewValid ? (
              <div className="public-slug-preview">
                <small>
                  Link: <Link href={`/${normalizedSlugPreview}`}>/{normalizedSlugPreview}</Link> (login stays private).
                </small>
                <button
                  type="button"
                  className="button secondary public-slug-copy"
                  onClick={copyPublicLink}
                >
                  {copiedPublicLink ? (
                    <><Check size={14} aria-hidden="true" /> Copied</>
                  ) : (
                    <><Copy size={14} aria-hidden="true" /> Copy link</>
                  )}
                </button>
              </div>
            ) : (
              <small>
                {visibilityValue === 'public'
                  ? 'Choose a public name before making your watchlist public.'
                  : 'Needed for a public list. Shown as /this-name; separate from your login.'}
              </small>
            )}
          </label>
          <label className="choice-row">
            <span>
              <strong>Help improve PriceTracker</strong>
              <small>Share anonymous list data to improve recommendations.</small>
            </span>
            <input
              name="allowProductImprovement"
              type="checkbox"
              defaultChecked={initial.allowProductImprovement}
            />
          </label>
        </section>

        <section className="settings-section">
          <span className="eyebrow">Email preferences</span>
          <h2 className="section-heading-icon">
            <Bell size={18} aria-hidden="true" />
            Inbox alerts
          </h2>
          {!EMAIL_UI_ENABLED ? <p className="email-disabled-note" role="note">{EMAIL_DISABLED_MESSAGE}</p> : null}
          <label className="choice-row">
            <span>
              <strong>Goal price alerts</strong>
              <small>Email when a price hits your goal.</small>
            </span>
            <input
              name="targetPriceEmail"
              type="checkbox"
              defaultChecked={initial.targetPriceEmail}
              disabled={!EMAIL_UI_ENABLED}
            />
          </label>
          <label className="choice-row">
            <span>
              <strong>Popular deals</strong>
              <small>Notable deals from public lists.</small>
            </span>
            <input
              name="popularDealsEmail"
              type="checkbox"
              defaultChecked={initial.popularDealsEmail}
              disabled={!EMAIL_UI_ENABLED}
            />
          </label>
          <label className="choice-row">
            <span>
              <strong>Personalised recommendations</strong>
              <small>Ideas based on your list.</small>
            </span>
            <input
              name="personalisedRecommendationsEmail"
              type="checkbox"
              defaultChecked={initial.personalisedRecommendationsEmail}
              disabled={!EMAIL_UI_ENABLED}
            />
          </label>
          <div className="choice-row">
            <span>
              <strong>Weekly alert</strong>
              <small>Sent weekly after Wednesday&rsquo;s check.</small>
            </span>
            <span className="preference-value">Wednesday</span>
          </div>
        </section>

        <Message value={message} />
        <button type="submit" className="button settings-save" disabled={saving}>
          {saving ? 'Saving…' : 'Save account settings'}
        </button>
      </form>

      <CurrencyToggle variant="settings" />
      <PartnerLinkSection initial={initialShareLink} isDemo={isDemo} />
      <ListCsvSection isDemo={isDemo} />

      {!isDemo ? (
        <section className="settings-section" id="collection-link">
          <div className="partner-link-heading">
            <h2 className="section-heading-icon">
              <Bookmark size={18} aria-hidden="true" />
              Collection
            </h2>
            <InfoTip label="About Collection">
              Mark items you own or want, note the case or wave, and see price per car.
            </InfoTip>
          </div>
          <div className="partner-link-actions">
            <Link className="button secondary" href="/collection">
              Open collection
            </Link>
          </div>
        </section>
      ) : null}

      <ExperimentalFeaturesSection isDemo={isDemo} />

      <details
        className="account-other-options"
        open={otherOptionsOpen}
        onToggle={(event) => setOtherOptionsOpen(event.currentTarget.open)}
      >
        <summary><MoreHorizontal size={18} aria-hidden="true" /> Other options</summary>
      <section className="settings-section" id="security">
        <span className="eyebrow"><ShieldCheck size={14} aria-hidden="true" /> Security</span>
        <h2 className="section-heading-icon">
          <KeyRound size={18} aria-hidden="true" />
          Change password
        </h2>
        <form className="security-form" onSubmit={changePassword}>
          <div className="field security-current-password">
            <span className="field-label-row">
              <label htmlFor={currentPasswordId}>Current password</label>
            </span>
            <span className="input-with-icon password-input">
              <input
                id={currentPasswordId}
                name="currentPassword"
                type={showCurrentPassword ? 'text' : 'password'}
                autoComplete="current-password"
                maxLength={72}
                disabled={changingPassword}
                onKeyDown={(event) => setCurrentCapsLockOn(readCapsLock(event))}
                onKeyUp={(event) => setCurrentCapsLockOn(readCapsLock(event))}
                onBlur={() => setCurrentCapsLockOn(false)}
                required
              />
              <button
                type="button"
                className="password-visibility"
                onClick={() => setShowCurrentPassword((value) => !value)}
                aria-label={showCurrentPassword ? 'Hide current password' : 'Show current password'}
                aria-pressed={showCurrentPassword}
                title={showCurrentPassword ? 'Hide current password' : 'Show current password'}
              >
                {showCurrentPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
              </button>
            </span>
            <small className="caps-lock-hint" aria-live="polite">
              {currentCapsLockOn ? 'Caps Lock is on' : ''}
            </small>
          </div>
          <div className="field">
            <span className="field-label-row">
              <label htmlFor={newPasswordId}>New password</label>
              <InfoTip label="Password rules">8–72 characters.</InfoTip>
            </span>
            <span className="input-with-icon password-input">
              <input
                id={newPasswordId}
                name="newPassword"
                type={showNewPassword ? 'text' : 'password'}
                autoComplete="new-password"
                minLength={8}
                maxLength={72}
                disabled={changingPassword}
                value={newPasswordValue}
                onInvalid={handleNewPasswordInvalid}
                onInput={(event) => {
                  setNewPasswordValue(event.currentTarget.value);
                  event.currentTarget.setCustomValidity('');
                }}
                onKeyDown={(event) => setNewCapsLockOn(readCapsLock(event))}
                onKeyUp={(event) => setNewCapsLockOn(readCapsLock(event))}
                onBlur={() => setNewCapsLockOn(false)}
                required
              />
              <button
                type="button"
                className="password-visibility"
                onClick={() => setShowNewPassword((value) => !value)}
                aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showNewPassword}
                title={showNewPassword ? 'Hide password' : 'Show password'}
              >
                {showNewPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
              </button>
            </span>
            {newPasswordValue.length > 0 ? (
              <div className="password-strength" data-level={newPasswordStrength.level} aria-live="polite">
                <div className="password-strength-bars" aria-hidden="true">
                  {[1, 2, 3].map((step) => (
                    <span
                      key={step}
                      className={`password-strength-bar${newPasswordStrength.score >= step ? ' active' : ''}`}
                    />
                  ))}
                </div>
                <small className="password-strength-label">{newPasswordStrength.label}</small>
              </div>
            ) : null}
            <small className="caps-lock-hint" aria-live="polite">
              {newCapsLockOn ? 'Caps Lock is on' : ''}
            </small>
          </div>
          <div className="field">
            <span className="field-label-row">
              <label htmlFor={confirmPasswordId}>Confirm new password</label>
            </span>
            <span className="input-with-icon password-input">
              <input
                id={confirmPasswordId}
                name="confirmPassword"
                type={showNewPassword ? 'text' : 'password'}
                autoComplete="new-password"
                minLength={8}
                maxLength={72}
                disabled={changingPassword}
                value={confirmNewPasswordValue}
                onInvalid={handleNewPasswordInvalid}
                onInput={(event) => {
                  setConfirmNewPasswordValue(event.currentTarget.value);
                  event.currentTarget.setCustomValidity('');
                }}
                aria-invalid={newPasswordsMismatch || undefined}
                required
              />
              <button
                type="button"
                className="password-visibility"
                onClick={() => setShowNewPassword((value) => !value)}
                aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showNewPassword}
                title={showNewPassword ? 'Hide password' : 'Show password'}
              >
                {showNewPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
              </button>
            </span>
            {newPasswordsMismatch ? (
              <small className="field-inline-error" role="alert">
                Passwords do not match.
              </small>
            ) : null}
          </div>
          <div className="security-feedback">
            <Message value={securityMessage} />
            <button type="submit" className="button secondary" disabled={changingPassword}>
              {changingPassword ? (
                <><LoaderCircle className="spin" size={16} aria-hidden="true" /> Updating password…</>
              ) : (
                'Change password'
              )}
            </button>
          </div>
        </form>
      </section>

      <section className="settings-section danger-zone">
        <span className="eyebrow"><Trash2 size={14} aria-hidden="true" /> Danger zone</span>
        <h2 className="section-heading-icon">
          <AlertTriangle size={18} aria-hidden="true" />
          Data and account
        </h2>
        <p>These actions are permanent.</p>
        <div className="data-action-list">
          <button
            type="button"
            className="button secondary"
            onClick={() => clearData('price-history')}
            disabled={clearing !== null}
          >
            {clearing === 'price-history' ? 'Clearing…' : 'Clear price history'}
          </button>
          <button
            type="button"
            className="button secondary"
            onClick={() => clearData('watchlist')}
            disabled={clearing !== null}
          >
            {clearing === 'watchlist' ? 'Clearing…' : 'Clear watchlist'}
          </button>
        </div>
        <Message value={dataMessage} />
        <details>
          <summary className="button danger-button">Delete my account</summary>
          <form className="delete-account-form" onSubmit={deleteAccount}>
            <label className="field">
              <span>Type {initial.username} to confirm</span>
              <input name="confirmation" type="text" autoComplete="off" disabled={deleting} required />
            </label>
            <div className="field">
              <span>Password</span>
              <span className="input-with-icon password-input">
                <input
                  name="password"
                  type={showDeletePassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  aria-label="Password to confirm deletion"
                  disabled={deleting}
                  required
                />
                <button
                  type="button"
                  className="password-visibility"
                  onClick={() => setShowDeletePassword((value) => !value)}
                  aria-label={showDeletePassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showDeletePassword}
                  title={showDeletePassword ? 'Hide password' : 'Show password'}
                >
                  {showDeletePassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                </button>
              </span>
            </div>
            {deleteMessage ? <div className="form-error" role="alert">{deleteMessage}</div> : null}
            <button type="submit" className="button danger-button" disabled={deleting}>
              {deleting ? 'Deleting account…' : 'Permanently delete account'}
            </button>
          </form>
        </details>
      </section>
      </details>
    </div>
  );
}
