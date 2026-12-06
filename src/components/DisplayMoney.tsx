'use client';

import { useCurrency } from './CurrencyProvider';

export default function DisplayMoney({
  value
}: {
  value: number | string | null | undefined;
}) {
  const { formatPrice } = useCurrency();
  return <>{formatPrice(value)}</>;
}
