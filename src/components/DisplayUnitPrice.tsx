'use client';

import type { UnitPrice } from '@/lib/unitPrice';

import { useCurrency } from './CurrencyProvider';

export default function DisplayUnitPrice({ unit }: { unit: UnitPrice }) {
  const { formatUnitPrice } = useCurrency();
  return <>{formatUnitPrice(unit)}</>;
}
