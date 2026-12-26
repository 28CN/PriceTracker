import Link from 'next/link';

import DisplayMoney from '@/components/DisplayMoney';
import InfoTip from '@/components/InfoTip';
import PipArt from '@/components/PipArt';
import type {
  CollectionProgressGroup,
  CollectionProgressSummary
} from '@/lib/collectionProgress';
import { formatLastSeen } from '@/lib/format';

import styles from './CollectionProgress.module.css';

const VISIBLE_GROUPS = 6;

function ProgressGroupRow({ group }: { group: CollectionProgressGroup }) {
  return (
    <li className={styles.groupRow}>
      <div className={styles.groupHead}>
        <div className={styles.groupTitle}>
          <span className={styles.groupBrand}>{group.brand}</span>
          {group.caseLabel ? <span className={styles.caseTag}>{group.caseLabel}</span> : null}
        </div>
        <div className={styles.groupStats}>
          <span className={styles.groupRatio}>
            {group.foundCount}/{group.totalCount} found
          </span>
          {group.complete ? (
            <span className={`${styles.pill} ${styles.pillSuccess}`}>Complete</span>
          ) : (
            <span className={styles.groupMissing}>{group.missingCount} missing</span>
          )}
          {group.missingBelowGoalCount > 0 ? (
            <span className={`${styles.pill} ${styles.pillSuccess}`}>
              {group.missingBelowGoalCount} below Goal
            </span>
          ) : null}
          {!group.complete && group.pricedMissingCount > 0 && group.missingCost > 0 ? (
            <span className={styles.groupCost}>
              <DisplayMoney value={group.missingCost} /> left
            </span>
          ) : null}
        </div>
      </div>

      <div className={styles.trackSmall} aria-hidden="true">
        <span
          className={`${styles.fill} ${group.complete ? styles.fillComplete : ''}`.trim()}
          style={{ width: `${group.pctFound}%` }}
        />
      </div>
    </li>
  );
}

export default function CollectionProgress({
  progress
}: {
  progress: CollectionProgressSummary | null;
}) {
  if (!progress) return null;

  const visibleGroups = progress.showBreakdown
    ? progress.groups.slice(0, VISIBLE_GROUPS)
    : [];
  const hiddenGroups = progress.showBreakdown
    ? progress.groups.slice(VISIBLE_GROUPS)
    : [];
  const latestLabel = progress.latestUpdatedAt ? formatLastSeen(progress.latestUpdatedAt) : '';
  const belowGoalHref = progress.firstBelowGoalProductId
    ? `/#p-${progress.firstBelowGoalProductId}`
    : '#wanted';

  return (
    <section
      className={`glass-surface ${styles.card}`}
      aria-labelledby="collection-progress-heading"
    >
      <div className={styles.top}>
        <div className={styles.main}>
          <div className={styles.eyebrowRow}>
            <h2 id="collection-progress-heading" className={styles.heading}>
              Found &amp; missing
            </h2>
            <InfoTip label="About collection progress">
              Counts distinct items marked Owned (found) and Wanted (missing), grouped by brand and
              case or wave. Open any item on your list to update its status.
            </InfoTip>
          </div>

          <div className={styles.headlineRow}>
            <strong className={styles.headline}>{progress.headline}</strong>
            <span className={styles.pct}>{progress.pctFound}%</span>
          </div>

          <div
            className={styles.track}
            role="progressbar"
            aria-label="Collection items found"
            aria-valuenow={progress.pctFound}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <span
              className={`${styles.fill} ${progress.missingCount === 0 ? styles.fillComplete : ''}`.trim()}
              style={{ width: `${progress.pctFound}%` }}
            />
          </div>

          <div className={styles.metaRow}>
            {progress.missingCount > 0 ? (
              <a href="#wanted" className={styles.metaLink}>
                {progress.missingCount} missing
              </a>
            ) : (
              <span className={`${styles.pill} ${styles.pillSuccess}`}>Set complete</span>
            )}

            {progress.missingBelowGoalCount > 0 ? (
              <Link
                href={belowGoalHref}
                className={`${styles.pillLink} ${styles.pillSuccess}`}
              >
                {progress.missingBelowGoalCount} missing below Goal
              </Link>
            ) : null}

            {progress.updatedThisWeekCount > 0 ? (
              <span className={styles.metaMuted}>
                {progress.updatedThisWeekCount} updated this week
              </span>
            ) : latestLabel && progress.latestUpdatedAt ? (
              <span className={styles.metaMuted}>
                Updated <time dateTime={progress.latestUpdatedAt}>{latestLabel}</time>
              </span>
            ) : null}
          </div>
        </div>

        <div className={styles.artWrap} aria-hidden="true">
          <PipArt scene="pip-collector-car" height={86} className={styles.art} />
        </div>
      </div>

      {visibleGroups.length > 0 ? (
        <div className={styles.breakdown}>
          <ul className={styles.groupList}>
            {visibleGroups.map((group) => (
              <ProgressGroupRow key={group.key} group={group} />
            ))}
          </ul>

          {hiddenGroups.length > 0 ? (
            <details className={styles.more}>
              <summary className={styles.moreSummary}>
                Show {hiddenGroups.length} more {hiddenGroups.length === 1 ? 'set' : 'sets'}
              </summary>
              <ul className={`${styles.groupList} ${styles.moreList}`}>
                {hiddenGroups.map((group) => (
                  <ProgressGroupRow key={group.key} group={group} />
                ))}
              </ul>
            </details>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
