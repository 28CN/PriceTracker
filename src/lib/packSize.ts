export const SMALLER_PACK_MAX_DAYS = 180;
const DAY_MS = 86_400_000;
const MAX_AGE_MS = SMALLER_PACK_MAX_DAYS * DAY_MS;

export type SmallerPackLink = {
  pack_size: string | null;
  previous_pack_size: string | null;
  pack_size_changed_at: string | null;
};

export type SmallerPackViewFields = {
  packSize?: string | null;
  previousPackSize?: string | null;
  packSizeChangedAt?: string | null;
};

export type SmallerPackInfo = {
  was: string;
  now: string;
  since: string;
};

const sydneyDayMonthFormatter = new Intl.DateTimeFormat('en-AU', {
  day: 'numeric',
  month: 'short',
  timeZone: 'Australia/Sydney'
});

/**
 * Returns shrinkflation details only when both pack sizes exist and the change
 * was recorded within the last 180 days.
 */
export function smallerPack(
  link: SmallerPackLink,
  now: number = Date.now()
): SmallerPackInfo | null {
  const current = link.pack_size?.trim() ?? '';
  const previous = link.previous_pack_size?.trim() ?? '';
  const changedAt = link.pack_size_changed_at?.trim() ?? '';
  if (!current || !previous || !changedAt) return null;

  const changedMs = Date.parse(changedAt);
  if (Number.isNaN(changedMs) || !Number.isFinite(now)) return null;
  if (now - changedMs > MAX_AGE_MS) return null;

  return {
    was: previous,
    now: current,
    since: changedAt
  };
}

export function smallerPackForView(
  link: SmallerPackViewFields,
  now: number = Date.now()
): SmallerPackInfo | null {
  return smallerPack(
    {
      pack_size: link.packSize ?? null,
      previous_pack_size: link.previousPackSize ?? null,
      pack_size_changed_at: link.packSizeChangedAt ?? null
    },
    now
  );
}

export function productSmallerPack(
  links: SmallerPackViewFields[],
  now: number = Date.now()
): SmallerPackInfo | null {
  for (const link of links) {
    const info = smallerPackForView(link, now);
    if (info) return info;
  }
  return null;
}

export function formatPackChangeDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return sydneyDayMonthFormatter.format(date);
}

export function formatSmallerPackTip(info: SmallerPackInfo): string {
  const dateLabel = formatPackChangeDate(info.since);
  return dateLabel
    ? `Was ${info.was}, now ${info.now} (since ${dateLabel}).`
    : `Was ${info.was}, now ${info.now}.`;
}
