'use client';

import { CheckCircle2, MailCheck } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

export default function VerifyEmailPanel({ token }: { token: string }) {
  const [state, setState] = useState<'idle' | 'pending' | 'success' | 'error'>('idle');
  const [message, setMessage] = useState<string | null>(null);

  async function verify() {
    if (!token) {
      setState('error');
      setMessage('Verification link is missing a token.');
      return;
    }
    setState('pending');
    setMessage(null);
    try {
      const response = await fetch('/api/account/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token })
      });
      const result = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setState('error');
        setMessage(result?.error || 'Could not verify this email.');
        return;
      }
      setState('success');
    } catch {
      setState('error');
      setMessage('Network error while verifying this email. Try again.');
    }
  }

  return (
    <section className="auth-shell token-panel">
      <span className="auth-mark" aria-hidden="true">
        {state === 'success' ? <CheckCircle2 size={22} /> : <MailCheck size={22} />}
      </span>
      <span className="eyebrow">Email verification</span>
      <h1>{state === 'success' ? 'Email verified' : 'Confirm this email'}</h1>
      <p>
        {state === 'success'
          ? 'You can now enable password recovery and price alert emails.'
          : 'Confirm that you want this address connected to your PriceTracker account.'}
      </p>
      {!token && state === 'idle' ? (
        <div className="form-error" role="alert">
          This verification link is incomplete. Request a new link from your account settings.
        </div>
      ) : null}
      {state === 'error' ? <div className="form-error" role="alert">{message}</div> : null}
      {state === 'success' ? (
        <Link href="/account" className="button auth-submit">Return to account</Link>
      ) : (
        <button
          type="button"
          className="button auth-submit"
          onClick={verify}
          disabled={state === 'pending' || !token}
        >
          {state === 'pending' ? 'Verifying…' : 'Verify email'}
        </button>
      )}
    </section>
  );
}
