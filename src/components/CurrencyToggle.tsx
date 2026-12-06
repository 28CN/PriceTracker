'use client';

import { ArrowLeftRight } from 'lucide-react';

import { formatFxInfoTip } from '@/lib/fx';

import { useCurrency } from './CurrencyProvider';
import InfoTip from './InfoTip';

export default function CurrencyToggle({
  variant = 'topbar'
}: {
  variant?: 'topbar' | 'settings';
}) {
  const { currency, fxRate, canUseRmb, setCurrency, toggleCurrency } = useCurrency();
  const isRmb = currency === 'RMB';
  const tipText = formatFxInfoTip(fxRate);

  if (variant === 'settings') {
    return (
      <section className="settings-section" id="currency">
        <div className="partner-link-heading">
          <h2 className="section-heading-icon">
            <ArrowLeftRight size={18} aria-hidden="true" />
            Display currency
          </h2>
          <InfoTip label="About exchange rate">{tipText}</InfoTip>
        </div>
        <div className="currency-segmented" role="group" aria-label="Display currency">
          <button
            type="button"
            className={`currency-seg-btn${!isRmb ? ' is-active' : ''}`}
            aria-pressed={!isRmb}
            onClick={() => setCurrency('AUD')}
          >
            AUD
          </button>
          <button
            type="button"
            className={`currency-seg-btn${isRmb ? ' is-active' : ''}`}
            aria-pressed={isRmb}
            disabled={!canUseRmb}
            onClick={() => setCurrency('RMB')}
          >
            ~RMB
          </button>
        </div>
      </section>
    );
  }

  if (!canUseRmb) {
    return null;
  }

  return (
    <div className="currency-toggle-topbar">
      <button
        type="button"
        className={`currency-toggle-btn${isRmb ? ' is-rmb' : ''}`}
        aria-pressed={isRmb}
        aria-label={
          isRmb
            ? `Showing approximate RMB (${tipText}). Switch to AUD`
            : `Showing AUD (${tipText}). Switch to approximate RMB`
        }
        title={tipText}
        onClick={toggleCurrency}
      >
        <span className="currency-label-full">{isRmb ? '~RMB' : 'AUD'}</span>
        <span className="currency-label-short" aria-hidden="true">
          {isRmb ? '~¥' : 'A$'}
        </span>
      </button>
      <InfoTip label="About exchange rate">{tipText}</InfoTip>
    </div>
  );
}
