'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';

import DisplayMoney from '@/components/DisplayMoney';
import InfoTip from '@/components/InfoTip';
import PausedPriceNote from '@/components/PausedPriceNote';
import ProductVisual from '@/components/ProductVisual';
import TripStops from '@/components/TripStops';
import {
  newestStaleOffer,
  planTrip,
  type GroupRow,
  type GroupSummary,
  type TripPlan as TripPlanData
} from '@/lib/basket';
import { formatLastSeen } from '@/lib/format';
import { isShopPaused } from '@/lib/pausedShops';
import { productThumb } from '@/lib/productImage';
import {
  filterSummaryForTrip,
  isRowBelowGoal,
  type TripRun,
  type TripSuggestions
} from '@/lib/tripRun';

function bestOfferMeta(row: GroupRow, summary: GroupSummary): {
  kind: 'fresh' | 'stale' | 'unavailable' | 'no_price';
  shopName?: string;
  price?: number;
  at?: string | null;
} {
  let cheapestFresh: { shopName: string; price: number } | null = null;
  for (const shop of summary.group.shops) {
    const cell = row.cells[shop.key];
    if (cell?.kind === 'fresh') {
      if (!cheapestFresh || cell.price < cheapestFresh.price) {
        cheapestFresh = { shopName: shop.name, price: cell.price };
      }
    }
  }
  if (cheapestFresh) {
    return { kind: 'fresh', shopName: cheapestFresh.shopName, price: cheapestFresh.price };
  }
  const stale = newestStaleOffer(row, summary.group.shops);
  if (stale) {
    return { kind: 'stale', shopName: stale.shop.name, price: stale.price, at: stale.at };
  }
  const out = summary.group.shops.some(({ key }) => row.cells[key]?.kind === 'unavailable');
  return { kind: out ? 'unavailable' : 'no_price' };
}

export default function TripPlan({
  summary,
  plan,
  initialRun = null,
  suggestions,
  hasPartnerLink = false,
  readOnly = false
}: {
  summary: GroupSummary;
  plan: TripPlanData;
  initialRun?: TripRun | null;
  suggestions?: TripSuggestions;
  hasPartnerLink?: boolean;
  readOnly?: boolean;
}) {
  const validGroupIds = useMemo(
    () => new Set(summary.rows.map((row) => row.product.id)),
    [summary.rows]
  );

  const initialSavedIds = useMemo(
    () =>
      (initialRun?.items ?? [])
        .map((item) => item.productId)
        .filter((id) => validGroupIds.has(id)),
    [initialRun, validGroupIds]
  );

  const [savedIds, setSavedIds] = useState<string[]>(initialSavedIds);
  const [scope, setScope] = useState<'trip' | 'all'>(
    initialSavedIds.length > 0 ? 'trip' : 'all'
  );
  const [editing, setEditing] = useState(false);
  const [draftIds, setDraftIds] = useState<string[]>(initialSavedIds);
  const [busy, setBusy] = useState<'save' | 'clear' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const buyNowSet = useMemo(
    () => new Set(suggestions?.buyNowIds ?? []),
    [suggestions]
  );
  const restockSet = useMemo(
    () => new Set(suggestions?.restockDueIds ?? []),
    [suggestions]
  );
  const recommendedIds = suggestions?.recommendedIds ?? [];

  const activeSummary = useMemo(() => {
    if (savedIds.length === 0 || scope === 'all') return summary;
    return filterSummaryForTrip(summary, savedIds);
  }, [savedIds, scope, summary]);

  const activePlan = useMemo(() => {
    if (savedIds.length === 0 || scope === 'all') return plan;
    return planTrip(activeSummary, summary.compareBy);
  }, [activeSummary, plan, savedIds.length, scope, summary.compareBy]);

  const draftPreview = useMemo(() => {
    if (!editing || draftIds.length === 0) return null;
    const sub = filterSummaryForTrip(summary, draftIds);
    return planTrip(sub, summary.compareBy);
  }, [draftIds, editing, summary]);

  const draftSet = useMemo(() => new Set(draftIds), [draftIds]);

  function openPicker(preselect?: string[]) {
    setError(null);
    if (preselect) {
      setDraftIds(preselect);
    } else if (savedIds.length > 0) {
      setDraftIds(savedIds);
    } else {
      setDraftIds([]);
    }
    setEditing(true);
  }

  function toggleItem(productId: string) {
    setError(null);
    setDraftIds((current) =>
      current.includes(productId)
        ? current.filter((id) => id !== productId)
        : [...current, productId]
    );
  }

  async function saveTrip() {
    if (draftIds.length === 0) {
      setError('Pick at least one item for your trip.');
      return;
    }
    setBusy('save');
    setError(null);
    try {
      const response = await fetch('/api/trip-run', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopGroup: summary.group.key,
          productIds: draftIds
        })
      });
      const result = (await response.json().catch(() => null)) as
        | { run?: TripRun; error?: string }
        | null;
      if (!response.ok || !result?.run) {
        setError(result?.error || 'Could not save this trip.');
        return;
      }
      const nextIds = result.run.items
        .map((item) => item.productId)
        .filter((id) => validGroupIds.has(id));
      setSavedIds(nextIds);
      setScope('trip');
      setEditing(false);
    } catch {
      setError('Could not connect. Try again.');
    } finally {
      setBusy(null);
    }
  }

  async function markTripDone() {
    setBusy('clear');
    setError(null);
    try {
      const response = await fetch(
        `/api/trip-run?group=${encodeURIComponent(summary.group.key)}`,
        { method: 'DELETE' }
      );
      const result = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setError(result?.error || 'Could not clear this trip.');
        return;
      }
      setSavedIds([]);
      setDraftIds([]);
      setScope('all');
      setEditing(false);
    } catch {
      setError('Could not connect. Try again.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="trip-plan">
      {!readOnly && summary.rows.length > 0 ? (
        <section className="trip-run-bar glass-surface" aria-label="Weekend trip">
          <div className="trip-run-bar-main">
            {savedIds.length > 0 && !editing ? (
              <div className="compare-views" role="group" aria-label="Trip items shown">
                <button
                  type="button"
                  className={`compare-view${scope === 'trip' ? ' is-active' : ''}`}
                  aria-pressed={scope === 'trip'}
                  onClick={() => setScope('trip')}
                >
                  This trip ({savedIds.length})
                </button>
                <button
                  type="button"
                  className={`compare-view${scope === 'all' ? ' is-active' : ''}`}
                  aria-pressed={scope === 'all'}
                  onClick={() => setScope('all')}
                >
                  All items ({summary.rows.length})
                </button>
              </div>
            ) : (
              <span className="trip-run-heading">Weekend trip</span>
            )}
            <InfoTip label="About weekend trip">
              Pick items you plan to buy this weekend. Your saved trip also shows on your Partner link.
            </InfoTip>
            {savedIds.length > 0 && !editing ? (
              hasPartnerLink ? (
                <span className="trip-run-shared">On Partner link</span>
              ) : (
                <Link className="trip-run-share-link" href="/account#partner-link">
                  Partner link
                </Link>
              )
            ) : null}
          </div>

          {!editing ? (
            <div className="trip-run-actions">
              {savedIds.length === 0 && recommendedIds.length > 0 ? (
                <button
                  type="button"
                  className="button secondary trip-run-btn"
                  onClick={() => openPicker(recommendedIds)}
                  disabled={busy !== null}
                >
                  Buy now &amp; due ({recommendedIds.length})
                </button>
              ) : null}
              <button
                type="button"
                className="button secondary trip-run-btn"
                onClick={() => openPicker()}
                disabled={busy !== null}
              >
                {savedIds.length > 0 ? 'Edit picks' : 'Pick items'}
              </button>
              {savedIds.length > 0 ? (
                <button
                  type="button"
                  className="button secondary trip-run-btn"
                  onClick={markTripDone}
                  disabled={busy !== null}
                >
                  {busy === 'clear' ? 'Clearing…' : 'Mark done'}
                </button>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}

      {error ? (
        <div className="alert" role="alert">
          {error}
        </div>
      ) : null}

      {editing ? (
        <section className="trip-picker glass-surface" aria-label="Pick items for this trip">
          <div className="trip-picker-head">
            <div className="trip-picker-quick">
              {recommendedIds.length > 0 ? (
                <button
                  type="button"
                  className="trip-quick-chip"
                  onClick={() => setDraftIds(recommendedIds)}
                  disabled={busy !== null}
                >
                  Buy now &amp; due ({recommendedIds.length})
                </button>
              ) : null}
              <button
                type="button"
                className="trip-quick-chip"
                onClick={() => setDraftIds(summary.rows.map((row) => row.product.id))}
                disabled={busy !== null}
              >
                All ({summary.rows.length})
              </button>
              <button
                type="button"
                className="trip-quick-chip"
                onClick={() => setDraftIds([])}
                disabled={busy !== null}
              >
                None
              </button>
            </div>
            <span className="trip-picker-count">
              {draftIds.length} picked
            </span>
          </div>

          <ul className="trip-pick-list">
            {summary.rows.map((row) => {
              const id = row.product.id;
              const checked = draftSet.has(id);
              const offer = bestOfferMeta(row, summary);
              const offerPaused = Boolean(offer.shopName && isShopPaused(offer.shopName));
              const buyNow = buyNowSet.has(id);
              const restock = restockSet.has(id);
              const belowGoal = isRowBelowGoal(row);
              const seen = offer.kind === 'stale' ? formatLastSeen(offer.at ?? null) : '';

              return (
                <li key={id} className={`trip-pick-item${checked ? ' is-selected' : ''}`}>
                  <label className="trip-pick-row">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleItem(id)}
                      disabled={busy !== null}
                    />
                    <span className="trip-pick-main">
                      <ProductVisual
                        source={productThumb(row.product)}
                        name={row.product.name}
                        category={row.product.categoryName}
                      />
                      <span className="trip-pick-text">
                        <span className="trip-pick-name">{row.product.name}</span>
                        {buyNow || restock || belowGoal ? (
                          <span className="trip-pick-tags">
                            {belowGoal ? <span className="trip-tag is-success">Below goal</span> : null}
                            {buyNow ? <span className="trip-tag is-brand">Buy now</span> : null}
                            {restock ? <span className="trip-tag is-warn">Restock due</span> : null}
                          </span>
                        ) : null}
                      </span>
                    </span>
                    <span className="trip-pick-price">
                      {offer.kind === 'fresh' && offer.price !== undefined ? (
                        <>
                          <span className="trip-item-price">
                            <DisplayMoney value={offer.price} />
                          </span>
                          <small className="trip-item-unit">{offer.shopName}</small>
                          {offerPaused ? <PausedPriceNote retailerOrUrl={offer.shopName} /> : null}
                        </>
                      ) : offer.kind === 'stale' && offer.price !== undefined ? (
                        <>
                          <span className="trip-unpriced-price">
                            <DisplayMoney value={offer.price} />
                          </span>
                          {offerPaused ? (
                            <PausedPriceNote retailerOrUrl={offer.shopName} />
                          ) : (
                            <small className="trip-unpriced-meta">
                              {seen ? `Last seen ${seen}` : offer.shopName}
                            </small>
                          )}
                        </>
                      ) : (
                        <small className="trip-unpriced-meta">
                          {offer.kind === 'unavailable' ? 'Out of stock' : 'No price yet'}
                        </small>
                      )}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>

          <div className="trip-picker-foot">
            <span className="trip-picker-total">
              {draftPreview && draftPreview.stops.length > 0 ? (
                <>
                  Est.{' '}
                  <b>
                    <DisplayMoney value={draftPreview.total} />
                  </b>
                </>
              ) : (
                <span>{draftIds.length === 0 ? 'Nothing picked yet' : 'No fresh prices picked'}</span>
              )}
            </span>
            <div className="trip-picker-buttons">
              <button
                type="button"
                className="button secondary trip-run-btn"
                onClick={() => {
                  setError(null);
                  setEditing(false);
                }}
                disabled={busy !== null}
              >
                Cancel
              </button>
              <button
                type="button"
                className="button primary trip-run-btn"
                onClick={saveTrip}
                disabled={busy !== null || draftIds.length === 0}
              >
                {busy === 'save' ? 'Saving…' : 'Save trip'}
              </button>
            </div>
          </div>
        </section>
      ) : (
        <TripStops summary={activeSummary} plan={activePlan} />
      )}
    </div>
  );
}
