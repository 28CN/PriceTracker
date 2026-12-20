export type BentoTrackCapacity = 3 | 4;

export type BentoCellLayout = {
  /** Number of tracks out of a 12-column Bento category grid (3, 4, 6, 8, 9, or 12). */
  span: number;
  /** Number of product-card columns inside this category's .product-grid (1..maxCols). */
  cardCols: number;
};

export type BentoCategoryLayout = {
  md: BentoCellLayout;
  lg: BentoCellLayout;
  compactHead: boolean;
};

const BENTO_GRID_TRACKS = 12;

/**
 * Packs ordered categories into rows of a 12-track CSS grid without changing DOM order.
 *
 * Categories with fewer items than `maxCols` share a row with neighbouring small categories
 * instead of stretching a mostly empty box across the whole page.
 * - Full rows (`rowNeed === maxCols`) divide all 12 tracks evenly by `maxCols`
 *   (3 tracks/card for 4-col wide desktop, 4 tracks/card for 3-col medium desktop).
 * - A 3-card row on a 4-col wide desktop (`[3]`, `[2, 1]`, `[1, 2]`, `[1, 1, 1]`)
 *   expands to 4 tracks/card (`12`, `8+4`, `4+8`, `4+4+4`) so all 3 cards fill the row
 *   cleanly with no trailing empty column.
 * - 1-card and 2-card partial rows keep the natural `12 / maxCols` track width so vertical
 *   Bento tiles stay proportional instead of stretching into overly wide banners.
 */
export function packBentoCategoryRows(
  productCounts: readonly number[],
  maxCols: BentoTrackCapacity
): BentoCellLayout[] {
  const result: BentoCellLayout[] = new Array(productCounts.length);
  const baseTracksPerCard = BENTO_GRID_TRACKS / maxCols;

  let rowStart = 0;
  while (rowStart < productCounts.length) {
    let rowNeed = 0;
    let rowEnd = rowStart;
    const rowNeeds: number[] = [];

    while (rowEnd < productCounts.length) {
      const count = productCounts[rowEnd];
      const need = Math.max(1, Math.min(Number.isFinite(count) ? Math.floor(count) : 1, maxCols));
      if (rowNeeds.length > 0 && rowNeed + need > maxCols) {
        break;
      }
      rowNeeds.push(need);
      rowNeed += need;
      rowEnd += 1;
    }

    const tracksPerCard =
      maxCols === 4 && rowNeed === 3 ? BENTO_GRID_TRACKS / 3 : baseTracksPerCard;

    for (let offset = 0; offset < rowNeeds.length; offset += 1) {
      const need = rowNeeds[offset];
      result[rowStart + offset] = {
        span: need * tracksPerCard,
        cardCols: need
      };
    }

    rowStart = rowEnd;
  }

  return result;
}

/**
 * Computes responsive Bento category spans for medium desktop (3-col) and wide desktop (4-col).
 */
export function computeBentoCategoryLayouts(
  productCounts: readonly number[]
): BentoCategoryLayout[] {
  const mdLayouts = packBentoCategoryRows(productCounts, 3);
  const lgLayouts = packBentoCategoryRows(productCounts, 4);

  return productCounts.map((_, index) => {
    const md = mdLayouts[index];
    const lg = lgLayouts[index];
    return {
      md,
      lg,
      compactHead: lg.cardCols === 1
    };
  });
}
