import { isLinkPaused, isShopPaused, type PausedShopEntry } from "./pausedShops";
import { retailerKey, shopDisplayName } from "./retailer";
import type { LinkView, ProductView } from "./types";
import { linkUnitPrice, unitKindFor, type UnitPrice } from "./unitPrice";

export type CompareBy = "price" | "unit";

export type GroupShop = { key: string; name: string; url: string };
export type ShopGroup = {
  key: string;
  name: string;
  shops: readonly GroupShop[];
};

const shop = (key: string, name: string, domain: string): GroupShop => ({
  key,
  name,
  url: `https://www.${domain}`,
});

/**
 * Shops that compete, compared only with each other. Shops we support but
 * that have no rival here (Bunnings, Amazon, eBay...) are not compared.
 */
export const SHOP_GROUPS: readonly ShopGroup[] = [
  {
    key: "supermarkets",
    name: "Supermarkets",
    shops: [
      shop("coles", "Coles", "coles.com.au"),
      shop("woolworths", "Woolworths", "woolworths.com.au"),
    ],
  },
  {
    key: "variety",
    name: "Variety",
    shops: [
      shop("kmart", "Kmart", "kmart.com.au"),
      shop("target", "Target", "target.com.au"),
      shop("bigw", "Big W", "bigw.com.au"),
    ],
  },
  {
    key: "toys",
    name: "Toy shops",
    shops: [
      shop("toymate", "Toymate", "toymate.com.au"),
      shop("toysrus", "Toys R Us", "toysrus.com.au"),
      shop("toyworld", "Toyworld", "toyworld.com.au"),
    ],
  },
  {
    key: "auto",
    name: "Auto",
    shops: [
      shop("supercheapauto", "Supercheap Auto", "supercheapauto.com.au"),
      shop("repco", "Repco", "repco.com.au"),
      shop("autobarn", "Autobarn", "autobarn.com.au"),
    ],
  },
  {
    key: "pharmacy",
    name: "Pharmacy",
    shops: [
      shop("chemistwarehouse", "Chemist Warehouse", "chemistwarehouse.com.au"),
      shop("priceline", "Priceline", "priceline.com.au"),
      shop("terrywhite", "Terry White", "terrywhitechemmart.com.au"),
    ],
  },
];

/** What one shop says about one product. */
export type ShopCell =
  | { kind: "not_tracked" }
  | {
      kind: "fresh";
      price: number;
      at: string | null;
      url: string;
      packSize: string | null;
      unitPrice: UnitPrice | null;
    }
  | {
      kind: "stale";
      price: number;
      at: string | null;
      url: string;
      packSize: string | null;
      unitPrice: UnitPrice | null;
    }
  | { kind: "unavailable"; url: string }
  | { kind: "no_price"; url: string };

const cents = (value: number) => Math.round(value * 100);
const unitKey = (value: number) => Math.round(value * 10_000);

function canCompareUnits(units: readonly (UnitPrice | null)[]): boolean {
  if (units.length === 0) return false;
  const first = units[0];
  if (!first) return false;
  const kind = unitKindFor(first);
  return units.every((unit) => unit !== null && unitKindFor(unit) === kind);
}

function timestamp(iso: string | null): number {
  const value = iso ? Date.parse(iso) : NaN;
  return Number.isNaN(value) ? 0 : value;
}

/** Best answer from one shop's links: cheapest fresh, else unavailable, else newest stale, else no price. */
export function shopCellFor(
  links: LinkView[],
  productName = "",
  compareBy: CompareBy = "price",
): ShopCell {
  const active = links.filter((link) => link.isActive);
  if (active.length === 0) return { kind: "not_tracked" };

  const freshLinks: LinkView[] = [];
  let stale: LinkView | null = null;
  let unavailable: LinkView | null = null;

  for (const link of active) {
    if (link.stockStatus === "unavailable" && !isLinkPaused(link)) {
      unavailable ??= link;
      continue;
    }
    if (link.latestPrice === null || !Number.isFinite(link.latestPrice))
      continue;
    if (!link.priceStale) {
      freshLinks.push(link);
    } else if (!stale || timestamp(link.latestAt) > timestamp(stale.latestAt)) {
      stale = link;
    }
  }

  if (freshLinks.length > 0) {
    const resolved = freshLinks.map((link) => ({
      link,
      unitPrice: linkUnitPrice(link, productName),
    }));
    const useUnit =
      compareBy === "unit" &&
      resolved.length > 1 &&
      canCompareUnits(resolved.map((entry) => entry.unitPrice));

    let best = resolved[0];
    for (let i = 1; i < resolved.length; i += 1) {
      const candidate = resolved[i];
      if (useUnit && candidate.unitPrice && best.unitPrice) {
        const candScore = unitKey(candidate.unitPrice.value);
        const bestScore = unitKey(best.unitPrice.value);
        if (
          candScore < bestScore ||
          (candScore === bestScore &&
            (candidate.link.latestPrice as number) <
              (best.link.latestPrice as number))
        ) {
          best = candidate;
        }
      } else if (
        (candidate.link.latestPrice as number) <
        (best.link.latestPrice as number)
      ) {
        best = candidate;
      }
    }

    return {
      kind: "fresh",
      price: best.link.latestPrice as number,
      at: best.link.latestAt,
      url: best.link.url,
      packSize: best.link.packSize?.trim() || null,
      unitPrice: best.unitPrice,
    };
  }
  if (unavailable) return { kind: "unavailable", url: unavailable.url };
  if (stale)
    return {
      kind: "stale",
      price: stale.latestPrice as number,
      at: stale.latestAt,
      url: stale.url,
      packSize: stale.packSize?.trim() || null,
      unitPrice: linkUnitPrice(stale, productName),
    };
  return { kind: "no_price", url: active[0].url };
}

export type GroupRow = {
  product: ProductView;
  /** One cell for every shop in the group. */
  cells: Record<string, ShopCell>;
  /** Shops in the group with a fresh, in-stock price. */
  freshCount: number;
  /** True when 2+ shops in the group have a fresh price, so it counts. */
  compared: boolean;
  /** True when unit price decided this row's ranking (all fresh shops share a unit kind). */
  comparedByUnit: boolean;
  /** Cheapest fresh shop when it is strictly cheaper than the rest; null on a tie. */
  cheapest: { shop: string; price: number } | null;
};

export type ShopStanding = GroupShop & {
  /** Compared items with a fresh price here. */
  compared: number;
  /** Compared items where this shop is the cheapest. */
  wins: number;
  /** What buying those items here costs above the cheapest shop for each. */
  extra: number;
};

export type GroupSummary = {
  group: ShopGroup;
  compareBy: CompareBy;
  /** Compared items first, then the rest; list order inside each. */
  rows: GroupRow[];
  /** Shops in the group with at least one tracked link. */
  shops: GroupShop[];
  /** Shops in the group with nothing tracked. */
  missingShops: GroupShop[];
  standings: ShopStanding[];
  comparedCount: number;
  /** Shop that is cheapest most often (ties: the smaller extra); null if none. */
  best: string | null;
  /** Compared items cheaper at another shop than at the best one. */
  elsewhere: {
    row: GroupRow;
    shop: string;
    price: number;
    /** Saving against the best shop; null when the best shop has no fresh price. */
    saving: number | null;
  }[];
};

const keyOf = (link: LinkView) =>
  retailerKey(link.retailer) ?? retailerKey(link.url);

export function groupRowFor(
  product: ProductView,
  group: ShopGroup,
  compareBy: CompareBy = "price",
): GroupRow | null {
  const byShop = new Map<string, LinkView[]>(
    group.shops.map(({ key }) => [key, []]),
  );
  for (const link of product.links) {
    const key = keyOf(link);
    if (key) byShop.get(key)?.push(link);
  }

  const cells: Record<string, ShopCell> = {};
  for (const { key } of group.shops)
    cells[key] = shopCellFor(byShop.get(key) ?? [], product.name, compareBy);
  if (Object.values(cells).every((cell) => cell.kind === "not_tracked"))
    return null;

  const fresh = group.shops.flatMap(({ key }) => {
    const cell = cells[key];
    return cell.kind === "fresh"
      ? [{ shop: key, price: cell.price, unitPrice: cell.unitPrice }]
      : [];
  });
  const compared = fresh.length >= 2;
  const comparedByUnit =
    compareBy === "unit" &&
    compared &&
    canCompareUnits(fresh.map((offer) => offer.unitPrice));

  let cheapest: GroupRow["cheapest"] = null;
  if (compared) {
    const score = (offer: (typeof fresh)[number]) =>
      comparedByUnit && offer.unitPrice
        ? unitKey(offer.unitPrice.value)
        : cents(offer.price);
    const low = Math.min(...fresh.map(score));
    const atLow = fresh.filter((offer) => score(offer) === low);
    if (atLow.length === 1)
      cheapest = { shop: atLow[0].shop, price: atLow[0].price };
  }

  return {
    product,
    cells,
    freshCount: fresh.length,
    compared,
    comparedByUnit,
    cheapest,
  };
}

export function summariseGroup(
  products: ProductView[],
  group: ShopGroup,
  compareBy: CompareBy = "price",
): GroupSummary {
  const rows = products
    .map((product) => groupRowFor(product, group, compareBy))
    .filter((row): row is GroupRow => row !== null);
  rows.sort((a, b) => Number(b.compared) - Number(a.compared));

  const tracked = new Set<string>();
  for (const row of rows)
    for (const { key } of group.shops)
      if (row.cells[key].kind !== "not_tracked") tracked.add(key);
  const shops = group.shops.filter(({ key }) => tracked.has(key));
  const missingShops = group.shops.filter(({ key }) => !tracked.has(key));

  const comparedRows = rows.filter((row) => row.compared);
  const standings: ShopStanding[] = shops.map((entry) => {
    let compared = 0;
    let wins = 0;
    let extra = 0;
    for (const row of comparedRows) {
      const cell = row.cells[entry.key];
      if (cell.kind !== "fresh") continue;
      compared += 1;
      if (row.cheapest?.shop === entry.key) wins += 1;
      if (row.comparedByUnit && cell.unitPrice) {
        const lowUnit = Math.min(
          ...Object.values(row.cells).flatMap((other) =>
            other.kind === "fresh" && other.unitPrice
              ? [other.unitPrice.value]
              : [],
          ),
        );
        if (unitKey(cell.unitPrice.value) > unitKey(lowUnit)) {
          extra += Math.round(
            cell.price * (1 - lowUnit / cell.unitPrice.value) * 100,
          );
        }
      } else {
        const low = Math.min(
          ...Object.values(row.cells).flatMap((other) =>
            other.kind === "fresh" ? [cents(other.price)] : [],
          ),
        );
        extra += cents(cell.price) - low;
      }
    }
    return { ...entry, compared, wins, extra: extra / 100 };
  });

  const ranked = standings
    .filter((standing) => standing.wins > 0)
    .toSorted(
      (a, b) =>
        b.wins - a.wins || a.extra / a.compared - b.extra / b.compared,
    );
  const best = ranked[0]?.key ?? null;

  const elsewhere: GroupSummary["elsewhere"] = [];
  if (best) {
    for (const row of comparedRows) {
      if (!row.cheapest || row.cheapest.shop === best) continue;
      const atBest = row.cells[best];
      const diffCents =
        atBest.kind === "fresh"
          ? cents(atBest.price) - cents(row.cheapest.price)
          : null;
      elsewhere.push({
        row,
        shop: row.cheapest.shop,
        price: row.cheapest.price,
        saving:
          diffCents === null
            ? null
            : row.comparedByUnit
              ? Math.max(0, diffCents) / 100
              : diffCents / 100,
      });
    }
    elsewhere.sort((a, b) => (b.saving ?? 0) - (a.saving ?? 0));
  }

  return {
    group,
    compareBy,
    rows,
    shops,
    missingShops,
    standings,
    comparedCount: comparedRows.length,
    best,
    elsewhere,
  };
}

/** Groups with at least one tracked item, and how many. */
export function groupsWithItems(
  products: ProductView[],
): { group: ShopGroup; count: number }[] {
  return SHOP_GROUPS.map((group) => ({
    group,
    count: products.filter((product) => groupRowFor(product, group) !== null)
      .length,
  })).filter((entry) => entry.count > 0);
}

/**
 * Standings worth displaying as summary tiles.
 * Never returns "0/0 cheapest": returns empty when there are no compared items,
 * and omits shops that have zero comparable prices.
 */
export function visibleStandings(summary: GroupSummary): ShopStanding[] {
  if (summary.comparedCount <= 0) return [];
  return summary.standings.filter((standing) => standing.compared > 0);
}

/** Separate missing rival shops into active shops vs paused shops. */
export function splitMissingShops(
  summary: GroupSummary,
  entries?: readonly PausedShopEntry[],
): { active: GroupShop[]; paused: GroupShop[] } {
  const active: GroupShop[] = [];
  const paused: GroupShop[] = [];
  for (const shopEntry of summary.missingShops) {
    if (isShopPaused(shopEntry.key, entries) || isShopPaused(shopEntry.name, entries)) {
      paused.push(shopEntry);
    } else {
      active.push(shopEntry);
    }
  }
  return { active, paused };
}

/** Distinct active shop display names the user tracks outside the given compare group. */
export function otherTrackedShops(
  products: readonly ProductView[],
  currentGroup: ShopGroup,
): string[] {
  const inGroup = new Set(currentGroup.shops.map((entry) => entry.key));
  const seen = new Set<string>();
  const names: string[] = [];
  for (const product of products) {
    for (const link of product.links) {
      if (!link.isActive) continue;
      const key = keyOf(link);
      if (key && inGroup.has(key)) continue;
      const display = shopDisplayName(link.retailer, link.url).trim();
      if (!display) continue;
      const norm = display.toLowerCase();
      if (!seen.has(norm)) {
        seen.add(norm);
        names.push(display);
      }
    }
  }
  return names.sort((a, b) => a.localeCompare(b));
}

/** Active rival examples for the Compare empty state (skips paused shops). */
export function compareEmptyStateText(
  products: readonly ProductView[],
  entries?: readonly PausedShopEntry[],
): string {
  const activePairs: string[] = [];
  for (const group of SHOP_GROUPS) {
    const active = group.shops.filter(
      (entry) => !isShopPaused(entry.key, entries) && !isShopPaused(entry.name, entries),
    );
    if (active.length >= 2) {
      activePairs.push(`${active[0].name} and ${active[1].name}`);
    }
    if (activePairs.length >= 2) break;
  }
  const examples =
    activePairs.length > 0 ? ` (like ${activePairs.join(", or ")})` : "";

  const trackedSet = new Set<string>();
  const trackedNames: string[] = [];
  for (const product of products) {
    for (const link of product.links) {
      if (!link.isActive) continue;
      const name = shopDisplayName(link.retailer, link.url).trim();
      if (!name) continue;
      const norm = name.toLowerCase();
      if (!trackedSet.has(norm)) {
        trackedSet.add(norm);
        trackedNames.push(name);
      }
    }
  }
  trackedNames.sort((a, b) => a.localeCompare(b));

  const base = `Track an item at two rival shops${examples} to compare them.`;
  if (trackedNames.length === 0) return base;
  return `You track ${trackedNames.join(", ")}. ${base}`;
}

/** The asked-for group when it has items, else the one with the most. */
export function pickGroup(
  available: { group: ShopGroup; count: number }[],
  requested: string | null | undefined,
): ShopGroup {
  const asked = available.find((entry) => entry.group.key === requested);
  if (asked) return asked.group;
  const most = available.toSorted((a, b) => b.count - a.count)[0];
  return most?.group ?? SHOP_GROUPS[0];
}

export const SMALL_STOP_LIMIT_CENTS = 200;

export type TripItem = {
  row: GroupRow;
  price: number;
};

export type TripStop = {
  shop: GroupShop;
  items: TripItem[];
  subtotal: number;
};

export type TripSmallStop = TripStop & {
  /** Saving against buying these items at summary.best. */
  saving: number;
};

export type TripSingleShop = {
  shop: GroupShop;
  /** Cost of buying every assigned item that this shop sells fresh, here. */
  cost: number;
  /** Extra cost on those items compared with the split plan. */
  extra: number;
  /** Assigned items this shop does not sell fresh. */
  missing: number;
};

export type TripPlan = {
  stops: TripStop[];
  total: number;
  unpriced: GroupRow[];
  singleShop: TripSingleShop | null;
  smallStops: TripSmallStop[];
};

export type StaleOffer = {
  shop: GroupShop;
  price: number;
  at: string | null;
};

/** Newest stale price across the group for a row with no fresh price, if any. */
export function newestStaleOffer(
  row: GroupRow,
  shops: readonly GroupShop[],
): StaleOffer | null {
  let newest: StaleOffer | null = null;
  for (const shop of shops) {
    const cell = row.cells[shop.key];
    if (cell?.kind !== "stale") continue;
    if (!newest || timestamp(cell.at) > timestamp(newest.at)) {
      newest = { shop, price: cell.price, at: cell.at };
    }
  }
  return newest;
}

/**
 * Split a group's items across shops for the lowest total (or lowest unit price when `compareBy === "unit"`).
 * Ties go to summary.best, then the shop already holding more items, then group order.
 */
export function planTrip(
  summary: GroupSummary,
  compareBy: CompareBy = summary.compareBy,
): TripPlan {
  const groupShops = summary.group.shops;
  const shopByKey = new Map(groupShops.map((entry) => [entry.key, entry]));
  const assigned = new Map<number, { shop: string; price: number }>();
  const counts = new Map<string, number>();
  const unpriced: GroupRow[] = [];
  const ties: { index: number; offers: { shop: string; price: number }[] }[] =
    [];

  const record = (index: number, shop: string, price: number) => {
    assigned.set(index, { shop, price });
    counts.set(shop, (counts.get(shop) ?? 0) + 1);
  };

  summary.rows.forEach((row, index) => {
    const fresh = groupShops.flatMap(({ key }) => {
      const cell = row.cells[key];
      return cell?.kind === "fresh"
        ? [{ shop: key, price: cell.price, unitPrice: cell.unitPrice }]
        : [];
    });
    if (fresh.length === 0) {
      unpriced.push(row);
      return;
    }

    const useUnit =
      compareBy === "unit" &&
      fresh.length >= 2 &&
      canCompareUnits(fresh.map((offer) => offer.unitPrice));
    const score = (offer: (typeof fresh)[number]) =>
      useUnit && offer.unitPrice
        ? unitKey(offer.unitPrice.value)
        : cents(offer.price);

    const low = Math.min(...fresh.map(score));
    const atLow = fresh
      .filter((offer) => score(offer) === low)
      .map(({ shop, price }) => ({ shop, price }));
    if (atLow.length === 1) {
      record(index, atLow[0].shop, atLow[0].price);
      return;
    }

    const atBest = summary.best
      ? atLow.find((offer) => offer.shop === summary.best)
      : undefined;
    if (atBest) {
      record(index, atBest.shop, atBest.price);
      return;
    }

    ties.push({ index, offers: atLow });
  });

  for (const { index, offers } of ties) {
    let winner = offers[0];
    let winnerCount = counts.get(winner.shop) ?? 0;
    for (let i = 1; i < offers.length; i += 1) {
      const candidate = offers[i];
      const candidateCount = counts.get(candidate.shop) ?? 0;
      if (candidateCount > winnerCount) {
        winner = candidate;
        winnerCount = candidateCount;
      }
    }
    record(index, winner.shop, winner.price);
  }

  const itemsByShop = new Map<string, TripItem[]>();
  const centsByShop = new Map<string, number>();
  summary.rows.forEach((row, index) => {
    const pick = assigned.get(index);
    if (!pick) return;
    const list = itemsByShop.get(pick.shop) ?? [];
    list.push({ row, price: pick.price });
    itemsByShop.set(pick.shop, list);
    centsByShop.set(
      pick.shop,
      (centsByShop.get(pick.shop) ?? 0) + cents(pick.price),
    );
  });

  const stops: TripStop[] = groupShops
    .filter(({ key }) => itemsByShop.has(key))
    .map((entry) => ({
      shop: entry,
      items: itemsByShop.get(entry.key) ?? [],
      subtotal: (centsByShop.get(entry.key) ?? 0) / 100,
    }))
    .sort((a, b) => cents(b.subtotal) - cents(a.subtotal));

  const totalCents = stops.reduce((sum, stop) => sum + cents(stop.subtotal), 0);

  let singleShop: TripSingleShop | null = null;
  const bestShop = summary.best ? shopByKey.get(summary.best) ?? null : null;
  if (bestShop && stops.length > 0) {
    let costCents = 0;
    let extraCents = 0;
    let missing = 0;
    for (const stop of stops) {
      for (const item of stop.items) {
        const atBest = item.row.cells[bestShop.key];
        if (atBest?.kind === "fresh") {
          costCents += cents(atBest.price);
          extraCents += cents(atBest.price) - cents(item.price);
        } else {
          missing += 1;
        }
      }
    }
    singleShop = {
      shop: bestShop,
      cost: costCents / 100,
      extra: extraCents / 100,
      missing,
    };
  }

  const smallStops: TripSmallStop[] = [];
  if (bestShop) {
    for (const stop of stops) {
      if (stop.shop.key === bestShop.key) continue;
      let savingCents = 0;
      let allAtBest = true;
      for (const item of stop.items) {
        const atBest = item.row.cells[bestShop.key];
        if (atBest?.kind !== "fresh") {
          allAtBest = false;
          break;
        }
        savingCents += cents(atBest.price) - cents(item.price);
      }
      if (allAtBest && savingCents >= 0 && savingCents < SMALL_STOP_LIMIT_CENTS) {
        smallStops.push({ ...stop, saving: savingCents / 100 });
      }
    }
  }

  return {
    stops,
    total: totalCents / 100,
    unpriced,
    singleShop,
    smallStops,
  };
}
