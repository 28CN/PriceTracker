'use client';

import { Link2, LoaderCircle, Plus, Save, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ClipboardEvent, type DragEvent } from 'react';

import CrossShopSuggestions from '@/components/CrossShopSuggestions';
import InfoTip from '@/components/InfoTip';
import RetailerLogo from '@/components/RetailerLogo';
import type {
  CrossShopMode,
  CrossShopSuggestion,
  CrossShopSuggestionsResult
} from '@/lib/crossShopSuggestions';
import { isLinkPaused, pausedShopTip } from '@/lib/pausedShops';
import { cleanHttpUrl, firstUrlIn } from '@/lib/productUrl';
import { detectRetailer, retailerKey, SUPPORTED_RETAILERS } from '@/lib/retailerMeta';
import type { CategoryView } from '@/lib/types';

const MAX_LINKS = 20;

const SUPPORTED_BY_KEY = new Map(
  SUPPORTED_RETAILERS.map((shop) => [retailerKey(shop.name), shop] as const).filter(
    (entry): entry is readonly [string, (typeof SUPPORTED_RETAILERS)[number]] => entry[0] !== null
  )
);

function supportedShopForUrl(rawUrl: string): { name: string; domain: string } | null {
  const trimmed = rawUrl.trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  const key = retailerKey(trimmed);
  return key ? (SUPPORTED_BY_KEY.get(key) ?? null) : null;
}

type LinkDraft = { url: string; retailer: string };

const emptyLinks = (): LinkDraft[] => [{ url: '', retailer: '' }];

function startingLinks(url?: string): LinkDraft[] {
  const links = emptyLinks();
  if (url) links[0] = { url, retailer: detectRetailer(url) };
  return links;
}

/** A link from a drag or a paste: the URL list first, then plain text. */
function linkFromTransfer(data: DataTransfer | null): string | null {
  if (!data) return null;
  const uriLine = data
    .getData('text/uri-list')
    .split(/\r?\n/)
    .find((line) => line.trim() && !line.startsWith('#'));
  return firstUrlIn(uriLine || '') || firstUrlIn(data.getData('text/plain') || '');
}

function isLinkInput(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement && target.type === 'url';
}

export type PreviewCrossShopState = {
  mode: CrossShopMode;
  suggestions: CrossShopSuggestion[];
  saved?: boolean;
};

export default function AddProductForm({
  categories,
  initialUrl,
  initialName = '',
  readOnly = false,
  savedHref,
  previewCrossShop
}: {
  categories: CategoryView[];
  initialUrl?: string;
  initialName?: string;
  /** The sample watchlist: show the form, but saving is off. */
  readOnly?: boolean;
  /** Where to go after saving, e.g. back to the list from /add. */
  savedHref?: string;
  /** Non-production preview state so local layout checks need no auth session. */
  previewCrossShop?: PreviewCrossShopState;
}) {
  const router = useRouter();

  const [categoryId, setCategoryId] = useState('');
  const [newCategoryName, setNewCategoryName] = useState('');
  const [name, setName] = useState(initialName);
  const [targetPrice, setTargetPrice] = useState('');
  const [links, setLinks] = useState<LinkDraft[]>(() => startingLinks(initialUrl));
  const [isSaving, setIsSaving] = useState(false);
  const [isDropTarget, setIsDropTarget] = useState(false);
  const [saved, setSaved] = useState(Boolean(previewCrossShop?.saved));
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'error'; text: string } | null>(() =>
    previewCrossShop?.saved
      ? { tone: 'ok', text: 'Saved. It will get a price at the next crawl.' }
      : null
  );

  const [crossShopMode, setCrossShopMode] = useState<CrossShopMode>(
    previewCrossShop?.mode ?? 'paste'
  );
  const [crossShopSuggestions, setCrossShopSuggestions] = useState<CrossShopSuggestion[]>(
    previewCrossShop?.suggestions ?? []
  );
  const [crossShopDismissed, setCrossShopDismissed] = useState(false);
  const [addedShopKeys, setAddedShopKeys] = useState<Set<string>>(() => new Set());
  const [busyShopKey, setBusyShopKey] = useState<string | null>(null);
  const [crossShopError, setCrossShopError] = useState<string | null>(null);
  const [lastSavedProductId, setLastSavedProductId] = useState<string | null>(null);

  const skipNextDraftLookupRef = useRef(Boolean(previewCrossShop));
  const lastDraftKeyRef = useRef('');
  const activeFetchRef = useRef<AbortController | null>(null);

  async function runCrossShopLookup(payload: {
    mode: CrossShopMode;
    name: string;
    links: LinkDraft[];
    excludeProductId?: string | null;
  }) {
    activeFetchRef.current?.abort();
    const controller = new AbortController();
    activeFetchRef.current = controller;

    try {
      const response = await fetch('/api/search/cross-shop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      if (!response.ok || controller.signal.aborted) return;
      const data = (await response.json().catch(() => null)) as CrossShopSuggestionsResult | null;
      if (controller.signal.aborted || !data || !Array.isArray(data.suggestions)) return;
      setCrossShopMode(payload.mode);
      setCrossShopSuggestions(data.suggestions);
      setCrossShopDismissed(false);
      setAddedShopKeys(new Set());
      setCrossShopError(null);
    } catch {
      // Aborted or offline: stay quiet so adding a product is never blocked.
    }
  }

  useEffect(() => {
    const validLinks = links
      .map((link) => ({
        url: cleanHttpUrl(link.url) || '',
        retailer: link.retailer.trim()
      }))
      .filter((link) => Boolean(link.url));

    if (validLinks.length === 0) {
      lastDraftKeyRef.current = '';
      if (crossShopMode === 'paste' && !previewCrossShop) {
        setCrossShopSuggestions([]);
      }
      return;
    }

    const draftKey = `${name.trim().toLowerCase()}|${validLinks.map((l) => l.url).join(',')}`;
    if (skipNextDraftLookupRef.current) {
      skipNextDraftLookupRef.current = false;
      lastDraftKeyRef.current = draftKey;
      return;
    }
    if (draftKey === lastDraftKeyRef.current) return;

    const timer = window.setTimeout(() => {
      lastDraftKeyRef.current = draftKey;
      void runCrossShopLookup({
        mode: 'paste',
        name: name.trim(),
        links: validLinks
      });
    }, 250);

    return () => window.clearTimeout(timer);
  }, [links, name, crossShopMode, previewCrossShop]);

  useEffect(() => {
    return () => {
      activeFetchRef.current?.abort();
    };
  }, []);

  function placeLink(url: string, explicitRetailer?: string) {
    let placed = false;
    setLinks((current) => {
      if (current.some((link) => cleanHttpUrl(link.url) === url)) return current;
      const empty = current.findIndex((link) => !link.url.trim());
      const draft = { url, retailer: explicitRetailer || detectRetailer(url) };
      if (empty >= 0) {
        placed = true;
        return current.map((link, position) => (position === empty ? draft : link));
      }
      if (current.length >= MAX_LINKS) return current;
      placed = true;
      return [...current, draft];
    });
    if (!explicitRetailer) {
      setFeedback(placed ? { tone: 'ok', text: 'Link added.' } : null);
    }
  }

  async function handleAddCrossShopSuggestion(suggestion: CrossShopSuggestion) {
    if (suggestion.kind !== 'trackable') return;
    setCrossShopError(null);

    if (crossShopMode === 'paste') {
      skipNextDraftLookupRef.current = true;
      placeLink(suggestion.url, suggestion.shop);
      setAddedShopKeys((prev) => new Set(prev).add(suggestion.shopKey));
      return;
    }

    if (readOnly || !lastSavedProductId) return;
    setBusyShopKey(suggestion.shopKey);
    try {
      const response = await fetch('/api/links', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: lastSavedProductId,
          links: [{ url: suggestion.url, retailer: suggestion.shop }]
        })
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        throw new Error(data.error || 'Could not add this shop link.');
      }
      setAddedShopKeys((prev) => new Set(prev).add(suggestion.shopKey));
      router.refresh();
    } catch (error) {
      setCrossShopError(
        error instanceof Error ? error.message : 'Could not add this shop link.'
      );
    } finally {
      setBusyShopKey(null);
    }
  }

  function handlePaste(event: ClipboardEvent<HTMLFormElement>) {
    // A link box takes the paste as usual.
    if (isLinkInput(event.target)) return;
    const pasted = event.clipboardData.getData('text/plain').trim();
    const url = cleanHttpUrl(pasted);
    // Only a bare link moves to the shop links; other text pastes as usual.
    if (!url || /\s/.test(pasted)) return;
    event.preventDefault();
    placeLink(url);
  }

  function handleDragOver(event: DragEvent<HTMLFormElement>) {
    const types = [...event.dataTransfer.types];
    if (!types.includes('text/uri-list') && !types.includes('text/plain')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    if (!isDropTarget) setIsDropTarget(true);
  }

  function handleDragLeave(event: DragEvent<HTMLFormElement>) {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    setIsDropTarget(false);
  }

  function handleDrop(event: DragEvent<HTMLFormElement>) {
    setIsDropTarget(false);
    const url = linkFromTransfer(event.dataTransfer);
    if (!url) return;
    event.preventDefault();
    placeLink(url);
  }

  function updateLink(index: number, patch: Partial<LinkDraft>) {
    setLinks((current) =>
      current.map((link, position) => {
        if (position !== index) {
          return link;
        }
        const next = { ...link, ...patch };
        // Fill the shop name from the URL unless it has been typed in already.
        if (patch.url !== undefined && !link.retailer) {
          next.retailer = detectRetailer(patch.url);
        }
        return next;
      })
    );
  }

  function addLinkRow() {
    setLinks((current) => {
      if (current.length >= MAX_LINKS) {
        return current;
      }
      return [...current, { url: '', retailer: '' }];
    });
  }

  function removeLinkRow(index: number) {
    setLinks((current) => {
      if (current.length <= 1) {
        return current;
      }
      return current.filter((_, position) => position !== index);
    });
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (readOnly) return;
    setFeedback(null);

    const trimmedGoal = targetPrice.trim();
    if (trimmedGoal) {
      const parsedGoal = Number(trimmedGoal);
      if (!Number.isFinite(parsedGoal) || parsedGoal < 0) {
        setFeedback({ tone: 'error', text: 'Enter a valid goal price of 0 or more.' });
        return;
      }
    }

    setIsSaving(true);

    try {
      const submittedName = name.trim();
      const submittedLinks = links.filter((link) => link.url.trim().length > 0);
      const response = await fetch('/api/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: submittedName,
          categoryId: categoryId || null,
          newCategoryName: categoryId ? null : newCategoryName,
          targetPrice: trimmedGoal || null,
          links: submittedLinks
        })
      });

      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
        productId?: string;
      };
      if (!response.ok) {
        throw new Error(data.error || 'Could not save the product.');
      }

      setFeedback({ tone: 'ok', text: 'Saved. It will get a price at the next crawl.' });
      setSaved(true);
      setLastSavedProductId(data.productId ?? null);
      setCrossShopMode('added');
      setCrossShopSuggestions([]);
      setCrossShopDismissed(false);
      setAddedShopKeys(new Set());
      setCrossShopError(null);
      setName('');
      setTargetPrice('');
      setNewCategoryName('');
      setLinks(emptyLinks());
      router.refresh();

      void runCrossShopLookup({
        mode: 'added',
        name: submittedName,
        links: submittedLinks,
        excludeProductId: data.productId ?? null
      });
    } catch (error) {
      setFeedback({
        tone: 'error',
        text: error instanceof Error ? error.message : 'Unknown error'
      });
    } finally {
      setIsSaving(false);
    }
  }

  const canAddMore = links.length < MAX_LINKS;

  return (
    <form
      className={`card add-product-form${isDropTarget ? ' is-drop-target' : ''}`}
      onSubmit={handleSubmit}
      onPaste={handlePaste}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div className="field">
        <label htmlFor="category">Category</label>
        <select
          id="category"
          value={categoryId}
          onChange={(event) => setCategoryId(event.target.value)}
        >
          <option value="">Create a new one below</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </select>
      </div>

      {!categoryId ? (
        <div className="field">
          <label htmlFor="new-category">New category name</label>
          <input
            id="new-category"
            type="text"
            placeholder="Bluey"
            value={newCategoryName}
            onChange={(event) => setNewCategoryName(event.target.value)}
          />
        </div>
      ) : null}

      <div className="field">
        <label htmlFor="product-name">Product name</label>
        <input
          id="product-name"
          type="text"
          required
          placeholder="Bluey Plush Toy"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            if (saved) {
              setSaved(false);
              if (crossShopMode === 'added') {
                setCrossShopSuggestions([]);
              }
            }
          }}
        />
      </div>

      <div className="field">
        <label htmlFor="target-price">Goal price (optional)</label>
        <input
          id="target-price"
          type="number"
          step="0.01"
          min="0"
          inputMode="decimal"
          placeholder="12.00"
          value={targetPrice}
          onChange={(event) => setTargetPrice(event.target.value)}
        />
      </div>

      <div className="link-section-head">
        <p className="section-title link-section-title" style={{ margin: 0 }}>
          <Link2 size={15} aria-hidden="true" />
          Shop links
          <InfoTip label="Adding a link">Paste or drop a shop link anywhere on this form.</InfoTip>
        </p>
        <span className="hint">
          {links.length} / {MAX_LINKS}
        </span>
      </div>

      {links.map((link, index) => {
        const detectedShop = supportedShopForUrl(link.url);
        const linkShopName = detectedShop?.name || link.retailer;
        const linkPaused =
          Boolean(link.url.trim() || link.retailer.trim()) &&
          isLinkPaused({ retailer: linkShopName, url: link.url });
        return (
          <div className="link-row-group" key={index}>
            <div className="link-row">
              <div className={`link-url-field${detectedShop ? ' has-shop-logo' : ''}`}>
                {detectedShop ? (
                  <span className="link-url-logo" aria-hidden="true" title={detectedShop.name}>
                    <RetailerLogo
                      key={detectedShop.domain}
                      retailer={detectedShop.name}
                      url={link.url}
                    />
                  </span>
                ) : null}
                <input
                  type="url"
                  inputMode="url"
                  aria-label={`Shop link ${index + 1}`}
                  placeholder="Paste a shop link"
                  value={link.url}
                  onChange={(event) => updateLink(index, { url: event.target.value })}
                />
              </div>
              <input
                type="text"
                aria-label={`Shop name ${index + 1}`}
                placeholder="Shop"
                value={link.retailer}
                onChange={(event) => updateLink(index, { retailer: event.target.value })}
              />
              {links.length > 1 ? (
                <button
                  type="button"
                  className="button danger link-remove"
                  onClick={() => removeLinkRow(index)}
                  aria-label={`Remove link row ${index + 1}`}
                >
                  <Trash2 size={15} aria-hidden="true" />
                </button>
              ) : null}
            </div>
            {linkPaused ? (
              <p className="paused-shop-hint" role="note">
                {pausedShopTip(linkShopName || link.url)}
              </p>
            ) : null}
          </div>
        );
      })}

      {!crossShopDismissed && crossShopMode === 'paste' && crossShopSuggestions.length > 0 ? (
        <CrossShopSuggestions
          mode="paste"
          suggestions={crossShopSuggestions}
          pastedUrl={links.map((l) => cleanHttpUrl(l.url)).find(Boolean) ?? null}
          addedShopKeys={addedShopKeys}
          busyShopKey={busyShopKey}
          readOnly={readOnly}
          error={crossShopError}
          onAddTrackable={handleAddCrossShopSuggestion}
          onDismiss={() => setCrossShopDismissed(true)}
        />
      ) : null}

      <div className="form-actions">
        <button
          type="button"
          className="button"
          onClick={addLinkRow}
          disabled={!canAddMore}
        >
          <Plus size={16} aria-hidden="true" />
          Add another shop link
        </button>
        <button type="submit" className="button primary" disabled={isSaving || readOnly}>
          {isSaving ? (
            <LoaderCircle className="spin" size={16} aria-hidden="true" />
          ) : (
            <Save size={16} aria-hidden="true" />
          )}
          {isSaving ? 'Saving...' : 'Save product'}
        </button>
      </div>

      {!canAddMore ? (
        <p className="hint" style={{ marginTop: 8 }}>
          Limit reached. Save, then add more later.
        </p>
      ) : null}

      {feedback ? (
        <p
          className={`hint ${feedback.tone === 'error' ? 'error' : 'ok'}`}
          role={feedback.tone === 'error' ? 'alert' : 'status'}
          style={{ marginTop: 10 }}
        >
          {feedback.text}
          {saved && savedHref ? (
            <>
              {' '}
              <Link href={savedHref}>See your list</Link>
            </>
          ) : null}
        </p>
      ) : null}

      {!crossShopDismissed && crossShopMode === 'added' && crossShopSuggestions.length > 0 ? (
        <CrossShopSuggestions
          mode="added"
          suggestions={crossShopSuggestions}
          addedShopKeys={addedShopKeys}
          busyShopKey={busyShopKey}
          readOnly={readOnly}
          error={crossShopError}
          onAddTrackable={handleAddCrossShopSuggestion}
          onDismiss={() => setCrossShopDismissed(true)}
        />
      ) : null}

      {readOnly ? (
        <p className="hint" style={{ marginTop: 8 }}>
          This is the sample list, so saving is off. <Link href="/register">Make my own list</Link>
        </p>
      ) : null}
    </form>
  );
}
