'use client';

import { Pause, Play, Save, Trash2, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import DeleteProductButton from '@/components/DeleteProductButton';
import { CATEGORY_NAME_MAX_LENGTH, UNCATEGORISED_LABEL } from '@/lib/categoryName';
import { isLinkPaused, pausedShopTip } from '@/lib/pausedShops';
import { detectRetailer } from '@/lib/retailerMeta';
import type { CategoryView, ProductView } from '@/lib/types';

const NEW_CATEGORY_VALUE = '__new__';

type Props = {
  product: ProductView;
  categories?: CategoryView[];
  onClose: () => void;
  onDeleted?: () => void;
};

type PhotoOption = { url: string; retailer: string };

function photoOptions(product: ProductView): PhotoOption[] {
  const seen = new Set<string>();
  const options: PhotoOption[] = [];
  for (const link of product.links) {
    for (const url of [link.imageUrl, ...link.imageCandidates]) {
      if (url && !seen.has(url)) {
        seen.add(url);
        options.push({ url, retailer: link.retailer });
      }
    }
  }
  if (product.imageUrl && !seen.has(product.imageUrl)) {
    options.unshift({ url: product.imageUrl, retailer: 'Custom' });
  }
  return options;
}

function PhotoTile({
  option,
  selected,
  onSelect
}: {
  option: PhotoOption;
  selected: boolean;
  onSelect: () => void;
}) {
  const [broken, setBroken] = useState(false);
  if (broken) {
    return null;
  }
  return (
    <button
      type="button"
      className={`photo-option${selected ? ' is-selected' : ''}`}
      onClick={onSelect}
      aria-pressed={selected}
      title={option.retailer}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- arbitrary retailer image hosts; next/image would need a remote allowlist */}
      <img
        src={option.url}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
      />
      <span className="photo-option-label">{option.retailer}</span>
    </button>
  );
}

export default function EditProductForm({ product, categories = [], onClose, onDeleted }: Props) {
  const router = useRouter();

  const [name, setName] = useState(product.name);
  const [selectedCategory, setSelectedCategory] = useState<string>(product.categoryId ?? '');
  const [newCategoryName, setNewCategoryName] = useState('');
  const [targetPrice, setTargetPrice] = useState(
    product.targetPrice === null ? '' : String(product.targetPrice)
  );
  const [linkDrafts, setLinkDrafts] = useState(
    product.links.map((link) => ({
      id: link.id,
      url: link.url,
      retailer: link.retailer,
      isActive: link.isActive
    }))
  );
  const [newUrl, setNewUrl] = useState('');
  const [newRetailer, setNewRetailer] = useState('');
  const options = photoOptions(product);
  const [imageChoice, setImageChoice] = useState<string | null>(product.imageUrl);
  const [pastedImage, setPastedImage] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !busy) {
        onClose();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, onClose]);

  const categoryOptions =
    product.categoryId &&
    product.categoryName &&
    !categories.some((cat) => cat.id === product.categoryId)
      ? [
          { id: product.categoryId, name: product.categoryName, isPublic: true },
          ...categories
        ]
      : categories;

  async function saveProductFields() {
    const trimmedGoal = targetPrice.trim();
    if (trimmedGoal) {
      const parsedGoal = Number(trimmedGoal);
      if (!Number.isFinite(parsedGoal) || parsedGoal < 0) {
        throw new Error('Enter a valid goal price of 0 or more.');
      }
    }

    const chosenImage = pastedImage.trim() || imageChoice;
    const payload: Record<string, unknown> = {
      name,
      targetPrice: trimmedGoal === '' ? null : trimmedGoal
    };
    if ((chosenImage || null) !== (product.imageUrl || null)) {
      payload.imageUrl = chosenImage || null;
    }

    if (selectedCategory === NEW_CATEGORY_VALUE) {
      const trimmedCategory = newCategoryName.trim();
      if (!trimmedCategory) {
        throw new Error('Enter a category name.');
      }
      payload.categoryName = trimmedCategory;
    } else if (selectedCategory !== (product.categoryId ?? '')) {
      payload.categoryId = selectedCategory || null;
    }

    const response = await fetch(`/api/products/${product.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    if (!response.ok) {
      throw new Error(data.error || 'Could not update the product.');
    }
  }

  async function saveExistingLinks() {
    for (const draft of linkDrafts) {
      const original = product.links.find((link) => link.id === draft.id);
      if (!original) {
        continue;
      }

      const urlChanged = draft.url.trim() !== original.url;
      const retailerChanged = draft.retailer.trim() !== original.retailer;
      const activeChanged = draft.isActive !== original.isActive;

      if (!urlChanged && !retailerChanged && !activeChanged) {
        continue;
      }

      const response = await fetch(`/api/links/${draft.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: draft.url,
          retailer: draft.retailer,
          isActive: draft.isActive
        })
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        throw new Error(data.error || 'Could not update a shop link.');
      }
    }
  }

  async function addNewLinkIfNeeded() {
    if (!newUrl.trim()) {
      return;
    }

    const response = await fetch('/api/links', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        productId: product.id,
        links: [{ url: newUrl, retailer: newRetailer || detectRetailer(newUrl) }]
      })
    });
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    if (!response.ok) {
      throw new Error(data.error || 'Could not add the shop link.');
    }
  }

  async function removeLink(linkId: string) {
    if (!window.confirm('Remove this shop link? Its price history is kept, and adding the same link again brings it back.')) {
      return;
    }

    setBusy(true);
    setFeedback(null);
    try {
      const response = await fetch(`/api/links/${linkId}`, { method: 'DELETE' });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        throw new Error(data.error || 'Could not delete the link.');
      }
      setLinkDrafts((current) => current.filter((link) => link.id !== linkId));
      router.refresh();
    } catch (error) {
      setFeedback({
        tone: 'error',
        text: error instanceof Error ? error.message : 'Unknown error'
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setFeedback(null);

    try {
      await saveProductFields();
      await saveExistingLinks();
      await addNewLinkIfNeeded();
      setNewUrl('');
      setNewRetailer('');
      setFeedback({ tone: 'ok', text: 'Saved.' });
      router.refresh();
      onClose();
    } catch (error) {
      setFeedback({
        tone: 'error',
        text: error instanceof Error ? error.message : 'Unknown error'
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="edit-panel" onSubmit={handleSave}>
      <div className="field">
        <label htmlFor={`edit-name-${product.id}`}>Name</label>
        <input
          id={`edit-name-${product.id}`}
          type="text"
          required
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </div>

      <div className="field">
        <label htmlFor={`edit-category-${product.id}`}>Category</label>
        <select
          id={`edit-category-${product.id}`}
          value={selectedCategory}
          onChange={(event) => {
            setSelectedCategory(event.target.value);
            if (event.target.value !== NEW_CATEGORY_VALUE) {
              setNewCategoryName('');
            }
          }}
        >
          <option value="">{UNCATEGORISED_LABEL}</option>
          {categoryOptions.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
          <option value={NEW_CATEGORY_VALUE}>New category...</option>
        </select>
      </div>

      {selectedCategory === NEW_CATEGORY_VALUE ? (
        <div className="field">
          <label htmlFor={`edit-new-category-${product.id}`}>New category name</label>
          <input
            id={`edit-new-category-${product.id}`}
            type="text"
            required
            maxLength={CATEGORY_NAME_MAX_LENGTH}
            placeholder="Toys"
            value={newCategoryName}
            onChange={(event) => setNewCategoryName(event.target.value)}
          />
        </div>
      ) : null}

      <div className="field">
        <label htmlFor={`edit-target-${product.id}`}>Goal price (optional)</label>
        <input
          id={`edit-target-${product.id}`}
          type="number"
          step="0.01"
          min="0"
          inputMode="decimal"
          placeholder="12.00"
          value={targetPrice}
          onChange={(event) => setTargetPrice(event.target.value)}
        />
      </div>

      <p className="section-title" style={{ marginTop: 8 }}>
        Photo
      </p>
      <div className="photo-picker">
        <button
          type="button"
          className={`photo-option photo-option-auto${
            !imageChoice && !pastedImage.trim() ? ' is-selected' : ''
          }`}
          onClick={() => {
            setImageChoice(null);
            setPastedImage('');
          }}
          aria-pressed={!imageChoice && !pastedImage.trim()}
        >
          <span className="photo-option-auto-text">Auto</span>
          <span className="photo-option-label">Default</span>
        </button>
        {options.map((option) => (
          <PhotoTile
            key={option.url}
            option={option}
            selected={!pastedImage.trim() && imageChoice === option.url}
            onSelect={() => {
              setImageChoice(option.url);
              setPastedImage('');
            }}
          />
        ))}
      </div>
      {options.length === 0 ? (
        <p className="hint">No photos yet. They appear after the next crawl.</p>
      ) : null}
      <div className="field" style={{ marginTop: 6 }}>
        <input
          type="url"
          inputMode="url"
          aria-label="Custom photo link"
          placeholder="Or paste an image URL (https://...)"
          value={pastedImage}
          onChange={(event) => setPastedImage(event.target.value)}
        />
      </div>

      <p className="section-title" style={{ marginTop: 8 }}>
        Shop links
      </p>

      {linkDrafts.map((link, index) => {
        const linkPaused = isLinkPaused({ retailer: link.retailer, url: link.url });
        return (
          <div key={link.id} className="edit-link-block">
            <div className="link-row">
              <input
                type="url"
                inputMode="url"
                aria-label={`Shop link ${index + 1}`}
                value={link.url}
                onChange={(event) => {
                  const url = event.target.value;
                  setLinkDrafts((current) =>
                    current.map((row, position) =>
                      position === index
                        ? {
                            ...row,
                            url,
                            retailer: row.retailer || detectRetailer(url)
                          }
                        : row
                    )
                  );
                }}
              />
              <input
                type="text"
                aria-label={`Shop name ${index + 1}`}
                placeholder="Shop"
                value={link.retailer}
                onChange={(event) => {
                  const retailer = event.target.value;
                  setLinkDrafts((current) =>
                    current.map((row, position) =>
                      position === index ? { ...row, retailer } : row
                    )
                  );
                }}
              />
            </div>
            {linkPaused ? (
              <p className="paused-shop-hint" role="note">
                {pausedShopTip(link.retailer || link.url)}
              </p>
            ) : null}
            <div className="form-actions">
              <button
                type="button"
                className="button"
                disabled={busy}
                onClick={() =>
                  setLinkDrafts((current) =>
                    current.map((row, position) =>
                      position === index ? { ...row, isActive: !row.isActive } : row
                    )
                  )
                }
              >
                {link.isActive ? <Pause size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
                {link.isActive ? 'Pause' : 'Resume'}
              </button>
              <button
                type="button"
                className="button danger"
                disabled={busy}
                onClick={() => removeLink(link.id)}
              >
                <Trash2 size={15} aria-hidden="true" />
                Delete
              </button>
            </div>
          </div>
        );
      })}

      <p className="hint" style={{ marginTop: 8 }}>
        Add another shop
      </p>
      <div className="link-row-group">
        <div className="link-row">
          <input
            type="url"
            inputMode="url"
            aria-label="New shop link"
            placeholder="https://www.toymate.com.au/..."
            value={newUrl}
            onChange={(event) => {
              setNewUrl(event.target.value);
              if (!newRetailer) {
                setNewRetailer(detectRetailer(event.target.value));
              }
            }}
          />
          <input
            type="text"
            aria-label="New shop name"
            placeholder="Shop"
            value={newRetailer}
            onChange={(event) => setNewRetailer(event.target.value)}
          />
        </div>
        {(newUrl.trim() || newRetailer.trim()) &&
        isLinkPaused({ retailer: newRetailer || detectRetailer(newUrl), url: newUrl }) ? (
          <p className="paused-shop-hint" role="note">
            {pausedShopTip(newRetailer || detectRetailer(newUrl) || newUrl)}
          </p>
        ) : null}
      </div>

      <div className="form-actions" style={{ marginTop: 12 }}>
        <button type="button" className="button" onClick={onClose} disabled={busy}>
          <X size={15} aria-hidden="true" />
          Cancel
        </button>
        <button type="submit" className="button primary" disabled={busy}>
          <Save size={15} aria-hidden="true" />
          {busy ? 'Saving...' : 'Save changes'}
        </button>
      </div>

      {feedback ? (
        <p
          className={`hint ${feedback.tone === 'error' ? 'error' : 'ok'}`}
          role={feedback.tone === 'error' ? 'alert' : 'status'}
          style={{ marginTop: 8 }}
        >
          {feedback.text}
        </p>
      ) : null}

      {onDeleted ? (
        <div className="edit-delete-product">
          <DeleteProductButton
            productId={product.id}
            productName={product.name}
            onDeleted={onDeleted}
          />
        </div>
      ) : null}
    </form>
  );
}
