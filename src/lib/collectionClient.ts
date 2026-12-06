'use client';

import type { CollectionMark } from './collection';

const EMPTY_MAP: ReadonlyMap<string, CollectionMark> = new Map();

let loaded = false;
let marks: Map<string, CollectionMark> = new Map();
let inflight: Promise<ReadonlyMap<string, CollectionMark>> | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeCollectionMarks(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getCollectionMarksSnapshot(): ReadonlyMap<string, CollectionMark> {
  return marks;
}

export function getCollectionMarksServerSnapshot(): ReadonlyMap<string, CollectionMark> {
  return EMPTY_MAP;
}

/** Load GET /api/collection at most once per page across all CollectionControl instances. */
export function ensureCollectionMarks(): Promise<ReadonlyMap<string, CollectionMark>> {
  if (loaded) return Promise.resolve(marks);
  if (inflight) return inflight;

  inflight = fetch('/api/collection')
    .then(async (response) => {
      if (!response.ok) return marks;
      const data = (await response.json().catch(() => null)) as { marks?: CollectionMark[] } | null;
      if (!data || !Array.isArray(data.marks)) return marks;
      const next = new Map<string, CollectionMark>();
      for (const mark of data.marks) {
        if (mark && typeof mark.productId === 'string') {
          next.set(mark.productId, mark);
        }
      }
      // Preserve any optimistic/local edits written while the initial GET was in flight.
      for (const [id, existing] of marks) {
        next.set(id, existing);
      }
      marks = next;
      loaded = true;
      emit();
      return marks;
    })
    .catch(() => marks)
    .finally(() => {
      inflight = null;
    });

  return inflight;
}

export function setCachedCollectionMark(productId: string, mark: CollectionMark | null): void {
  const next = new Map(marks);
  if (mark) {
    next.set(productId, mark);
  } else {
    next.delete(productId);
  }
  marks = next;
  emit();
}
