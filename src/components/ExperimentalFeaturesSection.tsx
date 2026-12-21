'use client';

import { FlaskConical } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

import { useExperimental } from './ExperimentalProvider';
import InfoTip from './InfoTip';

export default function ExperimentalFeaturesSection({ isDemo = false }: { isDemo?: boolean }) {
  const { experimental, saving, error, setDiecastBoard } = useExperimental();
  const [notice, setNotice] = useState<string | null>(null);

  if (isDemo) return null;

  async function onToggle(checked: boolean) {
    setNotice(null);
    const ok = await setDiecastBoard(checked);
    if (ok) {
      setNotice(checked ? 'Hunt tab added to navigation.' : 'Hunt tab hidden.');
    }
  }

  return (
    <section className="settings-section" id="experimental-features">
      <div className="partner-link-heading">
        <h2 className="section-heading-icon">
          <FlaskConical size={18} aria-hidden="true" />
          Experimental features
        </h2>
        <InfoTip label="About experimental features">
          Optional personal tools. Hidden from everyone else by default.
        </InfoTip>
      </div>
      <label className="choice-row">
        <span>
          <strong>Diecast hunt board</strong>
          <small>Show the Hunt tab for Hot Wheels, Matchbox and collector chases.</small>
        </span>
        <input
          type="checkbox"
          checked={experimental.diecastBoard}
          disabled={saving}
          onChange={(event) => void onToggle(event.currentTarget.checked)}
        />
      </label>
      {error ? (
        <p className="inline-note error" role="alert">
          {error}
        </p>
      ) : notice ? (
        <p className="inline-note" role="status">
          {notice}
        </p>
      ) : null}
      {experimental.diecastBoard ? (
        <div className="partner-link-actions">
          <Link className="button secondary" href="/hunt">
            Open hunt board
          </Link>
        </div>
      ) : null}
    </section>
  );
}
