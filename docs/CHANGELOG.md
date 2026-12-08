# Changelog

One line per change, newest first: date, who, what (PR or commit).
Who is `owner`, `agy` (Antigravity), or `agent`. Details live in the commit/PR.

## What's new since Nov 29

- **Themes** — Try four new looks (Explore, Reef, Pop and Dusk) alongside Auto, Light and Dark. Your choice saves to your account and follows you across devices.
- **Easier tracking** — Start fast with Starter packs, search our shop list to add items, Follow a series to catch new releases, browse Picked for you ideas, sort your list by biggest drop or lowest vs usual, and back up or bring in your list from Account settings.
- **Partner link** — Create a private link in Account settings so a partner can view your list, your saved weekend trip and your wanted items without making your list public or changing anything.
- **Price help** — Price watch now shows whether a price is Low, Typical or High lately, a Buy now or Wait hint on charts, a Sale calendar, a Woolworths half-price rhythm hint, this week's Catalogue highlights, Smaller pack warnings, Bought it logging with Restock reminders, and Price or Per unit comparison in Compare.
- **Activity** — See the last 30 days of price drops, goals reached, new finds and back-in-stock items grouped by day, with filter chips and a quiet link in the account menu.
- **Collection** — Mark items Owned or Wanted with a case or wave note (including tap-to-fill suggestions for Hot Wheels and Matchbox), grouped by brand and case with price per car and cost to complete.
- **At a shop** — Open from the account menu while shopping to filter by store and see items below goal, worth buying now, due for restock or wanted, with quick Bought and Owned buttons.
- **Perth fuel** — Check WA FuelWatch locked prices for your suburb and fuel type to see whether to fill up today or wait until tomorrow, with the cheapest nearby stations and a map.
- **Weekend trip run** — Inside Compare → Plan my trip, pick just the items for this weekend (or start with Buy now & due) to see your stops and totals, and share the run on your Partner link.
- **Prices in ~RMB** — Switch between AUD and approximate RMB from the top bar or Account settings; goals and price boxes stay in AUD, and the info icon shows the exchange rate and date.

---

- 2026-12-08 · agy · Public watchlists no longer show an Alerts & profile button to signed-out visitors; the bio gets side padding.
- 2026-12-08 · agy · Mobile dashboard card & header polish: tap anywhere on a product card to expand/collapse (interactive children stopPropagation), replace top-right Edit text button with bottom-left 44×44px pencil icon button, full-width 2-line clamped names on phone (full name when expanded / title), compact left-aligned mobile price block without other-shop gap chips, and move AUD / ~RMB toggle from TopBar into AccountMenu (`ProductList.tsx`, `TopBar.tsx`, `AccountMenu.tsx`, `CurrencyToggle.tsx`, `cardInteraction.ts`).
- 2026-12-07 · agy · Polish: add Price watch, Activity and Collection to AccountMenu with Escape focus restore; enforce >=44px mobile tap targets on newer controls and InfoTip triggers; fix Pop theme link/border consistency and active chip contrast; follow AUD/~RMB on Activity; tighten copy across Fuel, At a shop, Trip run, Catalogue highlights and Partner view; add "What's new since Nov 29" to `docs/CHANGELOG.md`.
- 2026-12-07 · agy · Client-hook regression guard (`src/lib/clientDirectiveGuard.ts`), secret-free Playwright smoke (`e2e/smoke.spec.ts`) for signed-in pages, cleaned-up signed-in click-through suite (`e2e/signed-clickthrough.spec.ts`) with RMB/Collection/Partner Turn-off fixes, and `InfoTip` Escape propagation fix inside the detail panel.
- 2026-12-07 · agy · Retry transient Supabase gateway `JWT issued at future` clock-skew rejections in `createAdminSupabaseClient` and `createServerSupabaseClient` (`src/lib/supabase/fetch.ts`), and skip owner-only `crawl_events`/`crawl_jobs` queries when non-owners view `/[username]` (`src/lib/queries.ts`).
- 2026-12-07 · agent · Price watch was blank for signed-in users: `PriceWatch` uses `useCurrency` and is now a client component.
- 2026-12-07 · agent · The login form uses `method="post"`, so a click before JavaScript is ready does not put the password in the address bar.
- 2026-12-07 · agy · Woolworths half-price cycle predictor on Price watch: conservative 3–5 week half-price rhythm detector (`src/lib/woolworthsCycle.ts`) surfaced as a Woolworths-only chip with `InfoTip` alongside existing Price watch sections.
- 2026-12-07 · agy · Smarter Hot Wheels & Matchbox case/wave detection (`src/lib/caseWave.ts`): tap-to-fill suggestion chip on Collection notes (never auto-saves) and detected case/wave sub-grouping and tags on `/collection`.
- 2026-12-07 · agy · Dashboard product sort (`pt-sort`): add Default, Biggest drop, and Lowest price vs usual segmented control with `InfoTip` on the signed-in dashboard, backed by per-product drop and usual-price metrics from `/api/overview` (`src/lib/productSort.ts`, `src/lib/overview.ts`).
- 2026-12-06 · agent · Click-through fixes: add `role="img"` to the map location marker (`EatMap.tsx`), load Partner view (`/s/[token]`) thumbnails directly instead of hitting RLS-gated `/api/thumb` 404s, and follow the AUD / ~RMB toggle on `/today` (`PocketView.tsx`).
- 2026-12-06 · agent · Shared weekend trip run & Partner view v1: pick tracked items (or preselect Buy now & Restock due) inside Compare → Plan my trip, saved in `trip_runs` / `trip_run_items` (migration `202612070003_trip_list.sql`, RLS authenticated read-only / service_role write, `GET/PUT/DELETE /api/trip-run`), and expose read-only `List`, `This trip`, and `Wanted` tabs on the existing Partner link (`/s/[token]`).
- 2026-12-07 · agy · Perth FuelWatch (`/fuel`, "Fill up today or wait?"): cached WA FuelWatch RSS prices (`fuel_prices` + `fuel_refresh_state`, migration `202612070002`), polite 2×/day scheduled sync, suburb + fuel type saved in `user_preferences`, and nearby cheap stations reusing `EatSuburbBox` and `EatMap`.
- 2026-12-06 · agent · AUD / ~RMB display toggle: cached ECB/RBA `fx_rates` table (migration `202612070001_fx_rates.sql`), daily refresh in scheduled work, `GET/PUT /api/preferences/currency`, `CurrencyProvider` + `TopBar`/`AccountSettings` toggles with rate `InfoTip`, and approximate RMB display (`≈ ¥…`) across list, offers, Compare, Price watch, Collection, and This week while keeping Goals, inputs, and CSV in AUD.
- 2026-12-06 · agy · In-Store Pocket View (`/today`, "At a shop") with shop filter pills, inline Bought/Owned actions, and PWA app shortcuts in `src/app/manifest.ts` (`src/lib/pocketView.ts`).
- 2026-12-06 · agent · Pack-aware unit price comparison: resolve unit prices from each link's `pack_size` first (`linkUnitPrice`), add `Price | Per unit` (`?by=unit`) mode to Compare and Plan my trip, and show muted unit prices on product cards and offer rows.
- 2026-12-06 · agent · Keyboard accessibility fixes from signed-in click-through: make the CSV import preview table keyboard-scrollable on mobile (`ListCsvSection.tsx`) and restore focus rings on text, URL, number, and search inputs (`globals.css`).
- 2026-12-06 · agy · Catalogue highlights in Price watch: lists this week's specials from Woolworths, Kmart, Target and Big W matching tracked items or brands from saved deals (`src/lib/catalogueHighlights.ts`, `#catalogue`).
- 2026-12-06 · agent · Coles price source investigation (`docs/COLES.md`): confirmed no unblocked public API or feed exists for Coles SKUs (all Coles endpoints including legacy `shop.coles.com.au` sit behind Imperva); no crawler changes made.
- 2026-12-06 · agent · E2E fixes: Light contrast for Price watch pills, single robots meta on 404, valid chart-loading ARIA role, and retry-once tolerance for transient E2E navigation timeouts.
- 2026-12-06 · agent · Restock reminders in Price watch: suggests essentials due soon or overdue from three or more logged purchases (`src/lib/restock.ts`, `#restock`).
- 2026-12-06 · agy · Collection view (/collection): mark items Owned or Wanted with a case/wave note from offer rows, group by brand with price per car and cost to complete; new private `collection_marks` table with RLS (migration 202612060002).
- 2026-12-06 · agent+agy · Better text contrast in Light and Pop (nav, buttons, chips, Deals counts)
- 2026-12-06 · agent+agy · Your list CSV export and import: download your tracked list from Account (or demo) as an Excel-safe CSV (`GET /api/list/export`) and add items from a CSV file with client preview and server validation (`POST /api/list/import`).
- 2026-12-06 · agent+agy · Accessibility: themed 404 page, keyboard-scrollable Picked for you, valid loading labels
- 2026-12-06 · agent · Browser tests: Playwright suite (`npm run e2e`, `docs/E2E.md`) for all 7 themes at 390 and 1280 (axe in light, dark and pop), a non-blocking GitHub workflow, and the problems it found in `docs/E2E-FINDINGS.md`. No app code changed.
- 2026-12-06 · agent+agy · Activity page (/activity): 30-day feed of price drops, goals reached, new series finds and back-in-stock items grouped by Perth day with kind filters; linked from This week and the notifications bell.
- 2026-12-06 · agent · Bought it: log what you bought and the price you paid from any item, and Price watch shows spend and savings against the usual price (this month, last 12 months). New private `purchases` table with RLS, demo account blocked (migration 202612060001).
- 2026-12-06 · agent · Buy now or wait: the price chart shows a Buy now or Wait pill (real sale, all-time low, sale due soon, or where the price sits against the last 90 days). The Sale calendar also lists early guesses, marked Maybe, from just two past sales.
- 2026-12-04 · agent+agy · Price watch: "Price lately" column (Low / Typical / High against the last 90 days of checks) and a "Sale calendar" of expected sale weeks from each item's sale rhythm.
- 2026-12-04 · agent · Brighter Reef and Dusk desktop banners (same 1280×720 webp artwork, lifted shadows and a touch more colour).
- 2026-12-04 · agent+agy · Follow-series daily check: when Bunnings blocks GitHub (HTTP 403), skip it for the rest of the run and log it once as blocked instead of an error per search.
- 2026-12-04 · agent+agy · Theme follows your account: the chosen theme is saved in `user_preferences` and applied before paint on every device; this browser's saved theme stays as the fallback (signed out, demo, or nothing saved yet).
- 2026-11-29 · agent+agy · Kmart prices are back: priced from Kmart's public Constructor.io search API instead of the bot-walled site, and stop skipping Kmart SKU links in CI.
- 2026-11-29 · agent+agy · Theme picker: Explore, Reef, Pop and Dusk themes (opt-in; Light, Dark and Auto unchanged), desktop banners and per-theme layouts.
- 2026-11-29 · agent · Picked for you: rule-based catalogue picks (`src/lib/picks.ts`), optional Vercel AI Gateway reranking behind `AI_PICKS_ENABLED`, `GET /api/catalogue/picks`, and `PicksForYou` cards on `/add` and non-empty home pages.
- 2026-11-29 · agent+agy · Partner link: a private, read-only link to your list (Account → Partner link), without making the list public; one live link, turn off any time. New `share_links` table, token stored only as a hash (migration 202611290004).
- 2026-11-29 · agent+agy · "Smaller pack" flag: the crawler notes each item's pack size and flags it when the size shrinks at the same shop (chip on the card and offer row, section in Price watch). New `tracked_links` pack-size columns (migration 202611290003).
- 2026-11-29 · agent · Follow a series: `series_finds` table and `deal_brand_prefs.auto_add`, daily shop finder (`scripts/finds/run.mjs` + workflow), `/api/follows` and `/api/follows/track` routes, and FollowSeries UI on `/add` and signed-in home.
- 2026-11-29 · agent · Search to track: local catalogue search (`From our shop list`) in `ProductSearch` with per-item shop chips and batch tracking (`perItemRetailers` on `POST /api/catalogue/track`, uncategorised).
- 2026-11-29 · agent+agy · Small fixes: /favicon.ico no longer 404s, info tips stay on screen at 390px (Compare), Flybuys/points and gift-card promos no longer show a made-up price.
- 2026-11-29 · agent · Starter packs: catalogue build script and generated JSON (12 packs, 99 items), `POST /api/catalogue/track` with crawl job queueing, `DELETE /api/products/[id]` for 10s Undo, and pack picker UI on `/add`, empty home state, and `/manage`.
- 2026-11-29 · agent+agy · Shop links to internal or local addresses are refused, and the crawler checks every address (and where it ends up) is public before opening or saving it.
- 2026-11-29 · agent+agy · Account and API hardening: leaked passwords refused, other sessions signed out after a password change or reset, IP-wide sign-in limits, limits on account delete, verification emails and edits, cross-site write checks, Secure cookies, safer sign-in redirects, refresh only for your own links, ids and sizes checked, no raw database errors.
- 2026-11-29 · agent · Security headers on every page: Content-Security-Policy (shop images, OpenFreeMap, Supabase allowed), no framing, referrer and permissions policy (location only for this site), no X-Powered-By.
- 2026-11-29 · agent · Shop links and product images must be web addresses in the database too (blocks javascript: links written through the API).
- 2026-11-29 · agent · Dependency security updates: Next.js 15.5.29, MapLibre 6, Vitest 4; npm audit clean.
- 2026-11-29 · agent · Add from shops: Bunnings product links now work; strip trailing shop names and asterisks from shared titles.
- 2026-11-29 · agent · Database hardening: visitors can no longer call owner-only helpers, price views are read-only, users can only mark their events read, new tables get no access by default, quota function has a fixed search path, foreign keys indexed.
- 2026-11-27 · agent · Install questions: how to uninstall the app; Eat leaves out cashback offers (#66).
- 2026-11-27 · agent+agy · Eat tab: warmer colours and a brighter map, chain logos on cards and map pins (clustered), type-to-search suburb, clearer Near me when location is blocked, app buttons open the app on phones, short tab labels on phones (#65).
- 2026-11-27 · agent+agy · Eat moved into Deals as a third tab (also for guests on phones); /eat now opens it; Eat left the top bar and account menu (#64).
- 2026-11-27 · agent+agy · Eat page (/eat): WA and national fast-food deals from OzBargain grouped for everyone / WA only / in the app, this week's regular deals with tomorrow highlighted, and nearest stores within 5 km with a map (#63).
- 2026-11-27 · agent · Fast-food deal feeds for the coming Eat page: 13 chain feeds and the fast-food tag from OzBargain on their own slower clock, same 2-second gaps and conditional GET (#62).
- 2026-11-26 · agent+agy · Price watch page (/watch): buy now (real sales, lowest ever), wait for a sale (sale rhythm and next date), up/down this week, back in stock, not a real sale, all items with lowest ever; linked from This week (#61).
- 2026-11-26 · agent · Opening Deals refreshes OzBargain once the last fetch is 30+ min old (was 55) (#60).
- 2026-11-26 · agent · Hourly scheduler in the database (pg_cron) starts the deals fetch and the Monday/Thursday price crawl; GitHub crons are now late fallbacks that skip when already done (#59).
- 2026-11-26 · agent · New for you skips old deals that were only just fetched (#58).
- 2026-11-26 · agy · Compare: Plan my trip view, what to buy at each shop in the group, with stop subtotals and an all-at-one-shop comparison (#57).
- 2026-11-26 · agent · Deals for you: new-for-you count on the Deals tab and a dashboard card; tap a brand tag to follow or mute it; Ends soon and Most saved; price sparkline on deals for items you track (#56).
- 2026-11-26 · agy · Fewer words, more pictures on logged-in pages: Goal and checked icons, shop-logo gap chips and placeholders, category and section icons (#55).
- 2026-11-26 · agent · Compare by shop group (supermarkets, variety, toys, auto, pharmacy): usually-cheapest shop, items cheaper elsewhere, thumbnails and logos (#54).
- 2026-11-26 · agent · Deals: On my list also catches brands and shows you track (a tag shows why); OzBargain refresh hourly while people look, about every 3 hours otherwise, with conditional GET; "Updated 12 min ago" (#53).
- 2026-11-25 · agent · About is now a how-to Guide; the case study moved to /about/built; new /install page with an Install button (#52).
- 2026-11-25 · agent · Kangaroo hops in from off the shelf; Deals shop names link to shop sites; thumbnail placeholder fix (#51).
- 2026-11-25 · agent · Home shortcut cards (Deals, Compare, Add, About); this changelog and `docs/WORKING-WITH-ANTIGRAVITY.md` (#50).
- 2026-11-25 · agent · Deals: product thumbnails, was vs now and % saved, 3-column grid on desktop (#49).
- 2026-11-25 · agent · Deals page from OzBargain shop feeds (#48).
- 2026-11-25 · agent · Compare shops: Coles vs Woolworths with unit prices (#47).
- 2026-11-25 · agent · Main navigation and a public About page (#46).
