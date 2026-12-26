'use client';

import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { useMemo } from 'react';

import InfoTip from '@/components/InfoTip';
import type { OverviewResponse } from '@/lib/overview';
import type { ProductView } from '@/lib/types';
import { buildWeeklySummary, type WeeklyChangeFact } from '@/lib/weeklySummary';

import styles from './WeeklyChangeSummary.module.css';

function toneClass(tone: WeeklyChangeFact['tone']): string {
  if (tone === 'success') return styles.toneSuccess;
  if (tone === 'brand') return styles.toneBrand;
  if (tone === 'warn') return styles.toneWarn;
  return '';
}

export default function WeeklyChangeSummary({
  overview,
  status,
  products,
  onOpenBelowGoal,
  onNavigateProduct
}: {
  overview: OverviewResponse | null;
  status: 'loading' | 'ready' | 'error';
  products: readonly ProductView[];
  onOpenBelowGoal: () => void;
  onNavigateProduct?: (productId: string) => void;
}) {
  const summary = useMemo(
    () => buildWeeklySummary({ overview, status, products }),
    [overview, status, products]
  );

  if (!summary) return null;

  if (summary.kind === 'loading') {
    return (
      <div className={styles.wrap} role="status" aria-busy="true" aria-label="Loading weekly summary">
        <span className={styles.skeleton} aria-hidden="true" />
      </div>
    );
  }

  return (
    <div className={styles.wrap} aria-label="What changed this week">
      <div className={styles.main}>
        <span className={styles.lead}>
          <span>This week</span>
          <InfoTip label="About weekly summary">
            Compares this week&apos;s lowest prices with last week. Prices refresh Mondays and Thursdays.
          </InfoTip>
        </span>

        {summary.hasChanges ? (
          <>
            <ul className={styles.facts}>
              {summary.facts.map((fact) => {
                const className = `${styles.factLink} ${toneClass(fact.tone)}`.trim();

                if (fact.kind === 'newly-below-goal' || fact.kind === 'below-goal') {
                  return (
                    <li key={fact.kind}>
                      <button
                        type="button"
                        className={className}
                        onClick={onOpenBelowGoal}
                        aria-haspopup="dialog"
                      >
                        {fact.label}
                      </button>
                    </li>
                  );
                }

                if (fact.kind === 'drops' && summary.topDrop) {
                  const targetId = summary.topDrop.productId;
                  return (
                    <li key={fact.kind}>
                      <a
                        href={`#p-${targetId}`}
                        className={className}
                        onClick={() => onNavigateProduct?.(targetId)}
                      >
                        {fact.label}
                      </a>
                    </li>
                  );
                }

                const href =
                  fact.kind === 'drops'
                    ? '/activity?kind=drop'
                    : fact.kind === 'finds'
                      ? '/activity?kind=find'
                      : '/watch';

                return (
                  <li key={fact.kind}>
                    <Link href={href} className={className}>
                      {fact.label}
                    </Link>
                  </li>
                );
              })}
            </ul>

            {summary.topDrop ? (
              <a
                href={`#p-${summary.topDrop.productId}`}
                className={styles.topDrop}
                onClick={() => onNavigateProduct?.(summary.topDrop!.productId)}
              >
                <span className={styles.topDropLabel}>Top drop:</span>
                <span className={styles.topDropName}>{summary.topDrop.name}</span>
                {summary.topDrop.pctDrop > 0 ? (
                  <span className={styles.topDropPct}>−{summary.topDrop.pctDrop}%</span>
                ) : null}
              </a>
            ) : null}
          </>
        ) : (
          <span className={styles.quietText}>
            <span>{summary.belowGoalCount > 0 ? 'Steady week' : 'No price drops yet'}</span>
            {summary.facts.map((fact) => (
              <button
                key={fact.kind}
                type="button"
                className={`${styles.factLink} ${toneClass(fact.tone)}`.trim()}
                onClick={onOpenBelowGoal}
                aria-haspopup="dialog"
              >
                {fact.label}
              </button>
            ))}
            {summary.latestCheckedLabel && summary.latestCheckedAt ? (
              <span className={styles.checkedDate}>
                · Checked <time dateTime={summary.latestCheckedAt}>{summary.latestCheckedLabel}</time>
              </span>
            ) : null}
          </span>
        )}
      </div>

      <Link className={styles.activityLink} href="/activity">
        <span>Activity</span>
        <ArrowRight size={14} aria-hidden="true" />
      </Link>
    </div>
  );
}
