'use client';

import { ShoppingBag } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';

import { formatMoney } from '@/lib/format';

/** "Bought it": log a purchase at the price you paid, so Price watch can add up spend and savings. */
export default function BoughtButton({
  productId,
  productName,
  shop,
  price,
  readOnly
}: {
  productId: string;
  productName: string;
  shop: string | null;
  price: number | null;
  readOnly: boolean;
}) {
  const [phase, setPhase] = useState<'idle' | 'form' | 'saved'>('idle');
  const [priceText, setPriceText] = useState(price === null ? '' : price.toFixed(2));
  const [quantityText, setQuantityText] = useState('1');
  const [usual, setUsual] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const priceRef = useRef<HTMLInputElement>(null);
  const priceId = useId();
  const quantityId = useId();

  useEffect(() => {
    if (phase !== 'saved') return;
    const timer = window.setTimeout(() => setPhase('idle'), 4000);
    return () => window.clearTimeout(timer);
  }, [phase]);

  useEffect(() => {
    if (phase === 'form') priceRef.current?.focus();
  }, [phase]);

  if (readOnly) return null;

  function open() {
    setError('');
    setPriceText(price === null ? '' : price.toFixed(2));
    setQuantityText('1');
    setPhase('form');
    // The usual price is saved with the purchase so savings can be shown later. Best effort.
    void fetch(`/api/products/${productId}/price-insight?days=90`)
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { insight?: { usualPrice?: number | null } } | null) => {
        const value = data?.insight?.usualPrice;
        setUsual(typeof value === 'number' ? value : null);
      })
      .catch(() => setUsual(null));
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/purchases', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId,
          productName,
          shop,
          price: priceText,
          quantity: quantityText,
          usualPrice: usual
        })
      });
      const data = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setError(data?.error ?? 'Could not save. Try again.');
        return;
      }
      setPhase('saved');
    } catch {
      setError('Could not save. Try again.');
    } finally {
      setBusy(false);
    }
  }

  if (phase === 'saved') {
    return (
      <p className="bought-saved" role="status">
        Saved. <Link href="/watch#bought">See Price watch</Link>
      </p>
    );
  }

  if (phase === 'idle') {
    return (
      <div className="bought">
        <button type="button" className="button bought-open" onClick={open}>
          <ShoppingBag size={15} aria-hidden="true" />
          <span>Bought it</span>
        </button>
      </div>
    );
  }

  return (
    <form className="bought bought-form" onSubmit={save} aria-label={`Log a purchase of ${productName}`}>
      <label className="bought-field" htmlFor={priceId}>
        <span>Paid{shop ? ` at ${shop}` : ''}</span>
        <input
          ref={priceRef}
          id={priceId}
          type="number"
          inputMode="decimal"
          step="0.01"
          min="0"
          required
          value={priceText}
          onChange={(event) => setPriceText(event.target.value)}
        />
      </label>
      <label className="bought-field bought-qty" htmlFor={quantityId}>
        <span>Qty</span>
        <input
          id={quantityId}
          type="number"
          inputMode="numeric"
          step="1"
          min="1"
          max="999"
          required
          value={quantityText}
          onChange={(event) => setQuantityText(event.target.value)}
        />
      </label>
      <div className="bought-actions">
        <button type="submit" className="button primary" disabled={busy}>
          {busy ? 'Saving…' : 'Save'}
        </button>
        <button type="button" className="button" disabled={busy} onClick={() => setPhase('idle')}>
          Cancel
        </button>
      </div>
      {usual !== null && usual > 0 ? <p className="bought-note">Usual price {formatMoney(usual)}</p> : null}
      {error ? (
        <p className="bought-error" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}
