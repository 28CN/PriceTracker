'use client';

import {
  Baby,
  BookOpen,
  Car,
  Check,
  ChevronDown,
  HeartPulse,
  Home,
  Laptop,
  PawPrint,
  Pencil,
  Pin,
  Puzzle,
  Shirt,
  ShoppingBasket,
  Sparkles,
  Tag,
  Wrench,
  X,
  type LucideIcon
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type HTMLAttributes,
  type KeyboardEvent
} from 'react';

import ProductList from '@/components/ProductList';
import type { BentoCategoryLayout } from '@/lib/bentoCategoryGrid';
import { categoryIconKey, type CategoryIconKey } from '@/lib/categoryIcon';
import {
  CATEGORY_NAME_MAX_LENGTH,
  UNCATEGORISED_LABEL,
  validateCategoryName
} from '@/lib/categoryName';
import {
  categoryTone,
  hitsTarget,
  sortProducts,
  type ProductPriceMetricsMap,
  type ProductSortMode
} from '@/lib/productSort';
import type { CategoryView, ProductView } from '@/lib/types';

const CATEGORY_ICONS: Record<CategoryIconKey, LucideIcon> = {
  household: Home,
  pantry: ShoppingBasket,
  toys: Puzzle,
  cars: Car,
  baby: Baby,
  pets: PawPrint,
  health: HeartPulse,
  tech: Laptop,
  hardware: Wrench,
  clothing: Shirt,
  books: BookOpen,
  tag: Tag
};

export default function CategorySection({
  category,
  categoryId = null,
  categories,
  products,
  defaultOpen = false,
  isPinned = false,
  onTogglePin,
  onRenamed,
  isReordering = false,
  isDragging = false,
  readOnly = false,
  directImages = false,
  dragHandleProps,
  sidePanelActive = false,
  selectedProductId = null,
  onToggleSelect,
  sortMode = 'default',
  priceMetrics,
  bentoLayout
}: {
  category: string;
  categoryId?: string | null;
  categories?: CategoryView[];
  products: ProductView[];
  defaultOpen?: boolean;
  isPinned?: boolean;
  onTogglePin?: () => void;
  onRenamed?: (oldName: string, newName: string) => void;
  isReordering?: boolean;
  isDragging?: boolean;
  readOnly?: boolean;
  directImages?: boolean;
  dragHandleProps?: HTMLAttributes<HTMLElement>;
  sidePanelActive?: boolean;
  selectedProductId?: string | null;
  onToggleSelect?: (productId: string, triggerEl: HTMLElement | null) => void;
  sortMode?: ProductSortMode;
  priceMetrics?: ProductPriceMetricsMap;
  bentoLayout?: BentoCategoryLayout;
}) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState(category);
  const [renameBusy, setRenameBusy] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);
  const renameTriggerRef = useRef<HTMLButtonElement>(null);
  const wasPinned = useRef(isPinned);
  const canRename = Boolean(!readOnly && !isReordering && categoryId && category !== UNCATEGORISED_LABEL);
  const tone = categoryTone(category);
  const CategoryIcon = CATEGORY_ICONS[categoryIconKey(category)];
  const dealCount = useMemo(() => products.filter(hitsTarget).length, [products]);
  const sortedProducts = useMemo(
    () => sortProducts(products, sortMode, priceMetrics),
    [products, sortMode, priceMetrics]
  );
  const showBody = isOpen && !isReordering;
  // Mount the list on first open, then only hide it, so photos and card
  // state are not thrown away on every collapse.
  const [hasOpened, setHasOpened] = useState(defaultOpen);
  if (showBody && !hasOpened) {
    setHasOpened(true);
  }

  // "/#p-<id>" from search or "This week": open this group, then bring the card into view.
  useEffect(() => {
    const timers = new Set<number>();
    function schedule(fn: () => void, ms: number) {
      const id = window.setTimeout(() => {
        timers.delete(id);
        fn();
      }, ms);
      timers.add(id);
    }
    function revealById(id: string | undefined) {
      if (!id || !products.some((product) => product.id === id)) return;
      setIsOpen(true);
      schedule(() => {
        const card = document.getElementById(`p-${id}`);
        if (!card) return;
        const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        card.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'center' });
        card.classList.add('is-highlight');
        card.focus({ preventScroll: true });
        // Not tracked: the highlight must always clear, even after a re-render.
        window.setTimeout(() => card.classList.remove('is-highlight'), 1800);
      }, 350);
    }
    function revealFromHash() {
      const id = window.location.hash.match(/^#p-([\w-]+)$/)?.[1];
      revealById(id);
    }
    function revealFromEvent(event: Event) {
      const id = (event as CustomEvent<string>).detail;
      revealById(id);
    }
    revealFromHash();
    window.addEventListener('hashchange', revealFromHash);
    window.addEventListener('pt:reveal-product', revealFromEvent);
    return () => {
      window.removeEventListener('hashchange', revealFromHash);
      window.removeEventListener('pt:reveal-product', revealFromEvent);
      timers.forEach((timerId) => window.clearTimeout(timerId));
      timers.clear();
    };
  }, [products]);

  useEffect(() => {
    if (isPinned && !wasPinned.current) {
      setIsOpen(true);
    }
    wasPinned.current = isPinned;
  }, [isPinned]);

  useEffect(() => {
    if (!isRenaming) return;
    renameInputRef.current?.focus();
    renameInputRef.current?.select();
  }, [isRenaming]);

  function startRename() {
    setRenameDraft(category);
    setRenameError(null);
    setIsRenaming(true);
  }

  function cancelRename() {
    setIsRenaming(false);
    setRenameError(null);
    setRenameDraft(category);
    window.requestAnimationFrame(() => {
      renameTriggerRef.current?.focus();
    });
  }

  function handleRenameKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      cancelRename();
    }
  }

  async function handleRenameSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!categoryId || renameBusy) return;

    const checked = validateCategoryName(renameDraft);
    if (!checked.ok) {
      setRenameError(checked.error);
      return;
    }

    if (checked.name === category) {
      cancelRename();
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
      setIsRenaming(false);
      onRenamed?.(category, checked.name);
      router.refresh();
    } catch {
      setRenameError('Could not rename category.');
    } finally {
      setRenameBusy(false);
    }
  }

  const sectionStyle = bentoLayout
    ? ({
        ...dragHandleProps?.style,
        '--bento-span-md': bentoLayout.md.span,
        '--bento-cols-md': bentoLayout.md.cardCols,
        '--bento-span-lg': bentoLayout.lg.span,
        '--bento-cols-lg': bentoLayout.lg.cardCols
      } as CSSProperties)
    : dragHandleProps?.style;

  return (
    <section
      className={`category-section ${tone} ${showBody ? 'is-open' : 'is-collapsed'}${
        isReordering ? ' is-reorder-row' : ''
      }${isDragging ? ' is-dragging' : ''}`}
      data-category={category}
      data-bento-compact-head={bentoLayout?.compactHead ? 'true' : undefined}
      {...dragHandleProps}
      style={sectionStyle}
    >
      <div className={`category-head${isRenaming ? ' is-renaming' : ''}`}>
        {isRenaming ? (
          <form
            className="category-rename-form"
            onSubmit={handleRenameSubmit}
            onPointerDown={(event) => event.stopPropagation()}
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
                onClick={cancelRename}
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
        ) : (
          <>
            {canRename ? (
              <button
                ref={renameTriggerRef}
                type="button"
                className="category-rename-btn"
                onClick={startRename}
                onPointerDown={(event) => event.stopPropagation()}
                aria-label={`Rename ${category}`}
                title="Rename category"
              >
                <Pencil className="rename-icon" size={14} aria-hidden="true" />
              </button>
            ) : null}
            <button
              type="button"
              className="category-toggle"
              onClick={() => {
                if (isReordering) {
                  return;
                }
                setIsOpen((current) => !current);
              }}
              aria-expanded={showBody}
            >
              <span className="category-toggle-main">
                <ChevronDown
                  className={`category-chevron${showBody ? ' is-open' : ''}`}
                  size={16}
                  aria-hidden="true"
                />
                <span className="category-icon-badge" aria-hidden="true">
                  <CategoryIcon size={15} strokeWidth={1.9} />
                </span>
                <span className="category-name">{category}</span>
                <span
                  className="category-count"
                  aria-label={`${products.length} product${products.length === 1 ? '' : 's'}`}
                >
                  {products.length}
                  <span className="category-count-unit" aria-hidden="true">
                    {' '}product{products.length === 1 ? '' : 's'}
                  </span>
                </span>
                {dealCount > 0 && !isReordering ? (
                  <span className="category-deals">
                    <Sparkles size={16} aria-hidden="true" />
                    {dealCount} below goal
                  </span>
                ) : null}
              </span>
            </button>
            {onTogglePin ? (
              <button
                type="button"
                className={`category-pin${isPinned ? ' is-pinned' : ''}`}
                onClick={onTogglePin}
                onPointerDown={(event) => event.stopPropagation()}
                aria-pressed={isPinned}
                aria-label={isPinned ? 'Unpin category' : 'Pin category'}
                title={isPinned ? 'Unpin' : 'Pin to top'}
              >
                <Pin className="pin-icon" size={16} aria-hidden="true" />
              </button>
            ) : null}
          </>
        )}
      </div>

      {hasOpened ? (
        <div className={`category-body${showBody ? ' is-open' : ''}`} inert={!showBody} aria-hidden={!showBody}>
          <div className="category-body-inner">
            <ProductList
              products={sortedProducts}
              categories={categories}
              readOnly={readOnly}
              directImages={directImages}
              hideCategoryChip
              sidePanelActive={sidePanelActive}
              selectedProductId={selectedProductId}
              onToggleSelect={onToggleSelect}
            />
          </div>
        </div>
      ) : null}
    </section>
  );
}
