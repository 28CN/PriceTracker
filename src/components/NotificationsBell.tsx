'use client';

import { Bell } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { CrawlEventView } from '@/lib/types';

const NotificationsPanel = dynamic(() => import('@/components/NotificationsPanel'), {
  loading: () => (
    <div className="panel notifications-panel" role="status" aria-busy="true" aria-label="Loading notifications">
      <div className="panel-title">
        <h2>Crawler notices</h2>
      </div>
      <p className="hint">Loading…</p>
    </div>
  )
});

export default function NotificationsBell() {
  const [isOpen, setIsOpen] = useState(false);
  const [events, setEvents] = useState<CrawlEventView[]>([]);
  const [unread, setUnread] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch('/api/notifications', { cache: 'no-store', signal });
      const data = (await response.json()) as {
        events?: CrawlEventView[];
        unread?: number;
        error?: string;
      };
      if (signal?.aborted) return;

      if (!response.ok) {
        throw new Error(data.error || 'Could not load notifications.');
      }

      setEvents(data.events || []);
      setUnread(data.unread || 0);
      setError(null);
    } catch (loadError) {
      if (signal?.aborted) return;
      setError(loadError instanceof Error ? loadError.message : 'Unknown error');
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    function onPointerDown(event: MouseEvent) {
      const node = wrapRef.current;
      if (node && !node.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    }

    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen]);

  async function markAllRead() {
    setUnread(0);
    setEvents((current) => current.map((event) => ({ ...event, isRead: true })));
    await fetch('/api/notifications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    }).catch(() => undefined);
  }

  async function markOneRead(id: string) {
    const target = events.find((event) => event.id === id);
    if (!target || target.isRead) {
      return;
    }

    setEvents((current) =>
      current.map((event) => (event.id === id ? { ...event, isRead: true } : event))
    );
    setUnread((count) => Math.max(0, count - 1));
    await fetch('/api/notifications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id })
    }).catch(() => undefined);
  }

  return (
    <div className="panel-wrap notifications-panel-wrap" ref={wrapRef}>
      <button
        type="button"
        className="icon-button"
        onClick={() => {
          const next = !isOpen;
          setIsOpen(next);
          if (next) {
            void load();
          }
        }}
        aria-label="Crawler notifications"
        title="Crawler notifications"
        aria-expanded={isOpen}
      >
        <Bell size={18} aria-hidden="true" />
        {unread > 0 ? <span className="badge">{unread > 99 ? '99+' : unread}</span> : null}
      </button>

      {isOpen ? (
        <NotificationsPanel
          events={events}
          error={error}
          onMarkAllRead={() => void markAllRead()}
          onMarkOneRead={(id) => void markOneRead(id)}
          onClose={() => setIsOpen(false)}
        />
      ) : null}
    </div>
  );
}
