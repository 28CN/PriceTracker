'use client';

import InfoTip from '@/components/InfoTip';
import styles from '@/components/PausedPriceNote.module.css';
import {
  PAUSED_PRICE_LABEL,
  PAUSED_PRICE_TIP_LABEL,
  isShopPaused,
  pausedShopTip
} from '@/lib/pausedShops';

export default function PausedPriceNote({
  retailerOrUrl,
  retailer
}: {
  retailerOrUrl?: string | null;
  retailer?: string | null;
}) {
  const ref = isShopPaused(retailerOrUrl) ? retailerOrUrl : (retailer ?? retailerOrUrl);
  return (
    <span className={styles.note}>
      <span>{PAUSED_PRICE_LABEL}</span>
      <InfoTip label={PAUSED_PRICE_TIP_LABEL}>{pausedShopTip(ref)}</InfoTip>
    </span>
  );
}
