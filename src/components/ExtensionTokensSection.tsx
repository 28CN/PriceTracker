'use client';

import { Puzzle } from 'lucide-react';
import { useState } from 'react';

import { formatLastSeen } from '@/lib/format';
import InfoTip from './InfoTip';

export type ExtensionTokenItem = {
  id: string;
  label: string;
  createdAt: string;
  lastUsedAt: string | null;
};

export default function ExtensionTokensSection({
  initialTokens
}: {
  initialTokens: ExtensionTokenItem[];
}) {
  const [tokens, setTokens] = useState<ExtensionTokenItem[]>(initialTokens);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (tokens.length === 0) return null;

  async function revoke(id: string) {
    if (!window.confirm('Disconnect this browser extension? It will need to sign in again.')) return;
    setRevokingId(id);
    setError(null);
    try {
      const response = await fetch('/api/account/extension-tokens', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id })
      });
      const data = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setError(data?.error || 'Could not disconnect.');
        return;
      }
      setTokens((prev) => prev.filter((item) => item.id !== id));
    } catch {
      setError('Could not connect. Try again.');
    } finally {
      setRevokingId(null);
    }
  }

  return (
    <section className="settings-section" id="connected-extensions">
      <div className="partner-link-heading">
        <h2 className="section-heading-icon">
          <Puzzle size={18} aria-hidden="true" />
          Connected browser extensions
        </h2>
        <InfoTip label="About connected browser extensions">
          Each browser extension or userscript connected to your account has its own revocable key.
        </InfoTip>
      </div>

      <ul className="ext-token-list">
        {tokens.map((token) => {
          const createdLabel = formatLastSeen(token.createdAt);
          const usedLabel = formatLastSeen(token.lastUsedAt);
          return (
            <li key={token.id} className="ext-token-row">
              <div>
                <strong>{token.label}</strong>
                <div className="ext-token-meta">
                  {createdLabel ? `Connected ${createdLabel}` : null}
                  {createdLabel && usedLabel ? ' · ' : null}
                  {usedLabel ? `Last used ${usedLabel}` : 'Not used yet'}
                </div>
              </div>
              <button
                type="button"
                className="button secondary"
                onClick={() => revoke(token.id)}
                disabled={revokingId !== null}
              >
                {revokingId === token.id ? 'Disconnecting…' : 'Revoke'}
              </button>
            </li>
          );
        })}
      </ul>

      {error ? (
        <div className="form-error ext-token-error" role="alert">
          {error}
        </div>
      ) : null}
    </section>
  );
}
