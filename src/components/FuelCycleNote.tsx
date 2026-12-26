'use client';

import { CalendarClock } from 'lucide-react';
import { useMemo } from 'react';

import InfoTip from '@/components/InfoTip';
import type { FuelTypeId } from '@/lib/fuel';
import { buildFuelCycleCue, type FuelHistoryDay } from '@/lib/fuelCycle';

import styles from './FuelCycleNote.module.css';

function phaseClass(phase: 'cheap' | 'easing' | 'high' | 'steady'): string {
  if (phase === 'cheap') return styles.phaseCheap;
  if (phase === 'high') return styles.phaseHigh;
  if (phase === 'easing') return styles.phaseEasing;
  return '';
}

export default function FuelCycleNote({
  history,
  fuelType,
  todayDay,
  todayBestCpl
}: {
  history: readonly FuelHistoryDay[];
  fuelType: FuelTypeId;
  todayDay: string;
  todayBestCpl: number | null;
}) {
  const cue = useMemo(
    () => buildFuelCycleCue({ history, fuelType, todayDay, todayBestCpl }),
    [history, fuelType, todayDay, todayBestCpl]
  );

  if (!cue) return null;

  return (
    <section
      className={`glass-surface ${styles.card} ${phaseClass(cue.phase)}`.trim()}
      aria-label="Perth fuel cycle note"
    >
      <div className={styles.copy}>
        <div className={styles.head}>
          <span className={styles.icon} aria-hidden="true">
            <CalendarClock size={15} />
          </span>
          <strong className={styles.title}>{cue.headline}</strong>
          <InfoTip label="About Perth fuel cycle">
            Based on the last {cue.dayCount} days of WA FuelWatch Perth prices. Tomorrow&apos;s
            locked prices publish after 2:30 PM AWST.
          </InfoTip>
        </div>
        <p className={styles.summary}>{cue.summary}</p>
        <p className={styles.cue}>{cue.revisitCue}</p>
      </div>

      <div
        className={styles.bars}
        aria-hidden="true"
        title={`Last ${cue.dayCount} days: ${cue.lowCpl.toFixed(1)}¢ to ${cue.highCpl.toFixed(1)}¢/L`}
      >
        {cue.bars.map((bar) => {
          const tone = bar.isToday
            ? styles.barToday
            : bar.isLow
              ? styles.barLow
              : bar.isHigh
                ? styles.barHigh
                : '';
          return (
            <span key={bar.day} className={styles.barCol}>
              <span
                className={`${styles.bar} ${tone}`.trim()}
                style={{ height: `${bar.heightPct}%` }}
              />
            </span>
          );
        })}
      </div>
    </section>
  );
}
