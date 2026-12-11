'use client';

import { Check, CheckCircle2, ShoppingBag } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';

import { useCurrency } from '@/components/CurrencyProvider';
import PausedPriceNote from '@/components/PausedPriceNote';
import ProductVisual from '@/components/ProductVisual';
import RetailerLogo from '@/components/RetailerLogo';
import type { CollectionMark } from '@/lib/collection';
import { setCachedCollectionMark } from '@/lib/collectionClient';
import { formatLastSeen } from '@/lib/format';
import { isLinkPaused } from '@/lib/pausedShops';
import { buildPocketFacts, type PocketReason, type PocketRow, type PocketViewModel } from '@/lib/pocketView';

const REASON_META: Record<PocketReason, { label: string; tone: string }> = {
  below_goal: { label: 'Below goal', tone: 'is-success' },
  buy_now: { label: 'Buy now', tone: 'is-brand' },
  restock_due: { label: 'Restock due', tone: 'is-warn' },
  wanted: { label: 'Wanted', tone: 'is-info' }
};

function formatRestockTiming(daysOverdue: number | null): string | null {
  if (daysOverdue === null) return null;
  if (daysOverdue > 0) return `${daysOverdue}d overdue`;
  if (daysOverdue === 0) return 'Due today';
  return `Due in ${Math.abs(daysOverdue)}d`;
}

function PocketRowItem({
  row,
  showShopName,
  readOnly,
  isBoughtOpen,
  boughtPrice,
  boughtBusy,
  isBoughtSaved,
  boughtError,
  ownedBusy,
  isOwnedSaved,
  ownedError,
  onOpenBought,
  onChangeBoughtPrice,
  onCancelBought,
  onSaveBought,
  onMarkOwned
}: {
  row: PocketRow;
  showShopName: boolean;
  readOnly: boolean;
  isBoughtOpen: boolean;
  boughtPrice: string;
  boughtBusy: boolean;
  isBoughtSaved: boolean;
  boughtError: string | null;
  ownedBusy: boolean;
  isOwnedSaved: boolean;
  ownedError: string | null;
  onOpenBought: (row: PocketRow) => void;
  onChangeBoughtPrice: (value: string) => void;
  onCancelBought: () => void;
  onSaveBought: (row: PocketRow) => void;
  onMarkOwned: (row: PocketRow) => void;
}) {
  const { formatPrice, formatUnitPrice } = useCurrency();
  const priceInputId = useId();
  const priceInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isBoughtOpen) {
      priceInputRef.current?.focus();
    }
  }, [isBoughtOpen]);

  const shopLabel = row.knownShopKey || row.shopName;
  const pausedShop = isLinkPaused({ url: row.shopUrl, retailer: shopLabel });
  const staleLabel = row.isStale ? formatLastSeen(row.staleAt) : '';
  const restockTiming = row.reasons.includes('restock_due')
    ? formatRestockTiming(row.restockDaysOverdue)
    : null;
  const belowGoal = row.reasons.includes('below_goal');

  const facts = buildPocketFacts(row, formatPrice, formatUnitPrice);

  return (
    <li className="pocket-row">
      <div className="pocket-row-top">
        <div className="watch-thumb" aria-hidden="true">
          <ProductVisual source={row.thumb} name={row.name} category={row.categoryName} />
        </div>

        <div className="pocket-row-main">
          <Link className="pocket-item-name" href={`/#p-${row.productId}`}>
            {row.name}
          </Link>

          <div className="pocket-tags">
            {row.reasons.map((reason) => {
              const meta = REASON_META[reason];
              return (
                <span key={reason} className={`watch-tag ${meta.tone}`}>
                  {meta.label}
                </span>
              );
            })}
            {showShopName ? (
              <span className="watch-shop">
                <RetailerLogo retailer={row.shopName} url={row.shopUrl ?? undefined} />
                <span className="watch-shop-name">{row.shopName}</span>
              </span>
            ) : null}
            {restockTiming ? <span className="pocket-note">{restockTiming}</span> : null}
            {row.collectionNote ? <span className="pocket-note">{row.collectionNote}</span> : null}
          </div>
        </div>

        <div className="pocket-row-price">
          {row.freshPrice !== null ? (
            <>
              <span className={`pocket-price${belowGoal ? ' is-goal' : ''}`}>
                {formatPrice(row.freshPrice)}
              </span>
              {pausedShop ? <PausedPriceNote retailerOrUrl={row.shopUrl} retailer={shopLabel} /> : null}
            </>
          ) : row.isStale && row.displayPrice !== null ? (
            <>
              <span className="pocket-price is-stale">{formatPrice(row.displayPrice)}</span>
              {pausedShop ? (
                <PausedPriceNote retailerOrUrl={row.shopUrl} retailer={shopLabel} />
              ) : staleLabel ? (
                <span className="pocket-last-seen">
                  Last seen <time dateTime={row.staleAt ?? undefined}>{staleLabel}</time>
                </span>
              ) : null}
            </>
          ) : !pausedShop && row.isUnavailable ? (
            <span className="pocket-price is-muted">Unavailable</span>
          ) : (
            <span className="pocket-price is-muted">No price</span>
          )}
        </div>
      </div>

      {facts.length > 0 ? (
        <div className="pocket-facts">
          {facts.map((fact, index) => (
            <span key={fact} className="pocket-fact">
              {index > 0 ? (
                <span className="pocket-fact-sep" aria-hidden="true">
                  ·
                </span>
              ) : null}
              <span>{fact}</span>
            </span>
          ))}
        </div>
      ) : null}

      <div className="pocket-actions">
        {isBoughtOpen ? (
          <form
            className="pocket-bought-form"
            onSubmit={(event) => {
              event.preventDefault();
              onSaveBought(row);
            }}
            aria-label={`Log purchase for ${row.name}`}
          >
            <label className="pocket-bought-field" htmlFor={priceInputId}>
              <span>Paid</span>
              <input
                ref={priceInputRef}
                id={priceInputId}
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                required
                value={boughtPrice}
                onChange={(event) => onChangeBoughtPrice(event.target.value)}
                disabled={boughtBusy || readOnly}
              />
            </label>
            <button type="submit" className="pocket-action-btn is-primary" disabled={boughtBusy || readOnly}>
              {boughtBusy ? 'Saving…' : 'Save'}
            </button>
            <button
              type="button"
              className="pocket-action-btn"
              disabled={boughtBusy}
              onClick={onCancelBought}
            >
              Cancel
            </button>
          </form>
        ) : isBoughtSaved ? (
          <span className="pocket-done" role="status">
            <Check size={14} aria-hidden="true" />
            Bought
          </span>
        ) : (
          <button
            type="button"
            className="pocket-action-btn"
            disabled={readOnly}
            title={readOnly ? 'Example list cannot be changed' : undefined}
            onClick={() => onOpenBought(row)}
          >
            <ShoppingBag size={14} aria-hidden="true" />
            <span>Bought</span>
          </button>
        )}

        {row.showOwnedAction ? (
          isOwnedSaved ? (
            <span className="pocket-done" role="status">
              <CheckCircle2 size={14} aria-hidden="true" />
              Owned
            </span>
          ) : (
            <button
              type="button"
              className="pocket-action-btn"
              disabled={readOnly || ownedBusy}
              title={readOnly ? 'Example list cannot be changed' : undefined}
              onClick={() => onMarkOwned(row)}
            >
              <CheckCircle2 size={14} aria-hidden="true" />
              <span>
                {ownedBusy ? 'Saving…' : row.collectionStatus === 'owned' ? 'Owned +1' : 'Owned'}
              </span>
            </button>
          )
        ) : null}
      </div>

      {boughtError ? (
        <p className="pocket-error" role="alert">
          {boughtError}
        </p>
      ) : null}
      {ownedError ? (
        <p className="pocket-error" role="alert">
          {ownedError}
        </p>
      ) : null}
    </li>
  );
}

export default function PocketView({
  view,
  readOnly,
  initialShop = null
}: {
  view: PocketViewModel;
  readOnly: boolean;
  initialShop?: string | null;
}) {
  const validInitial =
    initialShop && view.shops.some((shop) => shop.key === initialShop) ? initialShop : 'all';
  const [selectedShop, setSelectedShop] = useState<string>(validInitial);

  const [boughtOpenKey, setBoughtOpenKey] = useState<string | null>(null);
  const [boughtPrice, setBoughtPrice] = useState('');
  const [boughtBusyKey, setBoughtBusyKey] = useState<string | null>(null);
  const [boughtSavedIds, setBoughtSavedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [boughtError, setBoughtError] = useState<{ key: string; message: string } | null>(null);

  const [ownedBusyId, setOwnedBusyId] = useState<string | null>(null);
  const [ownedSavedIds, setOwnedSavedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [ownedError, setOwnedError] = useState<{ key: string; message: string } | null>(null);

  function selectShop(shopKey: string) {
    setSelectedShop(shopKey);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (shopKey === 'all') url.searchParams.delete('shop');
      else url.searchParams.set('shop', shopKey);
      window.history.replaceState(null, '', url.pathname + url.search);
    }
  }

  function handleOpenBought(row: PocketRow) {
    if (readOnly) return;
    setBoughtError(null);
    const seed = row.freshPrice ?? row.displayPrice;
    setBoughtPrice(seed !== null ? seed.toFixed(2) : '');
    setBoughtOpenKey(row.key);
  }

  async function handleSaveBought(row: PocketRow) {
    if (readOnly || boughtBusyKey) return;
    setBoughtBusyKey(row.key);
    setBoughtError(null);
    try {
      const response = await fetch('/api/purchases', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: row.productId,
          productName: row.name,
          shop: row.shopKey === 'other' ? null : row.shopName,
          price: boughtPrice,
          quantity: 1,
          usualPrice: row.usual
        })
      });
      const data = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setBoughtError({ key: row.key, message: data?.error ?? 'Could not save. Try again.' });
        return;
      }
      setBoughtSavedIds((prev) => new Set(prev).add(row.productId));
      setBoughtOpenKey(null);
    } catch {
      setBoughtError({ key: row.key, message: 'Could not save. Try again.' });
    } finally {
      setBoughtBusyKey(null);
    }
  }

  async function handleMarkOwned(row: PocketRow) {
    if (readOnly || ownedBusyId === row.productId) return;
    setOwnedBusyId(row.productId);
    setOwnedError(null);
    try {
      const nextQuantity = row.collectionStatus === 'owned' ? row.collectionQuantity + 1 : 1;
      const response = await fetch('/api/collection', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: row.productId,
          status: 'owned',
          quantity: nextQuantity,
          note: row.collectionNote
        })
      });
      const data = (await response.json().catch(() => null)) as {
        mark?: CollectionMark;
        error?: string;
      } | null;
      if (!response.ok || !data?.mark) {
        setOwnedError({ key: row.key, message: data?.error ?? 'Could not save. Try again.' });
        return;
      }
      setCachedCollectionMark(row.productId, data.mark);
      setOwnedSavedIds((prev) => new Set(prev).add(row.productId));
    } catch {
      setOwnedError({ key: row.key, message: 'Could not save. Try again.' });
    } finally {
      setOwnedBusyId(null);
    }
  }

  if (view.totalCount === 0) {
    return (
      <section className="watch-empty glass-surface">
        <p>Nothing due at a shop right now.</p>
        <div className="pocket-empty-actions">
          <Link className="button primary" href="/">
            Dashboard
          </Link>
          <Link className="button" href="/watch">
            Price watch
          </Link>
        </div>
      </section>
    );
  }

  const activeShop =
    selectedShop === 'all' ? null : (view.shops.find((shop) => shop.key === selectedShop) ?? null);
  const rows = activeShop ? activeShop.items : view.allItems;

  return (
    <div className="pocket-body">
      <div className="pocket-shops" role="group" aria-label="Filter by shop">
        <button
          type="button"
          className={`pocket-shop-pill${selectedShop === 'all' ? ' is-active' : ''}`}
          aria-pressed={selectedShop === 'all'}
          onClick={() => selectShop('all')}
        >
          <span>All shops</span>
          <span className="pocket-shop-count">{view.totalCount}</span>
        </button>

        {view.shops.map((shop) => {
          const active = selectedShop === shop.key;
          return (
            <button
              key={shop.key}
              type="button"
              className={`pocket-shop-pill${active ? ' is-active' : ''}`}
              data-shop={shop.knownShopKey ?? undefined}
              aria-pressed={active}
              onClick={() => selectShop(shop.key)}
            >
              <RetailerLogo retailer={shop.name} url={shop.sampleUrl ?? undefined} />
              <span>{shop.name}</span>
              <span className="pocket-shop-count">{shop.items.length}</span>
            </button>
          );
        })}
      </div>

      <section
        className="pocket-section glass-surface"
        aria-label={activeShop ? `${activeShop.name} items` : 'All shop items'}
      >
        <ul className="pocket-list">
          {rows.map((row) => (
            <PocketRowItem
              key={row.key}
              row={row}
              showShopName={activeShop === null}
              readOnly={readOnly}
              isBoughtOpen={boughtOpenKey === row.key}
              boughtPrice={boughtPrice}
              boughtBusy={boughtBusyKey === row.key}
              isBoughtSaved={boughtSavedIds.has(row.productId)}
              boughtError={boughtError?.key === row.key ? boughtError.message : null}
              ownedBusy={ownedBusyId === row.productId}
              isOwnedSaved={ownedSavedIds.has(row.productId)}
              ownedError={ownedError?.key === row.key ? ownedError.message : null}
              onOpenBought={handleOpenBought}
              onChangeBoughtPrice={setBoughtPrice}
              onCancelBought={() => setBoughtOpenKey(null)}
              onSaveBought={handleSaveBought}
              onMarkOwned={handleMarkOwned}
            />
          ))}
        </ul>
      </section>
    </div>
  );
}
