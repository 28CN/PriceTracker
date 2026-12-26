import type { Metadata } from "next";
import Link from "next/link";

import DisplayMoney from "@/components/DisplayMoney";
import DisplayUnitPrice from "@/components/DisplayUnitPrice";
import InfoTip from "@/components/InfoTip";
import PausedPriceNote from "@/components/PausedPriceNote";
import PipArt from "@/components/PipArt";
import ProductVisual from "@/components/ProductVisual";
import RetailerLogo from "@/components/RetailerLogo";
import TripPlan from "@/components/TripPlan";
import { requireViewer } from "@/lib/auth";
import { returnPathWithParams } from "@/lib/authValidation";
import {
  compareEmptyStateText,
  groupsWithItems,
  otherTrackedShops,
  pickGroup,
  planTrip,
  splitMissingShops,
  summariseGroup,
  visibleStandings,
  type CompareBy,
  type GroupRow,
  type GroupShop,
  type GroupSummary,
  type ShopCell,
} from "@/lib/basket";
import { formatLastSeen } from "@/lib/format";
import { isShopPaused } from "@/lib/pausedShops";
import { productThumb } from "@/lib/productImage";
import { loadPurchases, type Purchase } from "@/lib/purchases";
import { fetchProducts } from "@/lib/queries";
import { restockSuggestions } from "@/lib/restock";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { suggestTripProductIds, type TripRun, type TripSuggestions } from "@/lib/tripRun";
import { loadActiveTripRuns } from "@/lib/tripRunData";
import type { ProductView } from "@/lib/types";
import { loadWatch } from "@/lib/watchData";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

export const metadata: Metadata = {
  title: "Compare shops · PriceTracker",
  robots: { index: false, follow: false },
};

type SearchParams = Promise<{
  group?: string | string[];
  view?: string | string[];
  by?: string | string[];
}>;

type CompareView = "prices" | "trip";

function compareHref(groupKey: string, view: CompareView, by: CompareBy): string {
  const query = new URLSearchParams({ group: groupKey });
  if (view === "trip") query.set("view", "trip");
  if (by === "unit") query.set("by", "unit");
  return `/compare?${query.toString()}`;
}

function ShopLogo({ shop }: { shop: GroupShop }) {
  return <RetailerLogo retailer={shop.name} url={shop.url} />;
}

function PriceCell({ cell, row, shop }: { cell: ShopCell; row: GroupRow; shop: string }) {
  const paused = isShopPaused(shop);
  if (cell.kind === "not_tracked") {
    return (
      <td className="compare-cell is-missing">
        <span aria-hidden="true">–</span>
        <span className="sr-only">Not tracked</span>
      </td>
    );
  }
  if (cell.kind === "unavailable") {
    return <td className="compare-cell is-missing">{paused ? "No price yet" : "Out of stock"}</td>;
  }
  if (cell.kind === "no_price") {
    return <td className="compare-cell is-missing">No price yet</td>;
  }
  if (cell.kind === "stale") {
    const seen = formatLastSeen(cell.at);
    return (
      <td className="compare-cell is-stale">
        <span className="compare-price"><DisplayMoney value={cell.price} /></span>
        {cell.packSize || cell.unitPrice ? (
          <small className="compare-unit">
            {cell.packSize ? <span className="compare-pack">{cell.packSize}</span> : null}
            {cell.packSize && cell.unitPrice ? " · " : null}
            {cell.unitPrice ? <DisplayUnitPrice unit={cell.unitPrice} /> : null}
          </small>
        ) : null}
        {paused ? (
          <PausedPriceNote retailerOrUrl={shop} />
        ) : seen && cell.at ? (
          <small>
            Last seen <time dateTime={cell.at}>{seen}</time>
          </small>
        ) : null}
      </td>
    );
  }

  const cheapest = row.cheapest?.shop === shop;
  const unitWin = cheapest && row.comparedByUnit;
  const unit = cell.unitPrice;
  return (
    <td className={`compare-cell${cheapest ? " is-cheapest" : ""}${unitWin ? " is-unit-win" : ""}`}>
      <span className="compare-price">
        <DisplayMoney value={cell.price} />
        {cheapest ? <span className="sr-only">{unitWin ? " (cheapest per unit)" : " (cheapest)"}</span> : null}
      </span>
      {cell.packSize || unit ? (
        <small className="compare-unit">
          {cell.packSize ? <span className="compare-pack">{cell.packSize}</span> : null}
          {cell.packSize && unit ? " · " : null}
          {unit ? <DisplayUnitPrice unit={unit} /> : null}
        </small>
      ) : null}
      {paused ? <PausedPriceNote retailerOrUrl={shop} /> : null}
    </td>
  );
}

function ItemName({ product }: { product: ProductView }) {
  return (
    <Link className="compare-item" href={`/#p-${product.id}`}>
      <ProductVisual source={productThumb(product)} name={product.name} category={product.categoryName} />
      <span>{product.name}</span>
    </Link>
  );
}

function Rows({ rows, shops }: { rows: GroupRow[]; shops: GroupShop[] }) {
  return (
    <>
      {rows.map((row) => (
        <tr key={row.product.id}>
          <th scope="row">
            <ItemName product={row.product} />
          </th>
          {shops.map(({ key }) => (
            <PriceCell key={key} cell={row.cells[key]} row={row} shop={key} />
          ))}
        </tr>
      ))}
    </>
  );
}

function Verdict({ summary }: { summary: GroupSummary }) {
  const best = summary.shops.find((entry) => entry.key === summary.best);
  if (summary.comparedCount === 0) {
    return <p className="compare-verdict">Not enough fresh prices at two shops to compare yet.</p>;
  }
  if (!best) {
    return <p className="compare-verdict">No clear winner: same prices so far.</p>;
  }
  const saving = summary.elsewhere.reduce((sum, entry) => sum + Math.round((entry.saving ?? 0) * 100), 0) / 100;
  const byUnit = summary.compareBy === "unit";
  const showSaving = saving > 0 && (!byUnit || summary.elsewhere.every((entry) => entry.saving === null || entry.saving > 0));
  return (
    <p className="compare-verdict">
      <span className="compare-verdict-shop">
        <ShopLogo shop={best} />
        <b>{best.name}</b>
      </span>{" "}
      {byUnit ? "is usually cheapest per unit for your list." : "is usually cheapest for your list."}
      {summary.elsewhere.length > 0 ? (
        <>
          {" "}
          {showSaving ? (
            <>
              Buy {summary.elsewhere.length} {summary.elsewhere.length === 1 ? "item" : "items"} elsewhere to save{" "}
              <b><DisplayMoney value={saving} /></b>.
            </>
          ) : (
            <>
              {summary.elsewhere.length}{" "}
              {summary.elsewhere.length === 1 ? "item is" : "items are"}{" "}
              {byUnit ? "cheaper per unit elsewhere." : "cheaper elsewhere."}
            </>
          )}
        </>
      ) : null}
    </p>
  );
}

export default async function ComparePage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const viewer = await requireViewer(returnPathWithParams("/compare", params, ["group", "view", "by"]));
  const supabase = await createServerSupabaseClient();
  const requested = Array.isArray(params.group) ? params.group[0] : params.group;
  const rawView = Array.isArray(params.view) ? params.view[0] : params.view;
  const rawBy = Array.isArray(params.by) ? params.by[0] : params.by;
  const view: CompareView = rawView === "trip" ? "trip" : "prices";
  const compareBy: CompareBy = rawBy === "unit" ? "unit" : "price";

  let products: ProductView[] = [];
  let loadError: string | null = null;
  let buyNowProductIds = new Set<string>();
  let purchases: Purchase[] = [];
  let activeRuns: TripRun[] = [];
  let hasPartnerLink = false;

  if (view === "trip" && !viewer.isDemo) {
    const [watchOutcome, loadedPurchases, loadedRuns, shareLinkResult] = await Promise.all([
      loadWatch(supabase, viewer.id)
        .then((watch) => ({ ok: true as const, watch }))
        .catch(() => ({ ok: false as const, watch: null })),
      loadPurchases(supabase, viewer.id),
      loadActiveTripRuns(supabase, viewer.id),
      supabase
        .from("share_links")
        .select("id")
        .eq("owner_id", viewer.id)
        .is("revoked_at", null)
        .maybeSingle()
    ]);

    if (watchOutcome.ok && watchOutcome.watch) {
      products = watchOutcome.watch.products;
      buyNowProductIds = new Set(watchOutcome.watch.sections.buyNow.map((item) => item.id));
    } else {
      try {
        products = await fetchProducts(supabase, viewer.id, { includeCheckStates: false });
      } catch (error) {
        console.error("[compare] load failed:", error instanceof Error ? error.message : error);
        loadError = "Could not load your list right now. Try again.";
      }
    }
    purchases = loadedPurchases;
    activeRuns = loadedRuns;
    hasPartnerLink = !shareLinkResult.error && Boolean(shareLinkResult.data);
  } else {
    try {
      products = await fetchProducts(supabase, viewer.id, { includeCheckStates: false });
    } catch (error) {
      console.error("[compare] load failed:", error instanceof Error ? error.message : error);
      loadError = "Could not load your list right now. Try again.";
    }
  }

  const available = groupsWithItems(products);
  const group = pickGroup(available, requested);
  const summary = summariseGroup(products, group, compareBy);
  const tiles = visibleStandings(summary);
  const missing = splitMissingShops(summary);
  const otherShops = otherTrackedShops(products, group);
  const compared = summary.rows.filter((row) => row.compared);
  const leftOut = summary.rows.filter((row) => !row.compared);
  const shopByKey = new Map(group.shops.map((entry) => [entry.key, entry]));
  const trip = view === "trip" ? planTrip(summary, compareBy) : null;
  const activeRun =
    view === "trip"
      ? activeRuns.find((run) => run.shopGroup === group.key) ?? null
      : null;
  const tripSuggestions: TripSuggestions | undefined =
    view === "trip" && !viewer.isDemo
      ? suggestTripProductIds({
          rows: summary.rows,
          buyNowProductIds,
          restockSuggestions: restockSuggestions(purchases)
        })
      : undefined;

  return (
    <main className="compare-page">
      <h1 className="compare-title">
        Compare shops
        <InfoTip label="About this comparison">
          Shops are compared only with their rivals. Prices from the last week count. Each shop shows how often it is
          cheapest, and how much more it costs than the cheapest on the items it sells.
        </InfoTip>
      </h1>

      {loadError ? <div className="alert">{loadError}</div> : null}

      {available.length === 0 ? (
        <section className="compare-empty glass-surface">
          <PipArt scene="empty-compare" height={124} className="pip-art-empty" eager />
          <p>{compareEmptyStateText(products)}</p>
          <Link className="button primary" href="/add">
            Add a product
          </Link>
        </section>
      ) : (
        <>
          <nav className="compare-groups" aria-label="Shop group">
            {available.map(({ group: entry, count }) => (
              <Link
                key={entry.key}
                href={compareHref(entry.key, view, compareBy)}
                className={`compare-group${entry.key === group.key ? " is-active" : ""}`}
                aria-current={entry.key === group.key ? "page" : undefined}
              >
                <span className="compare-group-logos" aria-hidden="true">
                  {entry.shops.map((shop) => (
                    <ShopLogo key={shop.key} shop={shop} />
                  ))}
                </span>
                {entry.name}
                <span className="compare-group-count">{count}</span>
              </Link>
            ))}
          </nav>

          <section className="compare-summary glass-surface" aria-label={`${group.name}: which shop is cheaper`}>
            {tiles.length >= 2 ? (
              <ul className={`compare-tiles is-${tiles.length}`}>
                {tiles.map((standing) => (
                  <li key={standing.key} className={standing.key === summary.best ? "is-best" : undefined}>
                    <span className="compare-tile-label">
                      <ShopLogo shop={standing} />
                      {standing.name}
                    </span>
                    <b>
                      {standing.wins}
                      <span className="compare-tile-of">/{summary.comparedCount}</span>
                    </b>
                    <small>
                      cheapest
                      {standing.extra > 0 ? <span className="compare-tile-extra">+<DisplayMoney value={standing.extra} /></span> : null}
                    </small>
                  </li>
                ))}
              </ul>
            ) : null}
            {summary.shops.length >= 2 ? (
              summary.comparedCount === 0 ? (
                <p className="compare-verdict">
                  No prices yet to compare across {summary.shops.map((entry) => entry.name).join(" and ")}.
                </p>
              ) : (
                <Verdict summary={summary} />
              )
            ) : (
              <p className="compare-verdict">
                Only {summary.shops[0]?.name ?? "one shop"} is tracked in {group.name} so far.
                {otherShops.length > 0 ? ` You also track ${otherShops.join(", ")}.` : ""}
              </p>
            )}
            {missing.active.length > 0 ? (
              <p className="compare-scope">
                Nothing tracked at {missing.active.map((entry) => entry.name).join(" or ")}.
              </p>
            ) : null}
            {missing.paused.length > 0 ? (
              <p className="compare-scope">
                Price checks at {missing.paused.map((entry) => entry.name).join(" and ")} are paused right now.
              </p>
            ) : null}
          </section>

          <div className="compare-controls">
            <nav className="compare-views" aria-label="Compare view">
              <Link
                href={compareHref(group.key, "prices", compareBy)}
                className={`compare-view${view === "prices" ? " is-active" : ""}`}
                aria-current={view === "prices" ? "page" : undefined}
              >
                Prices
              </Link>
              <Link
                href={compareHref(group.key, "trip", compareBy)}
                className={`compare-view${view === "trip" ? " is-active" : ""}`}
                aria-current={view === "trip" ? "page" : undefined}
              >
                Plan my trip
              </Link>
            </nav>

            <div className="compare-by-wrap">
              <nav className="compare-views compare-by" aria-label="Compare by">
                <Link
                  href={compareHref(group.key, view, "price")}
                  className={`compare-view${compareBy === "price" ? " is-active" : ""}`}
                  aria-current={compareBy === "price" ? "page" : undefined}
                >
                  Price
                </Link>
                <Link
                  href={compareHref(group.key, view, "unit")}
                  className={`compare-view${compareBy === "unit" ? " is-active" : ""}`}
                  aria-current={compareBy === "unit" ? "page" : undefined}
                >
                  Per unit
                </Link>
              </nav>
              <InfoTip label="About per-unit comparison">
                Compares each shop&apos;s pack size per 100g, litre, or item. Uses the sticker price when pack sizes
                cannot be matched.
              </InfoTip>
            </div>
          </div>

          {trip ? (
            <TripPlan
              key={group.key}
              summary={summary}
              plan={trip}
              initialRun={activeRun}
              suggestions={tripSuggestions}
              hasPartnerLink={hasPartnerLink}
              readOnly={viewer.isDemo}
            />
          ) : (
            <>
              {summary.elsewhere.length > 0 ? (
                <section className="compare-elsewhere glass-surface" aria-labelledby="compare-elsewhere-title">
                  <h2 id="compare-elsewhere-title">Cheaper elsewhere</h2>
                  <ul>
                    {summary.elsewhere.map((entry) => {
                      const shop = shopByKey.get(entry.shop);
                      const winCell = entry.row.cells[entry.shop];
                      const winUnit = winCell?.kind === "fresh" ? winCell.unitPrice : null;
                      return (
                        <li key={entry.row.product.id}>
                          <ItemName product={entry.row.product} />
                          <span className="compare-elsewhere-shop">
                            {shop ? <ShopLogo shop={shop} /> : null}
                            <span className="compare-elsewhere-name">{shop?.name}</span>
                            <b><DisplayMoney value={entry.price} /></b>
                          </span>
                          {entry.saving !== null && entry.saving > 0 ? (
                            <span className="compare-save">Save <DisplayMoney value={entry.saving} /></span>
                          ) : entry.saving === null ? (
                            <span className="compare-save is-only">
                              Not at {shopByKey.get(summary.best ?? "")?.name}
                            </span>
                          ) : (
                            <span className="compare-save">
                              {winUnit ? <DisplayUnitPrice unit={winUnit} /> : "Better per unit"}
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ) : null}

              <section className="compare-table-wrap glass-surface" aria-label="Prices by item">
                <table className={`compare-table has-${summary.shops.length}`}>
                  <thead>
                    <tr>
                      <th scope="col">Item</th>
                      {summary.shops.map((shop) => (
                        <th scope="col" key={shop.key}>
                          <span className="compare-shop-head">
                            <ShopLogo shop={shop} />
                            <span className="compare-shop-name">{shop.name}</span>
                          </span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <Rows rows={compared} shops={summary.shops} />
                  </tbody>
                  {leftOut.length > 0 ? (
                    <tbody className="compare-left-out">
                      <tr>
                        <th scope="rowgroup" colSpan={summary.shops.length + 1}>
                          <span className="compare-left-out-note">
                            Not compared
                            <InfoTip label="Why items are not compared">
                              Needs a fresh, in-stock price at two of these shops.
                            </InfoTip>
                          </span>
                        </th>
                      </tr>
                      <Rows rows={leftOut} shops={summary.shops} />
                    </tbody>
                  ) : null}
                </table>
              </section>
            </>
          )}
        </>
      )}
    </main>
  );
}
