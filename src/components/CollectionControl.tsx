'use client';

import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';

import InfoTip from '@/components/InfoTip';
import { suggestCaseWaveNote } from '@/lib/caseWave';
import type { CollectionMark, CollectionStatus } from '@/lib/collection';
import {
  ensureCollectionMarks,
  getCollectionMarksServerSnapshot,
  getCollectionMarksSnapshot,
  setCachedCollectionMark,
  subscribeCollectionMarks
} from '@/lib/collectionClient';

type Option = CollectionStatus | 'none';

const OPTIONS: ReadonlyArray<{ value: Option; label: string }> = [
  { value: 'owned', label: 'Owned' },
  { value: 'wanted', label: 'Wanted' },
  { value: 'none', label: 'None' }
];

function cleanNote(value: string): string | null {
  const trimmed = value.replace(/\s+/g, ' ').trim();
  return trimmed === '' ? null : trimmed;
}

function parseQty(value: string, fallback: number): number | null {
  const trimmed = value.trim();
  if (trimmed === '') return fallback;
  const num = Number(trimmed);
  if (!Number.isInteger(num) || num < 1 || num > 999) return null;
  return num;
}

/** Mark an item Owned or Wanted, with an optional case/wave note and owned quantity. */
export default function CollectionControl({
  productId,
  productName,
  readOnly
}: {
  productId: string;
  productName: string;
  readOnly: boolean;
}) {
  const marks = useSyncExternalStore(
    subscribeCollectionMarks,
    getCollectionMarksSnapshot,
    getCollectionMarksServerSnapshot
  );
  const mark = marks.get(productId) ?? null;
  const status: Option = mark?.status ?? 'none';

  const [noteText, setNoteText] = useState(mark?.note ?? '');
  const [qtyText, setQtyText] = useState(String(mark?.quantity ?? 1));
  const [savedNotice, setSavedNotice] = useState<'saved' | 'removed' | null>(null);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState(false);

  const noteId = useId();
  const qtyId = useId();
  const seqRef = useRef(0);
  const noticeTimerRef = useRef<number | null>(null);
  const noteInputRef = useRef<HTMLInputElement>(null);
  const noteFocusedRef = useRef(false);
  const qtyFocusedRef = useRef(false);
  const skipNextBlurSaveRef = useRef(false);

  const suggestion = useMemo(() => suggestCaseWaveNote(productName), [productName]);
  const showSuggestion = suggestion !== null && cleanNote(noteText) === null;

  useEffect(() => {
    if (readOnly) return;
    void ensureCollectionMarks();
  }, [readOnly]);

  useEffect(() => {
    if (!noteFocusedRef.current) {
      setNoteText(mark?.note ?? '');
    }
    if (!qtyFocusedRef.current) {
      setQtyText(String(mark?.quantity ?? 1));
    }
  }, [mark?.note, mark?.quantity]);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  if (readOnly) return null;

  function flashNotice(kind: 'saved' | 'removed') {
    setSavedNotice(kind);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setSavedNotice(null);
    }, 4500);
  }

  async function saveMark(nextStatus: CollectionStatus, nextQuantity: number, nextNote: string | null) {
    const previous = mark;
    const seq = ++seqRef.current;
    setError('');

    const optimistic: CollectionMark = {
      productId,
      status: nextStatus,
      quantity: nextQuantity,
      note: nextNote,
      updatedAt: new Date().toISOString()
    };
    setCachedCollectionMark(productId, optimistic);

    try {
      const response = await fetch('/api/collection', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId,
          status: nextStatus,
          quantity: nextQuantity,
          note: nextNote
        })
      });
      const data = (await response.json().catch(() => null)) as
        | { mark?: CollectionMark; error?: string }
        | null;
      if (seq !== seqRef.current) return;
      if (!response.ok || !data?.mark) {
        setCachedCollectionMark(productId, previous);
        setError(data?.error ?? 'Could not save. Try again.');
        return;
      }
      setCachedCollectionMark(productId, data.mark);
      flashNotice('saved');
    } catch {
      if (seq !== seqRef.current) return;
      setCachedCollectionMark(productId, previous);
      setError('Could not save. Try again.');
    }
  }

  async function clearMark() {
    if (!mark) return;
    const previous = mark;
    const seq = ++seqRef.current;
    setError('');
    setCachedCollectionMark(productId, null);

    try {
      const response = await fetch(`/api/collection?productId=${encodeURIComponent(productId)}`, {
        method: 'DELETE'
      });
      const data = (await response.json().catch(() => null)) as { error?: string } | null;
      if (seq !== seqRef.current) return;
      if (!response.ok) {
        setCachedCollectionMark(productId, previous);
        setError(data?.error ?? 'Could not update. Try again.');
        return;
      }
      flashNotice('removed');
    } catch {
      if (seq !== seqRef.current) return;
      setCachedCollectionMark(productId, previous);
      setError('Could not update. Try again.');
    }
  }

  function selectOption(option: Option) {
    if (option === status) return;
    if (option === 'none') {
      void clearMark();
      return;
    }
    const nextNote = cleanNote(noteText);
    if (nextNote && nextNote.length > 120) {
      setError('Note must be 120 characters or less.');
      return;
    }
    const parsedQty = parseQty(qtyText, mark?.quantity ?? 1);
    const nextQty = option === 'owned' ? (parsedQty ?? 1) : 1;
    void saveMark(option, nextQty, nextNote);
  }

  function saveDetailsOnBlur() {
    if (status === 'none' || !mark) return;
    const nextNote = cleanNote(noteText);
    if (nextNote && nextNote.length > 120) {
      setError('Note must be 120 characters or less.');
      return;
    }
    const parsedQty = status === 'owned' ? parseQty(qtyText, mark.quantity) : mark.quantity;
    if (parsedQty === null) {
      setError('Quantity must be a whole number from 1 to 999.');
      setQtyText(String(mark.quantity));
      return;
    }
    if (nextNote === mark.note && parsedQty === mark.quantity) {
      setNoteText(mark.note ?? '');
      setQtyText(String(mark.quantity));
      return;
    }
    setNoteText(nextNote ?? '');
    setQtyText(String(parsedQty));
    void saveMark(status, parsedQty, nextNote);
  }

  function acceptSuggestion() {
    if (!suggestion) return;
    setError('');
    setNoteText(suggestion);
    noteFocusedRef.current = true;
    noteInputRef.current?.focus();
  }

  const markedLabel = status === 'owned' ? 'Owned' : status === 'wanted' ? 'Wanted' : null;

  return (
    <div className="collection-control">
      <button
        type="button"
        className={`button collection-toggle${status !== 'none' ? ' is-marked' : ''}`}
        aria-expanded={expanded}
        aria-label={
          markedLabel
            ? `Collection for ${productName}, ${markedLabel}`
            : `Collection for ${productName}`
        }
        onClick={() => setExpanded((current) => !current)}
      >
        Collection
        {markedLabel && !expanded ? <span className="collection-toggle-status">{markedLabel}</span> : null}
      </button>

      {expanded ? (
        <>
          <div className="collection-seg" role="group" aria-label={`Collection status for ${productName}`}>
            {OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                className={`collection-seg-btn${status === option.value ? ' is-active' : ''}`}
                aria-pressed={status === option.value}
                onClick={() => selectOption(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>

          {status !== 'none' ? (
            <div className="collection-fields">
              <div className="collection-field collection-note-field">
                <div className="collection-field-head">
                  <label htmlFor={noteId}>Case or wave</label>
                  {suggestion ? (
                    <InfoTip label="About case and wave suggestions">
                      Found in the item name. Tap to fill the box; nothing saves until you finish editing.
                    </InfoTip>
                  ) : null}
                </div>
                <input
                  ref={noteInputRef}
                  id={noteId}
                  type="text"
                  maxLength={120}
                  placeholder={suggestion ? `e.g. ${suggestion}` : 'e.g. 2026 Case J'}
                  value={noteText}
                  onFocus={() => {
                    noteFocusedRef.current = true;
                  }}
                  onChange={(event) => setNoteText(event.target.value)}
                  onBlur={() => {
                    noteFocusedRef.current = false;
                    if (skipNextBlurSaveRef.current) {
                      skipNextBlurSaveRef.current = false;
                      return;
                    }
                    saveDetailsOnBlur();
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      event.currentTarget.blur();
                    } else if (event.key === 'Escape') {
                      event.preventDefault();
                      skipNextBlurSaveRef.current = true;
                      setNoteText(mark?.note ?? '');
                      event.currentTarget.blur();
                    }
                  }}
                />
                {showSuggestion ? (
                  <div className="collection-suggest">
                    <button
                      type="button"
                      className="collection-suggest-chip"
                      aria-label={`Use suggestion ${suggestion}`}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={acceptSuggestion}
                    >
                      <Plus size={12} aria-hidden="true" />
                      <span>{suggestion}</span>
                    </button>
                  </div>
                ) : null}
              </div>
              {status === 'owned' ? (
                <label className="collection-field collection-qty-field" htmlFor={qtyId}>
                  <span>Qty</span>
                  <input
                    id={qtyId}
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={999}
                    step={1}
                    value={qtyText}
                    onFocus={() => {
                      qtyFocusedRef.current = true;
                    }}
                    onChange={(event) => setQtyText(event.target.value)}
                    onBlur={() => {
                      qtyFocusedRef.current = false;
                      saveDetailsOnBlur();
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        event.currentTarget.blur();
                      }
                    }}
                  />
                </label>
              ) : null}
            </div>
          ) : null}
        </>
      ) : null}

      {savedNotice ? (
        <p className="collection-saved" role="status">
          {savedNotice === 'removed' ? 'Updated. ' : 'Saved. '}
          <Link href="/collection">See Collection</Link>
        </p>
      ) : null}

      {error ? (
        <p className="collection-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
