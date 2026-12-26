'use client';

import { Check, ChevronDown, Pencil, Plus, RotateCcw, TriangleAlert, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';

import DeleteProductButton from '@/components/DeleteProductButton';
import EditProductForm from '@/components/EditProductForm';
import InfoTip from '@/components/InfoTip';
import PausedPriceNote from '@/components/PausedPriceNote';
import RetailerLogo from '@/components/RetailerLogo';
import type { ArchivedProductView } from '@/lib/archivedProducts';
import {
  isRecentlyCreated,
  NEW_PRODUCT_PENDING_LABEL,
  NEW_PRODUCT_PENDING_TIP,
  productNeedsAttention
} from '@/lib/cardState';
import {
  CATEGORY_NAME_MAX_LENGTH,
  UNCATEGORISED_LABEL,
  validateCategoryName
} from '@/lib/categoryName';
import { formatLastSeen, formatMoney } from '@/lib/format';
import { isLinkPaused } from '@/lib/pausedShops';
import { hasCrawlerSupport, shopDisplayName } from '@/lib/retailerMeta';
import type { CategoryView, ProductView } from '@/lib/types';

function groupByCategory(products: ProductView[]) {
  const groups = new Map<string, { categoryId: string | null; items: ProductView[] }>();
  for (const product of products) {
    const key = product.categoryName || UNCATEGORISED_LABEL;
    const bucket = groups.get(key);
    if (bucket) {
      bucket.items.push(product);
    } else {
      groups.set(key, {
        categoryId: key === UNCATEGORISED_LABEL ? null : product.categoryId,
        items: [product]
      });
    }
  }
  return [...groups.entries()].sort(([a], [b]) => {
    if (a === UNCATEGORISED_LABEL) return 1;
    if (b === UNCATEGORISED_LABEL) return -1;
    return a.localeCompare(b);
  });
}

export default function ManageProducts({
  products,
  categories = [],
  archivedProducts = []
}: {
  products: ProductView[];
  categories?: CategoryView[];
  archivedProducts?: ArchivedProductView[];
}) {
  const router = useRouter();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [renamingCategoryId, setRenamingCategoryId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [renameBusy, setRenameBusy] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);
  const [filter, setFilter] = useState<'all' | 'issues'>('all');
  const issueCount = useMemo(
    () => products.filter((product) => productNeedsAttention(product)).length,
    [products]
  );

  const visible = useMemo(
    () => (filter === 'issues' ? products.filter((product) => productNeedsAttention(product)) : products),
    [filter, products]
  );
  const groups = useMemo(() => groupByCategory(visible), [visible]);

  useEffect(() => {
    if (!renamingCategoryId) return;
    renameInputRef.current?.focus();
    renameInputRef.current?.select();
  }, [renamingCategoryId]);

  function startCategoryRename(categoryId: string, currentName: string) {
    setRenamingCategoryId(categoryId);
    setRenameDraft(currentName);
    setRenameError(null);
  }

  function cancelCategoryRename() {
    setRenamingCategoryId(null);
    setRenameDraft('');
    setRenameError(null);
  }

  function handleRenameKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      cancelCategoryRename();
    }
  }

  async function submitCategoryRename(
    event: FormEvent<HTMLFormElement>,
    categoryId: string,
    currentName: string
  ) {
    event.preventDefault();
    if (renameBusy) return;
    const checked = validateCategoryName(renameDraft);
    if (!checked.ok) {
      setRenameError(checked.error);
      return;
    }
    if (checked.name === currentName) {
      cancelCategoryRename();
      return;
    }
    setRenameBusy(true);
    setRenameError(null);
    try {
      const response = await fetch(`/api/categories/${categoryId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: checked.name })
      });
      const result = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setRenameError(result?.error || 'Could not rename category.');
        return;
      }
      cancelCategoryRename();
      router.refresh();
    } catch {
      setRenameError('Could not rename category.');
    } finally {
      setRenameBusy(false);
    }
  }

  async function restoreProduct(productId: string) {
    if (restoringId) return;
    setRestoringId(productId);
    setRestoreError(null);
    try {
      const response = await fetch(`/api/products/${productId}/restore`, {
        method: 'POST'
      });
      const result = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setRestoreError(result?.error || 'Could not restore the product.');
        return;
      }
      router.refresh();
    } catch {
      setRestoreError('Could not restore the product.');
    } finally {
      setRestoringId(null);
    }
  }

  const deletedSection =
    archivedProducts.length > 0 ? (
      <details className="manage-category manage-archived">
        <summary>
          <ChevronDown size={16} aria-hidden="true" />
          <span>Deleted products ({archivedProducts.length})</span>
        </summary>
        <div className="manage-archived-list">
          {restoreError ? (
            <p className="hint error manage-archived-error" role="alert">
              {restoreError}
            </p>
          ) : null}
          {archivedProducts.map((product) => {
            const isRestoring = restoringId === product.id;
            return (
              <div className="manage-archived-row" key={product.id}>
                <div className="manage-archived-meta">
                  <span className="manage-archived-name">{product.name}</span>
                  <span className="manage-archived-category">
                    {product.categoryName || UNCATEGORISED_LABEL}
                  </span>
                </div>
                <button
                  type="button"
                  className="card-edit-btn manage-archived-restore"
                  disabled={Boolean(restoringId)}
                  aria-label={`Restore ${product.name}`}
                  onClick={() => restoreProduct(product.id)}
                >
                  <RotateCcw size={13} aria-hidden="true" />
                  <span>{isRestoring ? 'Restoring…' : 'Restore'}</span>
                </button>
              </div>
            );
          })}
        </div>
      </details>
    ) : null;

  if (products.length === 0) {
    return (
      <div className="manage-products">
        <div className="card empty">
          <p className="hint">No products yet.</p>
        </div>
        {deletedSection}
      </div>
    );
  }

  return (
    <div className="manage-products">
      <div className="manage-filter-row">
        <button
          type="button"
          className={`chip-button${filter === 'all' ? ' is-active' : ''}`}
          aria-pressed={filter === 'all'}
          onClick={() => setFilter('all')}
        >
          All ({products.length})
        </button>
        <button
          type="button"
          className={`chip-button${filter === 'issues' ? ' is-active' : ''}`}
          aria-pressed={filter === 'issues'}
          onClick={() => setFilter('issues')}
        >
          <TriangleAlert size={14} aria-hidden="true" />
          Needs attention ({issueCount})
        </button>
      </div>

      {visible.length === 0 ? (
        <div className="card empty">
          <p className="hint">No products need attention right now.</p>
        </div>
      ) : (
        <div className="manage-category-stack">
          {groups.map(([category, group]) => {
            const { categoryId, items } = group;
            const isRenamingThis = Boolean(categoryId && renamingCategoryId === categoryId);
            const canRename = Boolean(categoryId && category !== UNCATEGORISED_LABEL);

            return (
              <details
                key={categoryId || category}
                className="manage-category"
                open={filter === 'issues' || groups.length === 1 || isRenamingThis}
              >
                <summary>
                  <ChevronDown size={16} aria-hidden="true" />
                  <span>{category}</span>
                  {canRename && !isRenamingThis ? (
                    <button
                      type="button"
                      className="category-rename-btn manage-category-rename"
                      aria-label={`Rename ${category}`}
                      title="Rename category"
                      onClick={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        if (categoryId) startCategoryRename(categoryId, category);
                      }}
                    >
                      <Pencil className="rename-icon" size={13} aria-hidden="true" />
                    </button>
                  ) : null}
                  <span className="manage-category-count">
                    {items.length} product{items.length === 1 ? '' : 's'}
                  </span>
                </summary>
                {isRenamingThis && categoryId ? (
                  <form
                    className="category-rename-form manage-category-rename-form"
                    onSubmit={(event) => submitCategoryRename(event, categoryId, category)}
                  >
                    <input
                      ref={renameInputRef}
                      type="text"
                      className="category-rename-input"
                      aria-label="Category name"
                      maxLength={CATEGORY_NAME_MAX_LENGTH}
                      value={renameDraft}
                      disabled={renameBusy}
                      onChange={(event) => setRenameDraft(event.target.value)}
                      onKeyDown={handleRenameKeyDown}
                    />
                    <div className="category-rename-actions">
                      <button
                        type="submit"
                        className="button primary category-rename-save"
                        disabled={renameBusy || !renameDraft.trim()}
                      >
                        <Check size={14} aria-hidden="true" />
                        {renameBusy ? 'Saving...' : 'Save'}
                      </button>
                      <button
                        type="button"
                        className="button category-rename-cancel"
                        disabled={renameBusy}
                        onClick={cancelCategoryRename}
                      >
                        <X size={14} aria-hidden="true" />
                        Cancel
                      </button>
                    </div>
                    {renameError ? (
                      <p className="category-rename-error" role="alert">
                        {renameError}
                      </p>
                    ) : null}
                  </form>
                ) : null}
                <div className="stack">
                  {items.map((product) => (
                    <article className="card tight" key={product.id}>
                      <div className="card-head-row">
                        <div className="row" style={{ flex: 1, minWidth: 0 }}>
                          <div className="row-main">
                            <h2 className="product-name">{product.name}</h2>
                            {productNeedsAttention(product) ? (
                              <span className="chip warn">Needs attention</span>
                            ) : null}
                          </div>
                          <div className="price-block">
                            <span className="price-note">
                              {product.targetPrice === null
                                ? 'No goal'
                                : `Goal ${formatMoney(product.targetPrice)}`}
                            </span>
                          </div>
                        </div>
                        <div className="manage-row-actions">
                          <button
                            type="button"
                            className="card-edit-btn"
                            onClick={() =>
                              setEditingId((current) =>
                                current === product.id ? null : product.id
                              )
                            }
                          >
                            {editingId === product.id ? (
                              <X size={13} aria-hidden="true" />
                            ) : (
                              <Pencil size={13} aria-hidden="true" />
                            )}
                            {editingId === product.id ? 'Close' : 'Edit'}
                          </button>
                          <DeleteProductButton
                            productId={product.id}
                            productName={product.name}
                            compact
                            onDeleted={() =>
                              setEditingId((current) => (current === product.id ? null : current))
                            }
                          />
                        </div>
                      </div>

                      {editingId === product.id ? (
                        <EditProductForm
                          product={product}
                          categories={categories}
                          onClose={() => {
                            setEditingId(null);
                            router.refresh();
                          }}
                        />
                      ) : product.links.length === 0 ? (
                        <div className="rows manage-empty-links">
                          <span className="hint">No shop links yet.</span>
                          <button
                            type="button"
                            className="card-edit-btn"
                            onClick={() => setEditingId(product.id)}
                          >
                            <Plus size={13} aria-hidden="true" />
                            Add shop link
                          </button>
                        </div>
                      ) : (
                        <div className="rows">
                          {product.links.map((link) => {
                            const pausedShop = isLinkPaused(link);
                            const isPendingNew =
                              link.latestPrice === null &&
                              link.isActive &&
                              !pausedShop &&
                              link.stockStatus !== 'unavailable' &&
                              hasCrawlerSupport(link.url || link.retailer) &&
                              isRecentlyCreated(link.createdAt ?? product.createdAt);
                            return (
                              <div
                                className={`row ${link.isActive ? '' : 'inactive'}`}
                                key={link.id}
                              >
                                <div className="row-main">
                                  <div className="row-shop">
                                    <RetailerLogo retailer={link.retailer} url={link.url} />
                                    <span>{shopDisplayName(link.retailer, link.url)}</span>
                                  </div>
                                  <div className="row-meta">
                                    {!pausedShop && link.stockStatus === 'unavailable' ? (
                                      'Unavailable'
                                    ) : isPendingNew ? (
                                      <span className="price-pending-inline">
                                        <span>{NEW_PRODUCT_PENDING_LABEL}</span>
                                        <InfoTip label="About first price check">
                                          {NEW_PRODUCT_PENDING_TIP}
                                        </InfoTip>
                                      </span>
                                    ) : link.latestPrice === null ? (
                                      'No price yet'
                                    ) : pausedShop ? (
                                      <span className="price-stale-inline">
                                        {formatMoney(link.latestPrice)}
                                        {' · '}
                                        <PausedPriceNote retailerOrUrl={link.url} retailer={link.retailer} />
                                      </span>
                                    ) : link.priceStale ? (
                                      <span className="price-stale-inline">
                                        {formatMoney(link.latestPrice)}
                                        {link.latestAt && formatLastSeen(link.latestAt) ? (
                                          <>
                                            {' · Last seen '}
                                            <time dateTime={link.latestAt}>
                                              {formatLastSeen(link.latestAt)}
                                            </time>
                                          </>
                                        ) : null}
                                      </span>
                                    ) : (
                                      formatMoney(link.latestPrice)
                                    )}
                                    {link.isActive ? '' : ' - paused'}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              </details>
            );
          })}
        </div>
      )}
      {deletedSection}
    </div>
  );
}
