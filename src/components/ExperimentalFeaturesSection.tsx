'use client';

import { FlaskConical } from 'lucide-react';
import Link from 'next/link';
import { useId, useState } from 'react';

import {
  EXPERIMENTAL_FEATURE_META,
  type ExperimentalFeatureMeta
} from '@/lib/experimental';

import { useExperimental } from './ExperimentalProvider';
import InfoTip from './InfoTip';

export default function ExperimentalFeaturesSection({ isDemo = false }: { isDemo?: boolean }) {
  const { experimental, saving, error, setFeature } = useExperimental();
  const [notice, setNotice] = useState<string | null>(null);
  const baseId = useId();

  if (isDemo) return null;

  const enabledItems = EXPERIMENTAL_FEATURE_META.filter((item) => experimental[item.key]);

  async function onToggle(item: ExperimentalFeatureMeta, checked: boolean) {
    setNotice(null);
    const ok = await setFeature(item.key, checked);
    if (ok) {
      if (item.key === 'diecastBoard') {
        setNotice(
          checked
            ? 'Hunt tab added to navigation and Experimental menu.'
            : 'Diecast hunt board hidden.'
        );
      } else {
        setNotice(
          checked
            ? `${item.label} added to Experimental menu.`
            : `${item.label} hidden.`
        );
      }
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
          Optional personal tools. Turn on what you use; they appear under Experimental in your account menu.
        </InfoTip>
      </div>
      {EXPERIMENTAL_FEATURE_META.map((item) => {
        const labelId = `${baseId}-${item.key}`;
        return (
          <div key={item.key} className="choice-row">
            <span id={labelId}>
              <strong>{item.label}</strong>
              <small>{item.description}</small>
            </span>
            <button
              type="button"
              role="switch"
              className={`toggle-switch${experimental[item.key] ? ' is-on' : ''}`}
              aria-labelledby={labelId}
              aria-checked={experimental[item.key]}
              disabled={saving}
              onClick={() => void onToggle(item, !experimental[item.key])}
            >
              <span className="toggle-knob" aria-hidden="true" />
            </button>
          </div>
        );
      })}
      {error ? (
        <p className="inline-note error" role="alert">
          {error}
        </p>
      ) : notice ? (
        <p className="inline-note" role="status">
          {notice}
        </p>
      ) : null}
      {enabledItems.length > 0 ? (
        <div className="partner-link-actions">
          {enabledItems.map((item) => (
            <Link key={item.key} className="button secondary" href={item.href}>
              Open {item.menuLabel}
            </Link>
          ))}
        </div>
      ) : null}
    </section>
  );
}
