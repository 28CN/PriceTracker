# Changelog

One line per change, newest first: date, who, what (PR or commit).
Who is `owner`, `agy` (Antigravity), or `agent`. Details live in the commit/PR.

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
