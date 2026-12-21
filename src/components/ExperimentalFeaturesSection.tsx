'use client';

import { FlaskConical } from 'lucide-react';
import Link from 'next/link';
import { useId, useState } from 'react';

import { useExperimental } from './ExperimentalProvider';
import InfoTip from './InfoTip';

export default function ExperimentalFeaturesSection({ isDemo = false }: { isDemo?: boolean }) {
  const { experimental, saving, error, setDiecastBoard } = useExperimental();
  const [notice, setNotice] = useState<string | null>(null);
  const switchLabelId = useId();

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
      <div className="choice-row">
        <span id={switchLabelId}>
          <strong>Diecast hunt board</strong>
          <small>Show the Hunt tab for Hot Wheels, Matchbox and collector chases.</small>
        </span>
        <button
          type="button"
          role="switch"
          className={`toggle-switch${experimental.diecastBoard ? ' is-on' : ''}`}
          aria-labelledby={switchLabelId}
          aria-checked={experimental.diecastBoard}
          disabled={saving}
          onClick={() => void onToggle(!experimental.diecastBoard)}
        >
          <span className="toggle-knob" aria-hidden="true" />
        </button>
      </div>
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
