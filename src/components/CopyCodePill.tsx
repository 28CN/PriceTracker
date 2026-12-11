'use client';

import { Check, Copy } from 'lucide-react';
import { useState } from 'react';

import styles from '@/app/install/InstallTrack.module.css';

export default function CopyCodePill({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be unavailable; the code text stays selectable.
    }
  }

  return (
    <span className={styles.codePill}>
      <code className={styles.codeText}>{value}</code>
      <button
        type="button"
        className={styles.copyBtn}
        onClick={handleCopy}
        aria-label={`Copy ${value}`}
      >
        {copied ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
        <span>{copied ? 'Copied' : 'Copy'}</span>
      </button>
    </span>
  );
}
