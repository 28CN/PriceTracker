'use client';

import { ShoppingBag, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { useCurrency } from '@/components/CurrencyProvider';
import InfoTip from '@/components/InfoTip';
import { summarisePurchases, type Purchase } from '@/lib/purchases';

const dateFormatter = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', timeZone: 'UTC' });

function formatDay(iso: string): string {
  const date = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? '' : dateFormatter.format(date);
}

export default function BoughtSection({ purchases }: { purchases: Purchase[] }) {
  const { formatPrice } = useCurrency();
  const router = useRouter();
  const [removing, setRemoving] = useState<string | null>(null);
  const [error, setError] = useState('');
  const summary = summarisePurchases(purchases);
  const recent = purchases.slice(0, 10);

  async function remove(id: string) {
    if (!window.confirm('Remove this purchase?')) return;
    setRemoving(id);
    setError('');
    try {
      const response = await fetch(`/api/purchases/${id}`, { method: 'DELETE' });
      if (!response.ok) {
        setError('Could not remove it. Try again.');
        return;
      }
      router.refresh();
    } catch {
      setError('Could not remove it. Try again.');
    } finally {
      setRemoving(null);
    }
  }

  return (
    <section className="watch-section glass-surface" id="bought" aria-labelledby="watch-heading-bought">
      <header className="watch-section-head">
        <div className="watch-section-heading">
          <h2 id="watch-heading-bought" className="watch-section-title">
            <span className="watch-section-icon is-info" aria-hidden="true">
              <ShoppingBag size={16} />
            </span>
            <span>Bought</span>
          </h2>
          <InfoTip label="About Bought">
            What you logged with Bought it. Saved compares with the usual price when you bought.
          </InfoTip>
        </div>
        <span className="watch-count">{purchases.length}</span>
      </header>

      <dl className="bought-summary">
        <div>
          <dt>This month</dt>
          <dd>{formatPrice(summary.thisMonth.spent)}</dd>
          {summary.thisMonth.saved > 0 ? <dd className="bought-saved-amount">Saved {formatPrice(summary.thisMonth.saved)}</dd> : null}
        </div>
        <div>
          <dt>Last 12 months</dt>
          <dd>{formatPrice(summary.last12.spent)}</dd>
          {summary.last12.saved > 0 ? <dd className="bought-saved-amount">Saved {formatPrice(summary.last12.saved)}</dd> : null}
        </div>
      </dl>

      <ul className="watch-list">
        {recent.map((purchase) => (
          <li key={purchase.id} className="watch-row bought-row">
            <div className="watch-row-main">
              <span className="watch-item-name">{purchase.productName}</span>
              <div className="watch-meta">
                {purchase.shop ? <span className="watch-shop-name">{purchase.shop}</span> : null}
                {purchase.shop ? (
                  <span className="watch-meta-sep" aria-hidden="true">
                    ·
                  </span>
                ) : null}
                <span className="watch-meta-text">{formatDay(purchase.boughtOn)}</span>
              </div>
            </div>
            <div className="watch-row-end">
              <span className="watch-price">
                {purchase.quantity > 1 ? `${purchase.quantity} × ` : ''}
                {formatPrice(purchase.price)}
              </span>
              <button
                type="button"
                className="icon-button bought-remove"
                aria-label={`Remove purchase of ${purchase.productName}`}
                title="Remove"
                disabled={removing === purchase.id}
                onClick={() => void remove(purchase.id)}
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>
          </li>
        ))}
      </ul>
      {error ? (
        <p className="bought-error" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
