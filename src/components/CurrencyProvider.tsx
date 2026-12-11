'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from 'react';

import {
  CURRENCY_STORAGE_KEY,
  formatDisplayMoney,
  isDisplayCurrency,
  isValidAudCnyRate,
  type DisplayCurrency,
  type FxRate
} from '@/lib/fxFormat';
import { formatUnitPrice as formatDisplayUnitPrice, type UnitPrice } from '@/lib/unitPrice';

type CurrencyContextValue = {
  currency: DisplayCurrency;
  fxRate: FxRate | null;
  canUseRmb: boolean;
  setCurrency: (next: DisplayCurrency) => void;
  toggleCurrency: () => void;
  formatPrice: (value: number | string | null | undefined) => string;
  formatUnitPrice: (unit: UnitPrice) => string;
};

const defaultContext: CurrencyContextValue = {
  currency: 'AUD',
  fxRate: null,
  canUseRmb: false,
  setCurrency: () => {},
  toggleCurrency: () => {},
  formatPrice: (value) => formatDisplayMoney(value, 'AUD', null),
  formatUnitPrice: (unit) => formatDisplayUnitPrice(unit, 'AUD', null)
};

const CurrencyContext = createContext<CurrencyContextValue>(defaultContext);

function persistLocalCurrency(currency: DisplayCurrency) {
  try {
    window.localStorage.setItem(CURRENCY_STORAGE_KEY, currency);
  } catch {
    // Ignore storage restrictions.
  }
}

function readLocalCurrency(): DisplayCurrency | null {
  try {
    const raw = window.localStorage.getItem(CURRENCY_STORAGE_KEY);
    return isDisplayCurrency(raw) ? raw : null;
  } catch {
    return null;
  }
}

function saveCurrencyToAccount(currency: DisplayCurrency) {
  void fetch('/api/preferences/currency', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ currency }),
    keepalive: true
  }).catch(() => {
    // Ignore sync failures; localStorage already holds the choice.
  });
}

export default function CurrencyProvider({
  initialCurrency,
  fxRate,
  accountSync = false,
  children
}: {
  initialCurrency: DisplayCurrency | null;
  fxRate: FxRate | null;
  accountSync?: boolean;
  children: ReactNode;
}) {
  const canUseRmb = Boolean(fxRate && isValidAudCnyRate(fxRate.rate));
  const [selected, setSelected] = useState<DisplayCurrency>(() =>
    canUseRmb && initialCurrency ? initialCurrency : 'AUD'
  );

  useEffect(() => {
    if (initialCurrency) {
      persistLocalCurrency(initialCurrency);
      return;
    }
    if (!canUseRmb) return;
    const saved = readLocalCurrency();
    if (saved && saved !== 'AUD') {
      setSelected(saved);
    }
  }, [initialCurrency, canUseRmb]);

  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.key !== CURRENCY_STORAGE_KEY) return;
      const next = isDisplayCurrency(event.newValue) ? event.newValue : 'AUD';
      setSelected(next);
    }
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const setCurrency = useCallback(
    (next: DisplayCurrency) => {
      if (next === 'RMB' && !canUseRmb) return;
      setSelected(next);
      persistLocalCurrency(next);
      if (accountSync) {
        saveCurrencyToAccount(next);
      }
    },
    [accountSync, canUseRmb]
  );

  const currency: DisplayCurrency = canUseRmb ? selected : 'AUD';

  const toggleCurrency = useCallback(() => {
    setCurrency(currency === 'RMB' ? 'AUD' : 'RMB');
  }, [currency, setCurrency]);

  const formatPrice = useCallback(
    (value: number | string | null | undefined) =>
      formatDisplayMoney(value, currency, fxRate?.rate ?? null),
    [currency, fxRate]
  );

  const formatUnitPrice = useCallback(
    (unit: UnitPrice) => formatDisplayUnitPrice(unit, currency, fxRate?.rate ?? null),
    [currency, fxRate]
  );

  const value = useMemo<CurrencyContextValue>(
    () => ({
      currency,
      fxRate,
      canUseRmb,
      setCurrency,
      toggleCurrency,
      formatPrice,
      formatUnitPrice
    }),
    [currency, fxRate, canUseRmb, setCurrency, toggleCurrency, formatPrice, formatUnitPrice]
  );

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}

export function useCurrency(): CurrencyContextValue {
  return useContext(CurrencyContext);
}
