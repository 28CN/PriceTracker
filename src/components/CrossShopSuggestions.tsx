'use client';

import { Check, ExternalLink, LoaderCircle, Plus, X } from 'lucide-react';
import Link from 'next/link';

import DisplayMoney from '@/components/DisplayMoney';
import RetailerLogo from '@/components/RetailerLogo';
import type { CrossShopMode, CrossShopSuggestion } from '@/lib/crossShopSuggestions';

import styles from './CrossShopSuggestions.module.css';

type CrossShopSuggestionsProps = {
  mode: CrossShopMode;
  suggestions: readonly CrossShopSuggestion[];
  pastedUrl?: string | null;
  addedShopKeys?: ReadonlySet<string>;
  busyShopKey?: string | null;
  readOnly?: boolean;
  error?: string | null;
  onAddTrackable: (suggestion: CrossShopSuggestion) => void;
  onDismiss: () => void;
};

export default function CrossShopSuggestions({
  mode,
  suggestions,
  pastedUrl,
  addedShopKeys,
  busyShopKey,
  readOnly = false,
  error = null,
  onAddTrackable,
  onDismiss
}: CrossShopSuggestionsProps) {
  if (suggestions.length === 0) return null;

  return (
    <aside
      className={styles.row}
      aria-label="Same product at other shops"
      data-crossshop-mode={mode}
    >
      <div className={styles.head}>
        <p className={styles.title}>Same product at other shops?</p>
        <button
          type="button"
          className={styles.dismiss}
          onClick={onDismiss}
          aria-label="Dismiss other shop suggestions"
        >
          <X size={15} aria-hidden="true" />
        </button>
      </div>

      <ul className={styles.chips}>
        {suggestions.map((suggestion) => {
          const isAdded = Boolean(addedShopKeys?.has(suggestion.shopKey));
          const isBusy = busyShopKey === suggestion.shopKey;

          if (suggestion.kind === 'trackable') {
            if (isAdded) {
              return (
                <li key={suggestion.id} className={styles.chipItem}>
                  <span className={`${styles.chip} ${styles.chipAdded}`} role="status">
                    <RetailerLogo retailer={suggestion.shop} url={suggestion.url} />
                    <span className={styles.shopName}>{suggestion.shop}</span>
                    <Check size={13} aria-hidden="true" />
                    <span>Added</span>
                  </span>
                </li>
              );
            }

            const disabled = isBusy || (mode === 'added' && readOnly);
            return (
              <li key={suggestion.id} className={styles.chipItem}>
                <button
                  type="button"
                  className={`${styles.chip} ${styles.chipTrackable}`}
                  disabled={disabled}
                  onClick={() => onAddTrackable(suggestion)}
                  title={`Add ${suggestion.shop}: ${suggestion.title}`}
                  aria-label={
                    mode === 'added'
                      ? `Add ${suggestion.shop} link to this product`
                      : `Add ${suggestion.shop} link to form`
                  }
                >
                  <RetailerLogo retailer={suggestion.shop} url={suggestion.url} />
                  <span className={styles.shopName}>{suggestion.shop}</span>
                  {suggestion.price !== null ? (
                    <span className={styles.price}>
                      <DisplayMoney value={suggestion.price} />
                    </span>
                  ) : null}
                  <span className={styles.actionLabel}>
                    {isBusy ? (
                      <LoaderCircle className="spin" size={13} aria-hidden="true" />
                    ) : (
                      <Plus size={13} aria-hidden="true" />
                    )}
                    {isBusy ? 'Adding' : 'Add'}
                  </span>
                </button>
              </li>
            );
          }

          if (suggestion.kind === 'existing' && suggestion.existingProductId) {
            const href =
              mode === 'paste' && pastedUrl
                ? `/track?url=${encodeURIComponent(pastedUrl)}`
                : `/#p-${suggestion.existingProductId}`;
            return (
              <li key={suggestion.id} className={styles.chipItem}>
                <Link
                  href={href}
                  className={`${styles.chip} ${styles.chipLink}`}
                  title={
                    suggestion.existingProductName
                      ? `${suggestion.existingProductName} is already on your list at ${suggestion.shop}`
                      : `Already on your list at ${suggestion.shop}`
                  }
                >
                  <RetailerLogo retailer={suggestion.shop} url={suggestion.url} />
                  <span className={styles.shopName}>{suggestion.shop}</span>
                  <span className={styles.meta}>on your list</span>
                </Link>
              </li>
            );
          }

          if (suggestion.kind === 'paused') {
            return (
              <li key={suggestion.id} className={styles.chipItem}>
                <a
                  href={suggestion.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`${styles.chip} ${styles.chipPaused}`}
                  title={`Search ${suggestion.shop} (price checks paused)`}
                  aria-label={`Search ${suggestion.shop} (paused, opens shop)`}
                >
                  <RetailerLogo retailer={suggestion.shop} url={suggestion.url} />
                  <span className={styles.shopName}>{suggestion.shop}</span>
                  <span className={styles.pausedTag}>Paused</span>
                  <ExternalLink size={12} className={styles.extIcon} aria-hidden="true" />
                </a>
              </li>
            );
          }

          return (
            <li key={suggestion.id} className={styles.chipItem}>
              <a
                href={suggestion.url}
                target="_blank"
                rel="noopener noreferrer"
                className={`${styles.chip} ${styles.chipLink}`}
                title={`Search ${suggestion.shop} for ${suggestion.title}`}
                aria-label={`Search ${suggestion.shop} (opens shop)`}
              >
                <RetailerLogo retailer={suggestion.shop} url={suggestion.url} />
                <span className={styles.shopName}>Search {suggestion.shop}</span>
                <ExternalLink size={12} className={styles.extIcon} aria-hidden="true" />
              </a>
            </li>
          );
        })}
      </ul>

      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
    </aside>
  );
}
