'use client';

import { ArrowLeftRight } from 'lucide-react';

import { formatFxInfoTip } from '@/lib/fxFormat';

import { useCurrency } from './CurrencyProvider';
import InfoTip from './InfoTip';

export default function CurrencyToggle({
  variant = 'menu'
}: {
  variant?: 'menu' | 'settings';
}) {
  const { currency, fxRate, canUseRmb, setCurrency } = useCurrency();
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
    <div className="account-menu-currency">
      <div className="account-menu-currency-head">
        <span className="account-menu-currency-label">
          <ArrowLeftRight size={15} aria-hidden="true" />
          <span>Currency</span>
        </span>
        <InfoTip label="About exchange rate">{tipText}</InfoTip>
      </div>
      <div
        className="currency-segmented account-menu-currency-group"
        role="group"
        aria-label="Display currency"
      >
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
          onClick={() => setCurrency('RMB')}
        >
          ~RMB
        </button>
      </div>
    </div>
  );
}
