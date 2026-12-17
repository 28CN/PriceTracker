'use client';

import { Eye, EyeOff, KeyRound, LockKeyhole } from 'lucide-react';
import Link from 'next/link';
import { FormEvent, useState } from 'react';

import { evaluatePasswordStrength } from '@/lib/authValidation';
import { EMAIL_DISABLED_MESSAGE, isEmailUiEnabled } from '@/lib/emailFeature';

const EMAIL_UI_ENABLED = isEmailUiEnabled();

export default function RecoveryPanel({
  mode,
  token = ''
}: {
  mode: 'request' | 'reset';
  token?: string;
}) {
  const [pending, setPending] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [passwordValue, setPasswordValue] = useState('');
  const [confirmPasswordValue, setConfirmPasswordValue] = useState('');

  const resetting = mode === 'reset';
  // Requesting a reset link sends email; using an existing link (reset mode) does not.
  const requestDisabled = !resetting && !EMAIL_UI_ENABLED;
  const strength = resetting ? evaluatePasswordStrength(passwordValue) : null;
  const passwordsMismatch =
    resetting &&
    confirmPasswordValue.length > 0 &&
    confirmPasswordValue !== passwordValue;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const form = new FormData(event.currentTarget);
    const password = String(form.get('password') || '');
    if (resetting && password !== String(form.get('confirmPassword') || '')) {
      setError('The passwords do not match.');
      setPending(false);
      return;
    }
    try {
      const response = await fetch(
        mode === 'request' ? '/api/auth/recover' : '/api/auth/reset-password',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            mode === 'request'
              ? { username: form.get('username') }
              : { token, password }
          )
        }
      );
      const result = (await response.json().catch(() => null)) as
        | { error?: string; message?: string }
        | null;
      if (!response.ok) {
        setError(result?.error || 'Could not complete the request.');
        return;
      }
      setSuccess(true);
    } catch {
      setError('Could not connect. Please try again.');
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="auth-shell">
      <span className="auth-mark" aria-hidden="true"><KeyRound size={22} /></span>
      <span className="eyebrow">Account recovery</span>
      <h1>{resetting ? 'Choose a new password' : 'Reset your password'}</h1>
      <p>
        {success
          ? resetting
            ? 'Your password has been changed. You can sign in now.'
            : 'If the account has a verified email, a reset link is on its way.'
          : resetting
            ? 'Choose a new password with 8–72 characters.'
            : 'Enter your username. For privacy, we will not reveal whether the account exists.'}
      </p>

      {success ? (
        <Link href={resetting ? '/login?reset=1' : '/login'} className="button auth-submit">
          Return to sign in
        </Link>
      ) : (
        <form className="auth-form" onSubmit={submit}>
          {resetting && !token ? (
            <div className="form-error" role="alert">
              This reset link is missing a token. Request a new password reset link.
            </div>
          ) : null}
          {resetting ? (
            <>
              <div className="field">
                <span className="field-label-row">
                  <label htmlFor="recovery-password">New password</label>
                </span>
                <span className="input-with-icon password-input">
                  <LockKeyhole size={17} aria-hidden="true" />
                  <input
                    id="recovery-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={72}
                    value={passwordValue}
                    onChange={(event) => setPasswordValue(event.currentTarget.value)}
                    required
                  />
                  <button
                    type="button"
                    className="password-visibility"
                    onClick={() => setShowPassword((value) => !value)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    title={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                  </button>
                </span>
                {strength && passwordValue.length > 0 ? (
                  <div className="password-strength" data-level={strength.level} aria-live="polite">
                    <div className="password-strength-bars" aria-hidden="true">
                      {[1, 2, 3].map((step) => (
                        <span
                          key={step}
                          className={`password-strength-bar${strength.score >= step ? ' active' : ''}`}
                        />
                      ))}
                    </div>
                    <small className="password-strength-label">{strength.label}</small>
                  </div>
                ) : null}
              </div>
              <div className="field">
                <span className="field-label-row">
                  <label htmlFor="recovery-confirm-password">Confirm new password</label>
                </span>
                <span className="input-with-icon">
                  <LockKeyhole size={17} aria-hidden="true" />
                  <input
                    id="recovery-confirm-password"
                    name="confirmPassword"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={72}
                    value={confirmPasswordValue}
                    onChange={(event) => setConfirmPasswordValue(event.currentTarget.value)}
                    aria-invalid={passwordsMismatch || undefined}
                    required
                  />
                </span>
                {passwordsMismatch ? (
                  <small className="field-inline-error" role="alert">
                    Passwords do not match.
                  </small>
                ) : null}
              </div>
            </>
          ) : (
            <label className="field">
              <span>Username</span>
              <input
                name="username"
                type="text"
                autoComplete="username"
                required
                disabled={requestDisabled}
              />
            </label>
          )}
          {requestDisabled ? (
            <p className="email-disabled-note" role="note">{EMAIL_DISABLED_MESSAGE}</p>
          ) : null}
          {error ? <div className="form-error" role="alert">{error}</div> : null}
          <button
            className="button primary auth-submit"
            type="submit"
            disabled={pending || requestDisabled || (resetting && !token)}
          >
            {pending ? 'Please wait…' : resetting ? 'Set new password' : 'Send reset link'}
          </button>
          <p className="auth-switch">
            Remembered your password? <Link href="/login">Back to sign in</Link>
          </p>
        </form>
      )}
    </section>
  );
}
