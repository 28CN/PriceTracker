'use client';

import { Columns2, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useId, useMemo, useState } from 'react';

import DisplayMoney from '@/components/DisplayMoney';
import DisplayUnitPrice from '@/components/DisplayUnitPrice';
import InfoTip from '@/components/InfoTip';
import PausedPriceNote from '@/components/PausedPriceNote';
import PipArt from '@/components/PipArt';
import ProductVisual from '@/components/ProductVisual';
import RetailerLogo from '@/components/RetailerLogo';
import { formatLastSeen } from '@/lib/format';
import {
  createComparisonId,
  evaluateSavedComparison,
  MAX_COMPARISON_ITEMS,
  MAX_COMPARISON_NAME_LENGTH,
  MAX_SAVED_COMPARISONS,
  MIN_COMPARISON_ITEMS,
  resolveProductOfferForComparison,
  suggestQuickComparisonDrafts,
  type ComparisonMode,
  type ComparisonRow,
  type ComparisonWatchSnapshot,
  type QuickComparisonDraft,
  type SavedComparison
} from '@/lib/savedComparisons';
import type { ProductView } from '@/lib/types';

import styles from './SavedComparisons.module.css';

type EditorState = {
  mode: 'create' | 'edit';
  editingId: string | null;
  name: string;
  compareBy: ComparisonMode;
  productIds: string[];
};

function PriceStatusBlock({ row }: { row: ComparisonRow }) {
  if (row.state === 'fresh' && row.price !== null) {
    return (
      <>
        <span className={styles.priceValue}>
          <DisplayMoney value={row.price} />
        </span>
        {row.shop ? (
          <span className={styles.shopLine}>
            <RetailerLogo retailer={row.shop} url={row.shopUrl} />
            <span>{row.shop}</span>
          </span>
        ) : null}
      </>
    );
  }

  if (row.state === 'paused' && row.price !== null) {
    return (
      <>
        <span className={`${styles.priceValue} ${styles.priceStale}`}>
          <DisplayMoney value={row.price} />
        </span>
        <PausedPriceNote retailerOrUrl={row.shopUrl ?? row.shop} retailer={row.shop} />
      </>
    );
  }

  if (row.state === 'stale' && row.price !== null) {
    const seen = formatLastSeen(row.checkedAt);
    return (
      <>
        <span className={`${styles.priceValue} ${styles.priceStale}`}>
          <DisplayMoney value={row.price} />
        </span>
        <span className={styles.subValue}>
          {row.shop ? `${row.shop} · ` : ''}
          {seen && row.checkedAt ? (
            <>
              Last seen <time dateTime={row.checkedAt}>{seen}</time>
            </>
          ) : (
            'Stale price'
          )}
        </span>
      </>
    );
  }

  return (
    <span className={styles.subValue}>
      {row.state === 'unavailable' ? 'Unavailable' : 'No price yet'}
    </span>
  );
}

function DifferenceBadge({
  row,
  effectiveBy,
  unitPer
}: {
  row: ComparisonRow;
  effectiveBy: ComparisonMode;
  unitPer: '100g' | 'L' | 'each' | null;
}) {
  if (!row.compared) {
    return <span className={styles.subValue}>Not compared</span>;
  }
  if (row.isWinner) {
    return (
      <span className={`${styles.tag} ${styles.tagSuccess}`}>
        {effectiveBy === 'unit' && unitPer
          ? unitPer === 'each'
            ? 'Cheapest each'
            : `Cheapest / ${unitPer}`
          : 'Cheapest'}
      </span>
    );
  }
  if (effectiveBy === 'unit' && row.unitExtraAmount !== null && unitPer) {
    return (
      <span className={styles.diffPlus}>
        +<DisplayMoney value={row.unitExtraAmount} />
        {unitPer === 'each' ? ' each' : ` / ${unitPer}`}
        {row.extraPct ? ` (+${row.extraPct}%)` : ''}
      </span>
    );
  }
  if (row.extraAmount !== null) {
    return (
      <span className={styles.diffPlus}>
        +<DisplayMoney value={row.extraAmount} />
        {row.extraPct ? ` (+${row.extraPct}%)` : ''}
      </span>
    );
  }
  return <span className={styles.subValue}>Tied</span>;
}

export default function SavedComparisons({
  products,
  watchSnapshots,
  initialComparisons,
  readOnly = false,
  previewLocalOnly = false
}: {
  products: ProductView[];
  watchSnapshots: ComparisonWatchSnapshot[];
  initialComparisons: SavedComparison[];
  readOnly?: boolean;
  previewLocalOnly?: boolean;
}) {
  const nameInputId = useId();
  const searchInputId = useId();

  const [comparisons, setComparisons] = useState<SavedComparison[]>(initialComparisons);
  const [selectedId, setSelectedId] = useState<string | null>(
    initialComparisons[0]?.id ?? null
  );
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [search, setSearch] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const watchByProductId = useMemo(
    () => new Map(watchSnapshots.map((item) => [item.id, item])),
    [watchSnapshots]
  );

  const activeComparison = useMemo(() => {
    if (comparisons.length === 0) return null;
    return comparisons.find((item) => item.id === selectedId) ?? comparisons[0];
  }, [comparisons, selectedId]);

  const evaluation = useMemo(() => {
    if (!activeComparison) return null;
    return evaluateSavedComparison(activeComparison, products, watchByProductId);
  }, [activeComparison, products, watchByProductId]);

  const quickDrafts = useMemo(
    () => (comparisons.length === 0 ? suggestQuickComparisonDrafts(products) : []),
    [comparisons.length, products]
  );

  const pickerProducts = useMemo(() => {
    const query = search.trim().toLowerCase();
    const list = query
      ? products.filter(
          (product) =>
            product.name.toLowerCase().includes(query) ||
            (product.categoryName ?? '').toLowerCase().includes(query) ||
            product.links.some((link) => link.retailer.toLowerCase().includes(query))
        )
      : products;
    return [...list].sort((a, b) => a.name.localeCompare(b.name));
  }, [products, search]);

  async function persistComparisons(
    next: SavedComparison[],
    successMessage: string,
    nextSelectedId?: string | null
  ): Promise<boolean> {
    if (readOnly || previewLocalOnly) {
      setComparisons(next);
      if (nextSelectedId !== undefined) setSelectedId(nextSelectedId);
      setStatus(successMessage);
      return true;
    }

    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      const res = await fetch('/api/preferences/saved-comparisons', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ comparisons: next })
      });
      const payload = (await res.json().catch(() => null)) as {
        comparisons?: SavedComparison[];
        error?: string;
      } | null;
      if (!res.ok || !payload?.comparisons) {
        setError(payload?.error || 'Could not save comparisons. Please try again.');
        return false;
      }
      setComparisons(payload.comparisons);
      if (nextSelectedId !== undefined) {
        setSelectedId(nextSelectedId);
      }
      setStatus(successMessage);
      return true;
    } catch {
      setError('Could not connect. Please try again.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  function openCreate(draft?: QuickComparisonDraft) {
    setError(null);
    setStatus(null);
    setConfirmDeleteId(null);
    setSearch('');
    setEditor({
      mode: 'create',
      editingId: null,
      name: draft?.name ?? '',
      compareBy: draft?.compareBy ?? 'price',
      productIds: draft?.productIds ?? []
    });
  }

  function openEdit(target: SavedComparison) {
    setError(null);
    setStatus(null);
    setConfirmDeleteId(null);
    setSearch('');
    setEditor({
      mode: 'edit',
      editingId: target.id,
      name: target.name,
      compareBy: target.compareBy,
      productIds: [...target.productIds]
    });
  }

  function togglePickerProduct(productId: string) {
    if (!editor) return;
    setError(null);
    setEditor((current) => {
      if (!current) return null;
      if (current.productIds.includes(productId)) {
        return {
          ...current,
          productIds: current.productIds.filter((id) => id !== productId)
        };
      }
      if (current.productIds.length >= MAX_COMPARISON_ITEMS) {
        setError(`Choose at most ${MAX_COMPARISON_ITEMS} items per comparison.`);
        return current;
      }
      return {
        ...current,
        productIds: [...current.productIds, productId]
      };
    });
  }

  async function saveEditor(event: React.FormEvent) {
    event.preventDefault();
    if (!editor) return;

    const cleanName = editor.name.trim().replace(/\s+/g, ' ');
    if (!cleanName) {
      setError('Give this comparison a short name.');
      return;
    }
    if (cleanName.length > MAX_COMPARISON_NAME_LENGTH) {
      setError(`Keep the name under ${MAX_COMPARISON_NAME_LENGTH} characters.`);
      return;
    }
    if (editor.productIds.length < MIN_COMPARISON_ITEMS) {
      setError(`Pick at least ${MIN_COMPARISON_ITEMS} tracked items to compare.`);
      return;
    }
    if (
      editor.mode === 'create' &&
      comparisons.length >= MAX_SAVED_COMPARISONS
    ) {
      setError(`You can save up to ${MAX_SAVED_COMPARISONS} comparisons.`);
      return;
    }

    const nowIso = new Date().toISOString();
    const id =
      editor.mode === 'edit' && editor.editingId
        ? editor.editingId
        : createComparisonId(comparisons.map((item) => item.id));

    const entry: SavedComparison = {
      id,
      name: cleanName,
      compareBy: editor.compareBy,
      productIds: editor.productIds,
      updatedAt: nowIso
    };

    const next =
      editor.mode === 'edit'
        ? comparisons.map((item) => (item.id === id ? entry : item))
        : [...comparisons, entry];

    const ok = await persistComparisons(
      next,
      editor.mode === 'edit' ? `Updated “${cleanName}”.` : `Saved “${cleanName}”.`,
      id
    );
    if (ok) {
      setEditor(null);
    }
  }

  async function switchActiveMode(mode: ComparisonMode) {
    if (!activeComparison || activeComparison.compareBy === mode || busy) return;
    const updated: SavedComparison = {
      ...activeComparison,
      compareBy: mode,
      updatedAt: new Date().toISOString()
    };
    const next = comparisons.map((item) => (item.id === updated.id ? updated : item));
    await persistComparisons(
      next,
      mode === 'unit' ? 'Comparing per unit.' : 'Comparing by sticker price.',
      updated.id
    );
  }

  async function confirmDelete(target: SavedComparison) {
    const next = comparisons.filter((item) => item.id !== target.id);
    const nextSelected = next[0]?.id ?? null;
    const ok = await persistComparisons(next, `Deleted “${target.name}”.`, nextSelected);
    if (ok) {
      setConfirmDeleteId(null);
    }
  }

  const canCreateMore = !readOnly && products.length >= MIN_COMPARISON_ITEMS && comparisons.length < MAX_SAVED_COMPARISONS;

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <div className={styles.titleRow}>
          <span className={styles.titleIcon} aria-hidden="true">
            <Columns2 size={20} strokeWidth={1.9} />
          </span>
          <h1 className={styles.title}>
            Saved comparisons
            <InfoTip label="About Saved comparisons">
              Compare any 2 to 8 tracked items side by side — across different brands, pack sizes, or shops — by price
              or per unit. Prices update automatically from your watchlist.
            </InfoTip>
          </h1>
        </div>

        <div className={styles.headActions}>
          {canCreateMore && comparisons.length > 0 && !editor ? (
            <button
              type="button"
              className={styles.primaryBtn}
              onClick={() => openCreate()}
              disabled={busy}
            >
              <Plus size={16} aria-hidden="true" />
              <span>New comparison</span>
            </button>
          ) : null}
          <Link href="/compare" className={styles.secondaryBtn}>
            Rival shops
          </Link>
        </div>
      </header>

      {error ? (
        <p className={styles.errorMsg} role="alert">
          {error}
        </p>
      ) : null}

      {status ? (
        <p className={styles.statusMsg} role="status">
          {status}
        </p>
      ) : null}

      {editor ? (
        <form className={styles.editor} onSubmit={(event) => void saveEditor(event)}>
          <h2 className={styles.editorTitle}>
            {editor.mode === 'edit' ? 'Edit saved comparison' : 'New saved comparison'}
          </h2>

          <div className={styles.fieldGrid}>
            <div className={styles.field}>
              <label htmlFor={nameInputId} className={styles.label}>
                Comparison name
              </label>
              <input
                id={nameInputId}
                type="text"
                className={styles.input}
                value={editor.name}
                maxLength={MAX_COMPARISON_NAME_LENGTH}
                placeholder="e.g. Coffee per 100g, Soft drinks, Nappies"
                onChange={(event) =>
                  setEditor((current) =>
                    current ? { ...current, name: event.target.value } : null
                  )
                }
                disabled={busy}
              />
            </div>

            <div className={styles.field}>
              <span className={styles.label}>Compare by</span>
              <div className={styles.segmented} role="group" aria-label="Compare by">
                <button
                  type="button"
                  className={`${styles.segBtn}${editor.compareBy === 'price' ? ` ${styles.segBtnActive}` : ''}`}
                  aria-pressed={editor.compareBy === 'price'}
                  onClick={() =>
                    setEditor((current) =>
                      current ? { ...current, compareBy: 'price' } : null
                    )
                  }
                  disabled={busy}
                >
                  Price
                </button>
                <button
                  type="button"
                  className={`${styles.segBtn}${editor.compareBy === 'unit' ? ` ${styles.segBtnActive}` : ''}`}
                  aria-pressed={editor.compareBy === 'unit'}
                  onClick={() =>
                    setEditor((current) =>
                      current ? { ...current, compareBy: 'unit' } : null
                    )
                  }
                  disabled={busy}
                >
                  Per unit
                </button>
              </div>
            </div>
          </div>

          <div className={styles.field}>
            <div className={styles.pickerHead}>
              <label htmlFor={searchInputId} className={styles.label}>
                Pick items from your list
              </label>
              <span className={styles.pickerCount}>
                {editor.productIds.length} of {MAX_COMPARISON_ITEMS} chosen (min {MIN_COMPARISON_ITEMS})
              </span>
            </div>

            <div className={styles.searchWrap}>
              <Search size={15} className={styles.searchIcon} aria-hidden="true" />
              <input
                id={searchInputId}
                type="search"
                className={`${styles.input} ${styles.searchInput}`}
                value={search}
                placeholder="Filter by product, category or shop…"
                onChange={(event) => setSearch(event.target.value)}
                disabled={busy}
              />
            </div>

            <ul className={styles.pickerList} aria-label="Tracked items">
              {pickerProducts.length === 0 ? (
                <li className={styles.pickerLabel}>
                  <span className={styles.pickerMeta}>No matching items on your list.</span>
                </li>
              ) : (
                pickerProducts.map((product) => {
                  const checked = editor.productIds.includes(product.id);
                  const offer = resolveProductOfferForComparison(product, editor.compareBy);
                  return (
                    <li
                      key={product.id}
                      className={`${styles.pickerRow}${checked ? ` ${styles.pickerRowSelected}` : ''}`}
                    >
                      <label className={styles.pickerLabel}>
                        <input
                          type="checkbox"
                          className={styles.pickerCheck}
                          checked={checked}
                          onChange={() => togglePickerProduct(product.id)}
                          disabled={busy}
                        />
                        <span className={styles.pickerText}>
                          <span className={styles.pickerName}>{product.name}</span>
                          <span className={styles.pickerMeta}>
                            {product.categoryName ? `${product.categoryName} · ` : ''}
                            {offer.price !== null ? (
                              <>
                                <DisplayMoney value={offer.price} />
                                {offer.shop ? ` at ${offer.shop}` : ''}
                                {offer.isPaused ? ' (paused)' : offer.state === 'stale' ? ' (stale)' : ''}
                              </>
                            ) : (
                              'No price yet'
                            )}
                            {offer.unitPrice ? (
                              <>
                                {' · '}
                                <DisplayUnitPrice unit={offer.unitPrice} />
                              </>
                            ) : null}
                          </span>
                        </span>
                      </label>
                    </li>
                  );
                })
              )}
            </ul>
          </div>

          <div className={styles.editorFoot}>
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={() => {
                setError(null);
                setEditor(null);
              }}
              disabled={busy}
            >
              Cancel
            </button>
            <button
              type="submit"
              className={styles.primaryBtn}
              disabled={busy || editor.productIds.length < MIN_COMPARISON_ITEMS}
            >
              {busy ? 'Saving…' : 'Save comparison'}
            </button>
          </div>
        </form>
      ) : null}

      {comparisons.length > 0 && !editor ? (
        <nav className={styles.tabs} aria-label="Saved comparison sets">
          {comparisons.map((item) => {
            const active = item.id === activeComparison?.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`${styles.tabBtn}${active ? ` ${styles.tabBtnActive}` : ''}`}
                aria-current={active ? 'true' : undefined}
                onClick={() => {
                  setSelectedId(item.id);
                  setConfirmDeleteId(null);
                  setStatus(null);
                }}
              >
                <span>{item.name}</span>
                <span className={styles.tabCount}>{item.productIds.length}</span>
              </button>
            );
          })}
        </nav>
      ) : null}

      {evaluation && activeComparison && !editor ? (
        <section className={styles.panel} aria-labelledby="saved-comparison-title">
          <div className={styles.panelHead}>
            <div className={styles.panelHeading}>
              <h2 id="saved-comparison-title" className={styles.panelTitle}>
                {activeComparison.name}
              </h2>
              <span className={styles.subValue}>
                {evaluation.rows.length} {evaluation.rows.length === 1 ? 'item' : 'items'}
                {' · '}
                {evaluation.comparedCount} with fresh active prices
              </span>
            </div>

            <div className={styles.panelControls}>
              <div className={styles.segmented} role="group" aria-label="Compare mode">
                <button
                  type="button"
                  className={`${styles.segBtn}${activeComparison.compareBy === 'price' ? ` ${styles.segBtnActive}` : ''}`}
                  aria-pressed={activeComparison.compareBy === 'price'}
                  onClick={() => void switchActiveMode('price')}
                  disabled={busy}
                >
                  Price
                </button>
                <button
                  type="button"
                  className={`${styles.segBtn}${activeComparison.compareBy === 'unit' ? ` ${styles.segBtnActive}` : ''}`}
                  aria-pressed={activeComparison.compareBy === 'unit'}
                  onClick={() => void switchActiveMode('unit')}
                  disabled={busy}
                >
                  Per unit
                </button>
              </div>

              {!readOnly ? (
                <>
                  <button
                    type="button"
                    className={styles.secondaryBtn}
                    onClick={() => openEdit(activeComparison)}
                    disabled={busy}
                  >
                    <Pencil size={14} aria-hidden="true" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    className={styles.secondaryBtn}
                    onClick={() =>
                      setConfirmDeleteId((current) =>
                        current === activeComparison.id ? null : activeComparison.id
                      )
                    }
                    disabled={busy}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    <span>Delete</span>
                  </button>
                </>
              ) : null}
            </div>
          </div>

          {confirmDeleteId === activeComparison.id ? (
            <div className={styles.confirmBox} role="alertdialog" aria-label="Delete comparison">
              <span>
                Delete saved comparison &ldquo;{activeComparison.name}&rdquo;? Your tracked products and price history
                stay untouched.
              </span>
              <div className={styles.confirmActions}>
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  onClick={() => setConfirmDeleteId(null)}
                  disabled={busy}
                >
                  Keep it
                </button>
                <button
                  type="button"
                  className={styles.dangerBtn}
                  onClick={() => void confirmDelete(activeComparison)}
                  disabled={busy}
                >
                  {busy ? 'Deleting…' : 'Delete'}
                </button>
              </div>
            </div>
          ) : null}

          <div
            className={`${styles.verdictBox}${evaluation.winner ? ` ${styles.verdictWin}` : ''}`}
          >
            <div className={styles.verdictMain}>
              {evaluation.winner ? (
                <>
                  <p className={styles.verdictHeadline}>
                    {evaluation.effectiveBy === 'unit' && evaluation.unitPer
                      ? evaluation.unitPer === 'each'
                        ? 'Cheapest each: '
                        : `Cheapest per ${evaluation.unitPer}: `
                      : 'Cheapest now: '}
                    {evaluation.winner.product.name}
                  </p>
                  <p className={styles.verdictSub}>
                    {evaluation.winner.price !== null ? (
                      <DisplayMoney value={evaluation.winner.price} />
                    ) : null}
                    {evaluation.winner.unitPrice ? (
                      <>
                        {' ('}
                        <DisplayUnitPrice unit={evaluation.winner.unitPrice} />
                        {')'}
                      </>
                    ) : null}
                    {evaluation.winner.shop ? ` at ${evaluation.winner.shop}` : ''}
                  </p>
                </>
              ) : evaluation.isTie ? (
                <p className={styles.verdictHeadline}>
                  No clear winner right now — top options are tied on price.
                </p>
              ) : (
                <p className={styles.verdictHeadline}>
                  Need fresh active prices on at least two items to rank this comparison.
                </p>
              )}
            </div>

            {evaluation.maxSpreadPct !== null && evaluation.maxSpreadPct > 0 ? (
              <span className={styles.verdictSpread}>
                {evaluation.effectiveBy === 'price' && evaluation.maxSpreadAmount !== null ? (
                  <>
                    Up to <DisplayMoney value={evaluation.maxSpreadAmount} /> gap ({evaluation.maxSpreadPct}%)
                  </>
                ) : (
                  <>Up to {evaluation.maxSpreadPct}% gap across options</>
                )}
              </span>
            ) : null}
          </div>

          {evaluation.unitFallbackReason ? (
            <p className={styles.fallbackNote}>
              {evaluation.unitFallbackReason === 'mixed_units'
                ? 'Showing sticker price ranking because these items use different unit types (for example weight and count).'
                : 'Showing sticker price ranking because not every priced item has a pack size yet.'}
            </p>
          ) : null}

          {evaluation.rows.length === 0 ? (
            <p className={styles.missingNote}>
              None of the items saved in this comparison are on your active list anymore. Edit this comparison to pick
              current items.
            </p>
          ) : (
            <>
              <div className={styles.tableWrap}>
                <table className={styles.table} aria-label={`${activeComparison.name} comparison`}>
                  <thead>
                    <tr>
                      <th scope="col">Item</th>
                      <th scope="col" className={styles.numCol}>
                        Now
                      </th>
                      <th scope="col" className={styles.numCol}>
                        Per unit
                      </th>
                      <th scope="col" className={styles.numCol}>
                        Usual &amp; low
                      </th>
                      <th scope="col" className={styles.numCol}>
                        Goal
                      </th>
                      <th scope="col" className={styles.numCol}>
                        Difference
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {evaluation.rows.map((row) => (
                      <tr
                        key={row.product.id}
                        className={
                          row.isWinner
                            ? styles.rowWinner
                            : row.state !== 'fresh'
                              ? styles.rowMuted
                              : undefined
                        }
                      >
                        <th scope="row">
                          <div className={styles.itemCell}>
                            <span className={styles.thumbBox} aria-hidden="true">
                              <ProductVisual
                                source={row.thumb}
                                name={row.product.name}
                                category={row.product.categoryName}
                              />
                            </span>
                            <div className={styles.itemInfo}>
                              <Link href={`/#p-${row.product.id}`} className={styles.itemLink}>
                                {row.product.name}
                              </Link>
                              {row.belowGoal || row.realSale ? (
                                <div className={styles.tagRow}>
                                  {row.belowGoal ? (
                                    <span className={`${styles.tag} ${styles.tagSuccess}`}>
                                      Below goal
                                    </span>
                                  ) : null}
                                  {row.realSale ? (
                                    <span className={`${styles.tag} ${styles.tagBrand}`}>
                                      Real sale
                                    </span>
                                  ) : null}
                                </div>
                              ) : null}
                            </div>
                          </div>
                        </th>

                        <td className={styles.numCol}>
                          <PriceStatusBlock row={row} />
                        </td>

                        <td className={styles.numCol}>
                          {row.unitPrice ? (
                            <>
                              <span className={styles.statVal}>
                                <DisplayUnitPrice unit={row.unitPrice} />
                              </span>
                              {row.packSize ? (
                                <span className={styles.subValue}>{row.packSize}</span>
                              ) : null}
                            </>
                          ) : (
                            <span className={styles.subValue}>—</span>
                          )}
                        </td>

                        <td className={styles.numCol}>
                          {row.usual !== null || row.allTimeLow ? (
                            <>
                              {row.usual !== null ? (
                                <span className={styles.subValue}>
                                  Usual <DisplayMoney value={row.usual} />
                                </span>
                              ) : null}
                              {row.allTimeLow ? (
                                <span className={styles.subValue}>
                                  Low <DisplayMoney value={row.allTimeLow.price} />
                                </span>
                              ) : null}
                            </>
                          ) : (
                            <span className={styles.subValue}>—</span>
                          )}
                        </td>

                        <td className={styles.numCol}>
                          {row.product.targetPrice !== null ? (
                            <span className={styles.statVal}>
                              <DisplayMoney value={row.product.targetPrice} />
                            </span>
                          ) : (
                            <span className={styles.subValue}>—</span>
                          )}
                        </td>

                        <td className={styles.numCol}>
                          <DifferenceBadge
                            row={row}
                            effectiveBy={evaluation.effectiveBy}
                            unitPer={evaluation.unitPer}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <ul className={styles.mobileList} aria-label={`${activeComparison.name} items`}>
                {evaluation.rows.map((row) => (
                  <li
                    key={row.product.id}
                    className={`${styles.mobileCard}${row.isWinner ? ` ${styles.mobileCardWinner}` : ''}`}
                  >
                    <div className={styles.mobileTop}>
                      <span className={styles.thumbBox} aria-hidden="true">
                        <ProductVisual
                          source={row.thumb}
                          name={row.product.name}
                          category={row.product.categoryName}
                        />
                      </span>
                      <div className={styles.itemInfo}>
                        <Link href={`/#p-${row.product.id}`} className={styles.itemLink}>
                          {row.product.name}
                        </Link>
                        <div className={styles.tagRow}>
                          <DifferenceBadge
                            row={row}
                            effectiveBy={evaluation.effectiveBy}
                            unitPer={evaluation.unitPer}
                          />
                          {row.belowGoal ? (
                            <span className={`${styles.tag} ${styles.tagSuccess}`}>
                              Below goal
                            </span>
                          ) : null}
                          {row.realSale ? (
                            <span className={`${styles.tag} ${styles.tagBrand}`}>
                              Real sale
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    <div className={styles.mobileStats}>
                      <div className={styles.statItem}>
                        <span className={styles.statLabel}>Now</span>
                        <PriceStatusBlock row={row} />
                      </div>

                      <div className={styles.statItem}>
                        <span className={styles.statLabel}>Per unit</span>
                        <span className={styles.statVal}>
                          {row.unitPrice ? <DisplayUnitPrice unit={row.unitPrice} /> : '—'}
                        </span>
                        {row.packSize ? (
                          <span className={styles.subValue}>{row.packSize}</span>
                        ) : null}
                      </div>

                      {row.usual !== null || row.allTimeLow ? (
                        <div className={styles.statItem}>
                          <span className={styles.statLabel}>Usual &amp; low</span>
                          <span className={styles.subValue}>
                            {row.usual !== null ? (
                              <>
                                Usual <DisplayMoney value={row.usual} />
                              </>
                            ) : null}
                            {row.usual !== null && row.allTimeLow ? ' · ' : null}
                            {row.allTimeLow ? (
                              <>
                                Low <DisplayMoney value={row.allTimeLow.price} />
                              </>
                            ) : null}
                          </span>
                        </div>
                      ) : null}

                      {row.product.targetPrice !== null ? (
                        <div className={styles.statItem}>
                          <span className={styles.statLabel}>Goal</span>
                          <span className={styles.statVal}>
                            <DisplayMoney value={row.product.targetPrice} />
                          </span>
                        </div>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}

          {evaluation.missingProductCount > 0 ? (
            <p className={styles.missingNote}>
              {evaluation.missingProductCount === 1
                ? '1 saved item is no longer on your active list.'
                : `${evaluation.missingProductCount} saved items are no longer on your active list.`}
            </p>
          ) : null}
        </section>
      ) : !editor ? (
        <section className={styles.empty}>
          <PipArt scene="empty-compare" height={116} eager />
          {products.length < MIN_COMPARISON_ITEMS ? (
            <>
              <p className={styles.emptyText}>
                Track at least two items on your list to save a side-by-side comparison.
              </p>
              <Link href="/add" className={styles.primaryBtn}>
                Add a product
              </Link>
            </>
          ) : (
            <>
              <p className={styles.emptyText}>
                Save a group of brands, pack sizes, or shops you compare often — like coffee per 100g or weekly drinks
                — and see which one is cheapest each week.
              </p>
              {!readOnly ? (
                <button
                  type="button"
                  className={styles.primaryBtn}
                  onClick={() => openCreate()}
                >
                  <Plus size={16} aria-hidden="true" />
                  <span>New comparison</span>
                </button>
              ) : null}
              {!readOnly && quickDrafts.length > 0 ? (
                <div className={styles.draftsWrap}>
                  <p className={styles.draftsLabel}>Or start from a category</p>
                  <div className={styles.draftsList}>
                    {quickDrafts.map((draft) => (
                      <button
                        key={draft.key}
                        type="button"
                        className={styles.draftBtn}
                        onClick={() => openCreate(draft)}
                      >
                        <Plus size={14} aria-hidden="true" />
                        <span>
                          {draft.name} ({draft.productIds.length})
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </>
          )}
        </section>
      ) : null}
    </div>
  );
}
