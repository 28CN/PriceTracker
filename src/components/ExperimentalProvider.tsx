'use client';

import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';

import {
  DEFAULT_EXPERIMENTAL_FEATURES,
  parseExperimentalPreferences,
  type ExperimentalFeatureKey,
  type ExperimentalFeatures
} from '@/lib/experimental';

type ExperimentalContextValue = {
  experimental: ExperimentalFeatures;
  saving: boolean;
  savingKey: ExperimentalFeatureKey | null;
  error: string | null;
  setFeature: (key: ExperimentalFeatureKey, enabled: boolean) => Promise<boolean>;
  setDiecastBoard: (enabled: boolean) => Promise<boolean>;
};

const DEFAULT_VALUE: ExperimentalContextValue = {
  experimental: { ...DEFAULT_EXPERIMENTAL_FEATURES },
  saving: false,
  savingKey: null,
  error: null,
  setFeature: async () => false,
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
  const [savingKey, setSavingKey] = useState<ExperimentalFeatureKey | null>(null);
  const [error, setError] = useState<string | null>(null);
  const stateRef = useRef<ExperimentalFeatures>(initialExperimental);
  stateRef.current = experimental;

  const setFeature = useCallback(
    async (key: ExperimentalFeatureKey, enabled: boolean): Promise<boolean> => {
      if (!accountSync) return false;
      const previousValue = stateRef.current[key];
      setExperimental((current) => ({ ...current, [key]: enabled }));
      setSavingKey(key);
      setError(null);
      try {
        const res = await fetch('/api/preferences/experimental', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ [key]: enabled })
        });
        if (!res.ok) {
          setExperimental((current) => ({ ...current, [key]: previousValue }));
          setError('Could not save that setting. Please try again.');
          return false;
        }
        const payload = (await res.json().catch(() => null)) as {
          experimental?: unknown;
        } | null;
        if (payload?.experimental) {
          setExperimental(parseExperimentalPreferences(payload.experimental));
        }
        router.refresh();
        return true;
      } catch {
        setExperimental((current) => ({ ...current, [key]: previousValue }));
        setError('Could not save that setting. Please try again.');
        return false;
      } finally {
        setSavingKey((current) => (current === key ? null : current));
      }
    },
    [accountSync, router]
  );

  const setDiecastBoard = useCallback(
    (enabled: boolean) => setFeature('diecastBoard', enabled),
    [setFeature]
  );

  const saving = savingKey !== null;

  const value = useMemo<ExperimentalContextValue>(
    () => ({ experimental, saving, savingKey, error, setFeature, setDiecastBoard }),
    [experimental, saving, savingKey, error, setFeature, setDiecastBoard]
  );

  return (
    <ExperimentalContext.Provider value={value}>
      {children}
    </ExperimentalContext.Provider>
  );
}
