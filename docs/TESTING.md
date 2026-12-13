# Testing

## Automated

```bash
npm test          # Vitest
npx tsc --noEmit
npm run lint
```

On 15 November 2026, in the previous pass: Vitest 132 tests passed, `tsc --noEmit` passed, and ESLint passed on the files that changed. `next build` completed.

Vitest modules added or expanded in this pass (24 files / 200 tests total):

- `src/lib/usualPrice.test.ts` — per-shop baseline mode/median, asymmetric upward/downward level-shift rules, schedule-jitter allowance, and short promotional dips.
- `src/lib/overview.test.ts` — 8-week sparklines, biggest drops, newly below goal, and confirmed usual-price rises.
- `src/lib/searchMatch.test.ts` — normalisation, compact space-free matching, plural/singular folding, Damerau-Levenshtein fuzzy tolerance, short-token false-positive guards, ranking (`exact > prefix > fuzzy`, `name > shop`), near-identical name detection, and recent-search list updates.
- `src/lib/trackedSearch.test.ts` — mapping tracked products to client-side search items (cheapest fresh price vs stale price with `lastSeenAt`, thumbnail via `productThumb`).
- `src/lib/archivedProducts.test.ts` — soft-delete filtering (`filterOutArchived`), missing-table / permission-denied fallback, archived checks, and un-archiving helpers.
- `src/lib/cardState.test.ts` and `src/lib/format.test.ts` — stale-price headline selection (fresh always beats stale; newest stale leads when none are fresh), `Last seen` Sydney calendar formatting, newly created (<24h) pending state (`New · first price check pending`), and `/manage` `Needs attention` exclusion for newly added links.
- `src/lib/catalogue.test.ts`, `src/lib/catalogueSearch.test.ts`, and `src/lib/addTools.test.ts` — paused-shop filtering for starter packs (`getPackDisplayItems`), catalogue search price preference (active shops beat paused shops; paused-only items marked paused), and active `/add` specials links.
- `src/lib/basket.test.ts` — Compare summary helpers (`visibleStandings` omitting `0/0 cheapest`, `splitMissingShops`, `otherTrackedShops`, and active-rival empty state text).
- `src/lib/productSearch.test.ts` and `src/lib/shopSearchLinks.test.ts` — ranking active supported shops across all 40 Google Shopping results before slicing, direct active-shop search URL builders, pasted URL detection, and mostly-untrackable result detection.
- Route tests: `src/app/api/overview/route.test.ts`, `src/app/api/search/route.test.ts` (`GET` free cache + `POST` live search/quota/fallback), `src/app/api/products/[id]/route.test.ts` (`PATCH` category updates + `DELETE` soft-delete archiving without deleting `products`/`tracked_links`/`price_history`), and `src/app/api/products/[id]/price-insight/route.test.ts`.
- Existing core tests: `src/lib/inflight.test.ts`, `src/lib/priceInsight.test.ts`, `src/lib/promoPeriods.test.ts`, `src/lib/chartPeriods.test.ts`, `src/lib/demo.test.ts`, `src/lib/demoSession.test.ts`, `src/lib/emailFeature.test.ts`, `src/lib/net/safeFetch.test.ts`, `src/lib/github/dispatch.test.ts`, `src/lib/retailer.test.ts`, `src/lib/siteUrl.test.ts`, `src/lib/serverTiming.test.ts`, `src/app/demo/route.test.ts`, and `src/app/demo/exit/route.test.ts`.

## Card and dashboard layout

Fixture pages (not linked from the nav, `noindex`, static sample data only, no Supabase calls):

- `/preview/cards` — individual card states and narrow columns (280, 360, 520 px).
- `/preview/dashboard` (local and Vercel preview deployments only; returns 404 in production) — full signed-in `DashboardWorkspace` with summary strip, **This week** panel (including the Matchbox $3.50 → $4.00 usual-price rise), search combobox, card grid, and side panel across 8 sample products.
- `/preview/track` (local and Vercel preview deployments only; returns 404 in production) — read-only `TrackPicker` with sample candidates for 390 px, popup, and theme checks. Covered by `src/lib/trackLink.test.ts` and `e2e/track.spec.ts`.
- `scripts/test-extension.mjs` — loads `extension/` into Chromium against a local server and checks the toolbar click and right-click entry open `/track` with the page link and title (`PT_PORT=3101 node scripts/test-extension.mjs`).

Checked in headless Chrome, light and dark, viewport widths 320, 375, 768, 1024, and 1440. At each width the price column's right edge was the same on the first six cards (spread 0px), shop and state text did not overflow its box, and the page did not scroll sideways. Screenshots at 390 and 1440, light and dark, are in the pull request.

The same page also renders columns of 280, 360, and 520px. Those were included in the 1440 screenshot. A separate numeric pass of only those nested columns was not recorded.

Not run: 200% text spacing, 400% zoom on a 1280px desktop, NVDA or VoiceOver, Safari, Firefox, and a manual keyboard pass beyond what the native dialog provides (Escape, focus return). Mark those not run.

## Landing

Headless Chrome, local production build, 390 and 1440, light and dark. The first screen shows the headline, **Start tracking**, **View example**, and **Sign in**. The sample is labelled **Example**.

Production (the previous deployment) was screenshotted the same way for the before shots. It still shows **Create a free account**, **See an example**, the kangaroo, and **Add a product**.

## Search

Covered by `src/app/api/search/route.test.ts` for the quota, cache, and own-list rules. The new button labels (**Adding…**, **Tracked**, **Listed price**, **View on my list**) were not driven in a browser with a live search, because that spends quota. Not run against a live provider in this pass.

## Performance

See [PERFORMANCE.md](PERFORMANCE.md). Production `/` and `/login` were timed. A signed-in list and a real chart were not.

## Data

The new migration grants `SELECT` on five `crawl_jobs` columns (`id`, `product_id`, `link_id`, `status`, `created_at`) to `authenticated`, not the whole table, and `EXECUTE` on `latest_link_prices` to `anon`, `authenticated`, and `service_role`. It does not grant `TRUNCATE`. It does not delete `price_history`. Apply it to production before merge. Schema snapshots were updated to the expected policy, index, and privilege lines. If CI's drift check disagrees with the exact Postgres text, fix the snapshot in that check. Not run locally: `supabase test db` (no local database in this environment).

## Demo and data checks (from the previous list)

- [ ] **View example** opens the sample list. The banner says it is a sample. Writes return 403.
- [ ] Logo from the sample returns to the landing page.
- [ ] `price_history` row count is unchanged by the migration.
- [ ] anon, authenticated, and service_role have no TRUNCATE on any public table.

## Release checks still open

- [ ] Sign in with a real account and confirm the list appears without the old multi-second wait.
- [ ] Open a chart twice and confirm the second open is quicker, and that a second account does not see the first account's chart.
- [ ] Keyboard: Tab through a card, Edit, Show last price, and the deal dialog. Focus returns to the button that opened the dialog.
- [ ] Phone: 390px light and dark on the deployed site, not only headless.

## Human-journey CRUD checklist

Walk through these flows as a real signed-in shopper before shipping changes to products, categories, or recommendations:

- [ ] **Create:** Add a product from `/manage` or Picked for you (`+` → **New product** → pick an existing category, `Uncategorised`, or **New category...** → **Save**). Confirm it appears in the expected group without a full page reload.
- [ ] **View:** Expand a category and a product card (and the desktop side panel). Check price, shop, Goal, last-checked / `Last seen` date, and chart render cleanly in light and dark themes.
- [ ] **Rename / edit:** Tap the pencil icon on the left of a category header (dashboard and `/manage`), rename with Enter, and cancel another with Escape. Verify `Uncategorised` has no rename button and category privacy toggles on `/account` still save.
- [ ] **Move / reassign category:** Edit a product from a card, the desktop detail panel, and `/manage`. Switch its Category to another existing category, to `Uncategorised`, and to **New category...**. Confirm the dashboard regroups cleanly after saving.
- [ ] **Duplicate / conflict handling:** Try renaming a category to an existing category name (different case) and confirm a clear error without merging. In Picked for you (`+` → **Add to existing**), pick a product that already has the same shop: verify **Keep existing** leaves the old link untouched and **Replace with new link** updates the URL in place (keeping price history, no duplicate shop row) while adding other active shops and skipping paused shops (Woolworths, Big W).
- [ ] **Dismiss / delete:** Tap **Not interested** on a Picked for you card and confirm it stays hidden after reload (only for this user). Remove a shop link in Edit and confirm the confirmation prompt appears before deletion (and if the last link is removed, verify **Add shop link** and **Delete product** actions appear). Delete a whole product from the desktop detail panel, mobile expanded card, and `/manage`: confirm the prompt states price history is kept, the panel closes, the product disappears from the list, and re-tracking it later restores it without losing history.
- [ ] **Paused shops & new-product state:** Open a paused-only starter pack (e.g. Snacks) and confirm **Price checks paused** is shown with items unticked/disabled; check `/add` specials omit paused shops; confirm newly created products (<24h) without a price show **New · first price check pending** and are excluded from `/manage` **Needs attention**.
- [ ] **Desktop sticky detail panel & Compare:** Scroll down the desktop dashboard and click a lower product card to verify the right-hand detail panel stays visible in the viewport. On `/compare`, confirm `0/0 cheapest` never appears, single-shop wording mentions other tracked shops and paused rivals accurately, and `No price yet` stays on one line at 390px.
- [ ] **Mobile category header (390px):** Confirm long category names like `Snacks & treats` stay on one line with equal header height and compact count badge.
- [ ] **Undo:** Immediately tap **Undo** on the inline strip that replaces the hidden Picked for you card and confirm the card returns and stays visible after reload.
- [ ] **Signed-in mobile (390px):** Check dashboard, `/manage`, Picked for you cards, **Show more** / **Refresh**, and the Picked for you bottom sheet at 390px in light and dark themes: no horizontal scroll, >=44px touch targets, no mis-tappable controls in the top-right corner, and **Not interested** shares the bottom row with `+` instead of adding a row.
- [ ] **No redundant extra rows that bloat card height.**
