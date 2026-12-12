'use client';

import {
  AlertTriangle,
  Check,
  LoaderCircle,
  Plus,
  Search,
  X
} from 'lucide-react';
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent
} from 'react';

import RetailerLogo from '@/components/RetailerLogo';
import { CATEGORY_NAME_MAX_LENGTH, UNCATEGORISED_LABEL } from '@/lib/categoryName';
import {
  analysePickAttach,
  findTrackedLinksForPick,
  planAttachOperations,
  type ExistingProductInput,
  type PickLinkInput,
  type ShopConflictAction
} from '@/lib/pickAttach';
import { rankProductsForLink, type TrackCandidate } from '@/lib/trackLink';
import type { CategoryView, ProductView } from '@/lib/types';

import styles from './PickTrackDialog.module.css';

export type CataloguePickView = {
  itemId: string;
  name: string;
  image: string | null;
  shops: string[];
  links?: PickLinkInput[];
  reason: string;
  relatedProductId?: string | null;
  relatedProductName?: string | null;
};

const NEW_CATEGORY_VALUE = '__new__';

type Mode = 'new' | 'existing';

export default function PickTrackDialog({
  pick,
  categories,
  products,
  readOnly = false,
  onClose,
  onSaved
}: {
  pick: CataloguePickView;
  categories: CategoryView[];
  products: ProductView[];
  readOnly?: boolean;
  onClose: () => void;
  onSaved: (itemId: string) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const categorySelectId = useId();
  const newCategoryId = useId();
  const searchId = useId();
  const newTabId = useId();
  const existingTabId = useId();
  const newPanelId = useId();
  const existingPanelId = useId();

  const pickLinks = useMemo<PickLinkInput[]>(() => pick.links ?? [], [pick.links]);

  const existingProducts = useMemo<ExistingProductInput[]>(
    () =>
      products.map((product) => ({
        id: product.id,
        name: product.name,
        links: product.links.map((link) => ({
          id: link.id,
          retailer: link.retailer,
          url: link.url,
          isActive: link.isActive
        }))
      })),
    [products]
  );

  const trackCandidates = useMemo<TrackCandidate[]>(
    () =>
      products.map((product) => ({
        id: product.id,
        name: product.name,
        imageUrl: product.imageUrl,
        links: product.links.map((link) => ({
          id: link.id,
          url: link.url,
          retailer: link.retailer,
          imageUrl: link.imageUrl
        }))
      })),
    [products]
  );

  const initialRelatedId = useMemo(() => {
    if (pick.relatedProductId && products.some((p) => p.id === pick.relatedProductId)) {
      return pick.relatedProductId;
    }
    return null;
  }, [pick.relatedProductId, products]);

  const [mode, setMode] = useState<Mode>('new');
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [newCategoryName, setNewCategoryName] = useState('');
  const [query, setQuery] = useState('');
  const [selectedProductId, setSelectedProductId] = useState<string | null>(initialRelatedId);
  const [shopActions, setShopActions] = useState<Record<string, ShopConflictAction>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) {
      dialog.showModal();
    }
    const handleCancel = (event: Event) => {
      event.preventDefault();
      onClose();
    };
    dialog.addEventListener('cancel', handleCancel);
    return () => {
      dialog.removeEventListener('cancel', handleCancel);
      if (dialog.open) {
        dialog.close();
      }
    };
  }, [onClose]);

  const alreadyTrackedSomewhere = useMemo(
    () => findTrackedLinksForPick(pickLinks, existingProducts),
    [pickLinks, existingProducts]
  );

  const rankedProducts = useMemo(() => {
    const base = rankProductsForLink(trackCandidates, {
      query,
      url: pickLinks[0]?.url ?? null,
      name: pick.name
    });
    if (!initialRelatedId || query.trim()) return base;
    // Bubble the matched related product to the top when no search query is typed.
    const idx = base.findIndex((entry) => entry.product.id === initialRelatedId);
    if (idx <= 0) {
      return base.map((entry) =>
        entry.product.id === initialRelatedId ? { ...entry, suggested: true } : entry
      );
    }
    const [related] = base.splice(idx, 1);
    return [{ ...related, suggested: true }, ...base];
  }, [trackCandidates, query, pickLinks, pick.name, initialRelatedId]);

  const selectedProduct = useMemo(
    () => existingProducts.find((p) => p.id === selectedProductId) ?? null,
    [existingProducts, selectedProductId]
  );

  const attachAnalysis = useMemo(() => {
    if (!selectedProduct) return null;
    return analysePickAttach({
      pickLinks,
      targetProduct: selectedProduct,
      allProducts: existingProducts
    });
  }, [selectedProduct, pickLinks, existingProducts]);

  const plannedAttach = useMemo(
    () => (attachAnalysis ? planAttachOperations(attachAnalysis, shopActions) : null),
    [attachAnalysis, shopActions]
  );

  const attachHasChanges = Boolean(
    plannedAttach && (plannedAttach.toAdd.length > 0 || plannedAttach.toReplace.length > 0)
  );

  function handleTabKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      setError(null);
      setMode((current) => (current === 'new' ? 'existing' : 'new'));
    }
  }

  async function handleSaveNew(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (readOnly || saving) return;

    const payload: Record<string, unknown> = {
      itemIds: [pick.itemId],
      skipPaused: true
    };

    if (selectedCategory === NEW_CATEGORY_VALUE) {
      const trimmed = newCategoryName.trim();
      if (!trimmed) {
        setError('Enter a category name.');
        return;
      }
      payload.categoryName = trimmed;
    } else if (selectedCategory) {
      payload.categoryId = selectedCategory;
    } else {
      payload.categoryId = null;
    }

    setSaving(true);
    setError(null);
    try {
      const response = await fetch('/api/catalogue/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = (await response.json().catch(() => ({}))) as {
        added?: Array<{ itemId: string; productId: string }>;
        skipped?: Array<{ itemId: string; reason: string }>;
        error?: string;
      };
      if (!response.ok) {
        setError(data.error || 'Could not add product.');
        return;
      }
      if ((data.added?.length ?? 0) === 0 && data.skipped?.[0]?.reason === 'tracked') {
        setError('Already on your list.');
        return;
      }
      onSaved(pick.itemId);
    } catch {
      setError('Could not add product.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveExisting() {
    if (readOnly || saving || !selectedProduct || !attachAnalysis) return;
    if (!attachHasChanges) {
      onClose();
      return;
    }

    const effectiveActions: Record<string, ShopConflictAction> = {};
    for (const conflict of attachAnalysis.conflicts) {
      effectiveActions[conflict.shopKey] = shopActions[conflict.shopKey] ?? 'keep';
    }

    setSaving(true);
    setError(null);
    try {
      const response = await fetch('/api/catalogue/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          itemIds: [pick.itemId],
          targetProductId: selectedProduct.id,
          shopActions: effectiveActions
        })
      });
      const data = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!response.ok || !data.ok) {
        setError(data.error || 'Could not attach shop links.');
        return;
      }
      onSaved(pick.itemId);
    } catch {
      setError('Could not attach shop links.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className={styles.dialog}
      onClick={(event) => {
        if (event.target === dialogRef.current) {
          onClose();
        }
      }}
    >
      <header className={styles.head}>
        <div className={styles.headMain}>
          <div className={styles.titleWrap}>
            <h2 id={titleId} className={styles.title}>
              {pick.name}
            </h2>
            {pick.shops.length > 0 ? (
              <div className={styles.shopsRow}>
                {pick.shops.map((shop) => (
                  <span key={shop} className={styles.shopChip}>
                    <RetailerLogo retailer={shop} />
                    <span>{shop}</span>
                  </span>
                ))}
              </div>
            ) : null}
          </div>
        </div>
        <button
          type="button"
          className={styles.closeBtn}
          aria-label="Close"
          onClick={onClose}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </header>

      <div className={styles.body}>
        {alreadyTrackedSomewhere.length > 0 ? (
          <div className={`${styles.notice} ${styles.noticeInfo}`} role="status">
            <span>
              {alreadyTrackedSomewhere.length === pickLinks.length
                ? `Already tracked on ${alreadyTrackedSomewhere[0].productName}.`
                : `${alreadyTrackedSomewhere
                    .map((entry) => `${entry.link.retailer} (${entry.productName})`)
                    .join(', ')} already tracked.`}
            </span>
          </div>
        ) : null}

        <div
          className={styles.tabs}
          role="tablist"
          aria-label="How to track this item"
          onKeyDown={handleTabKeyDown}
        >
          <button
            id={newTabId}
            type="button"
            role="tab"
            aria-selected={mode === 'new'}
            aria-controls={newPanelId}
            className={`${styles.tabBtn}${mode === 'new' ? ` ${styles.tabBtnActive}` : ''}`}
            onClick={() => {
              setError(null);
              setMode('new');
            }}
          >
            <Plus size={15} aria-hidden="true" />
            <span>New product</span>
          </button>
          <button
            id={existingTabId}
            type="button"
            role="tab"
            aria-selected={mode === 'existing'}
            aria-controls={existingPanelId}
            className={`${styles.tabBtn}${mode === 'existing' ? ` ${styles.tabBtnActive}` : ''}`}
            onClick={() => {
              setError(null);
              setMode('existing');
            }}
          >
            <span>Add to existing</span>
            {initialRelatedId ? <span className={styles.tabBadge}>1</span> : null}
          </button>
        </div>

        {error ? (
          <div className={`${styles.notice} ${styles.noticeError}`} role="alert">
            <span>{error}</span>
          </div>
        ) : null}

        {mode === 'new' ? (
          <form
            id={newPanelId}
            role="tabpanel"
            aria-labelledby={newTabId}
            className={styles.panel}
            onSubmit={handleSaveNew}
          >
            <div className={styles.field}>
              <label htmlFor={categorySelectId} className={styles.label}>
                Category
              </label>
              <select
                id={categorySelectId}
                className={styles.select}
                value={selectedCategory}
                disabled={readOnly || saving}
                onChange={(event) => {
                  setSelectedCategory(event.target.value);
                  if (event.target.value !== NEW_CATEGORY_VALUE) {
                    setNewCategoryName('');
                  }
                }}
              >
                <option value="">{UNCATEGORISED_LABEL}</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
                <option value={NEW_CATEGORY_VALUE}>New category...</option>
              </select>
            </div>

            {selectedCategory === NEW_CATEGORY_VALUE ? (
              <div className={styles.field}>
                <label htmlFor={newCategoryId} className={styles.label}>
                  New category name
                </label>
                <input
                  id={newCategoryId}
                  type="text"
                  required
                  maxLength={CATEGORY_NAME_MAX_LENGTH}
                  placeholder="Toys"
                  className={styles.input}
                  value={newCategoryName}
                  disabled={readOnly || saving}
                  onChange={(event) => setNewCategoryName(event.target.value)}
                />
              </div>
            ) : null}

            <div className={styles.actions}>
              <button
                type="button"
                className={styles.secondaryBtn}
                disabled={saving}
                onClick={onClose}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={styles.primaryBtn}
                disabled={
                  readOnly ||
                  saving ||
                  (selectedCategory === NEW_CATEGORY_VALUE && !newCategoryName.trim())
                }
              >
                {saving ? (
                  <>
                    <LoaderCircle className="spin" size={15} aria-hidden="true" />
                    <span>Saving…</span>
                  </>
                ) : (
                  <span>Save</span>
                )}
              </button>
            </div>
          </form>
        ) : (
          <div
            id={existingPanelId}
            role="tabpanel"
            aria-labelledby={existingTabId}
            className={styles.panel}
          >
            {products.length === 0 ? (
              <p className={styles.emptyText}>No tracked products yet.</p>
            ) : (
              <>
                <div className={styles.field}>
                  <label htmlFor={searchId} className={styles.label}>
                    Search your list
                  </label>
                  <div className={styles.searchWrap}>
                    <Search size={15} className={styles.searchIcon} aria-hidden="true" />
                    <input
                      id={searchId}
                      type="search"
                      className={styles.searchInput}
                      placeholder="Product name or shop"
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                    />
                  </div>
                </div>

                {rankedProducts.length === 0 ? (
                  <p className={styles.emptyText}>No matching products.</p>
                ) : (
                  <ul className={styles.productList} aria-label="Your products">
                    {rankedProducts.map(({ product, suggested }) => {
                      const isSelected = selectedProductId === product.id;
                      const isRelated = product.id === initialRelatedId;
                      return (
                        <li key={product.id}>
                          <button
                            type="button"
                            className={`${styles.productBtn}${
                              isSelected ? ` ${styles.productBtnSelected}` : ''
                            }`}
                            aria-pressed={isSelected}
                            onClick={() => {
                              setError(null);
                              setSelectedProductId(product.id);
                              setShopActions({});
                            }}
                          >
                            <span className={styles.productInfo}>
                              <span className={styles.productTop}>
                                <span className={styles.productName}>{product.name}</span>
                                {isRelated ? (
                                  <span className={styles.tagSuggested}>Similar</span>
                                ) : suggested ? (
                                  <span className={styles.tagSuggested}>Suggested</span>
                                ) : null}
                              </span>
                              {product.links.length > 0 ? (
                                <span className={styles.productShops}>
                                  {product.links.slice(0, 5).map((link, idx) => (
                                    <RetailerLogo
                                      key={`${link.url}-${idx}`}
                                      retailer={link.retailer}
                                      url={link.url}
                                    />
                                  ))}
                                </span>
                              ) : null}
                            </span>
                            {isSelected ? (
                              <span className={styles.checkMark} aria-hidden="true">
                                <Check size={14} strokeWidth={2.5} />
                              </span>
                            ) : null}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}

                {attachAnalysis && attachAnalysis.conflicts.length > 0 ? (
                  <>
                    {attachAnalysis.conflicts.map((conflict) => {
                      const choice = shopActions[conflict.shopKey] ?? 'keep';
                      return (
                        <div key={conflict.shopKey} className={styles.conflictBox}>
                          <p className={styles.conflictTitle}>
                            <AlertTriangle size={15} aria-hidden="true" />
                            <span>{conflict.shop} link already exists</span>
                          </p>
                          <div
                            className={styles.conflictChoices}
                            role="radiogroup"
                            aria-label={`${conflict.shop} link choice`}
                          >
                            <button
                              type="button"
                              role="radio"
                              aria-checked={choice === 'keep'}
                              className={`${styles.choiceBtn}${
                                choice === 'keep' ? ` ${styles.choiceBtnActive}` : ''
                              }`}
                              onClick={() =>
                                setShopActions((prev) => ({
                                  ...prev,
                                  [conflict.shopKey]: 'keep'
                                }))
                              }
                            >
                              Keep existing
                            </button>
                            <button
                              type="button"
                              role="radio"
                              aria-checked={choice === 'replace'}
                              className={`${styles.choiceBtn}${
                                choice === 'replace' ? ` ${styles.choiceBtnActive}` : ''
                              }`}
                              onClick={() =>
                                setShopActions((prev) => ({
                                  ...prev,
                                  [conflict.shopKey]: 'replace'
                                }))
                              }
                            >
                              Replace with new link
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </>
                ) : null}

                {attachAnalysis && attachAnalysis.alreadyOnTarget.length > 0 ? (
                  <div className={`${styles.notice} ${styles.noticeInfo}`} role="status">
                    <span>
                      {attachAnalysis.alreadyOnTarget.map((l) => l.retailer).join(', ')} already on{' '}
                      {selectedProduct?.name}.
                    </span>
                  </div>
                ) : null}

                <div className={styles.actions}>
                  <button
                    type="button"
                    className={styles.secondaryBtn}
                    disabled={saving}
                    onClick={onClose}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className={styles.primaryBtn}
                    disabled={readOnly || saving || !selectedProduct || !attachHasChanges}
                    onClick={handleSaveExisting}
                  >
                    {saving ? (
                      <>
                        <LoaderCircle className="spin" size={15} aria-hidden="true" />
                        <span>Saving…</span>
                      </>
                    ) : !selectedProduct ? (
                      <span>Select a product</span>
                    ) : !attachHasChanges ? (
                      <span>No changes</span>
                    ) : (
                      <span>Save</span>
                    )}
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </dialog>
  );
}
