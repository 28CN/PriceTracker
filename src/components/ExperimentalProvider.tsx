'use client';

import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useMemo, useState } from 'react';

import type { ExperimentalFeatures } from '@/lib/experimental';

type ExperimentalContextValue = {
  experimental: ExperimentalFeatures;
  saving: boolean;
  error: string | null;
  setDiecastBoard: (enabled: boolean) => Promise<boolean>;
};

const DEFAULT_VALUE: ExperimentalContextValue = {
  experimental: { diecastBoard: false },
  saving: false,
  error: null,
  setDiecastBoard: async () => false
};

const ExperimentalContext = createContext<ExperimentalContextValue>(DEFAULT_VALUE);

export function useExperimental(): ExperimentalContextValue {
  return useContext(ExperimentalContext);
}

export default function ExperimentalProvider({
  initialExperimental,
  accountSync,
  children
}: {
  initialExperimental: ExperimentalFeatures;
  accountSync: boolean;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [experimental, setExperimental] = useState<ExperimentalFeatures>(initialExperimental);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setDiecastBoard = useCallback(
    async (enabled: boolean): Promise<boolean> => {
      if (!accountSync) return false;
      const previous = experimental;
      setExperimental((current) => ({ ...current, diecastBoard: enabled }));
      setSaving(true);
      setError(null);
      try {
        const res = await fetch('/api/preferences/experimental', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ diecastBoard: enabled })
        });
        if (!res.ok) {
          setExperimental(previous);
          setError('Could not save that setting. Please try again.');
          return false;
        }
        const payload = (await res.json().catch(() => null)) as {
          experimental?: ExperimentalFeatures;
        } | null;
        if (payload?.experimental && typeof payload.experimental.diecastBoard === 'boolean') {
          setExperimental(payload.experimental);
        }
        router.refresh();
        return true;
      } catch {
        setExperimental(previous);
        setError('Could not save that setting. Please try again.');
        return false;
      } finally {
        setSaving(false);
      }
    },
    [accountSync, experimental, router]
  );

  const value = useMemo<ExperimentalContextValue>(
    () => ({ experimental, saving, error, setDiecastBoard }),
    [experimental, saving, error, setDiecastBoard]
  );

  return (
    <ExperimentalContext.Provider value={value}>
      {children}
    </ExperimentalContext.Provider>
  );
}
