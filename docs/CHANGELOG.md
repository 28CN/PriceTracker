# Changelog

One line per change, newest first: date and what changed. Details live in the commit or pull request.

## What's new since Nov 29

- 2027-01-02 · Upgraded the free GitHub Actions price crawler: save `tracked_links.image_url` thumbnails from Kmart's Constructor.io API, prefer OnePass Target offers over stale clearance stubs on Kmart-OOS SKUs, enable Target in CI via Xvfb Chrome CDP with a strict Constructor.io fallback, skip datacentre-blocked Coles/Repco/Autobarn in CI, and recognise `jbhifi.com.au` and `bbox.com.au`.
- 2027-01-02 · Diecast Hunt Board V5.3: split Gold Label and Silver Series, moved Monster Trucks TH next to Rigs, sorted haulers/2-packs to the bottom, enlarged desktop hover preview ~20% (`410×550`), updated Sneakerhead/Gazella R/carded R34 photos, added Big W Legends Tour Mustang, Racing Culture RX-7 GTO, Mystery Models `#01`/`#03` and Monster Jam chase (151 items / 149 WebPs), added 2 Exotic Envy Xianyu refs (58 priced), and saved `diecast-update` skill.
- 2027-01-01 · Put Deals count pills on the accent surface so muted numbers stay readable after the default hairlines were strengthened.
- 2027-01-01 · Deepened the default light canvas and lifted category panels so tracked products read more clearly without a louder theme.
- 2027-01-01 · Product details keep Bought it in view, tuck Collection behind one button, and move Delete product into Edit.
- 2027-01-01 · Shortened this changelog and the roadmap, fixed broken documentation links, and reworded public notes to describe the change.
- 2026-12-28 · Added `.gitattributes` (LF everywhere, CRLF for `.bat`/`.cmd`/`.ps1`) so Windows checkouts match Linux ones, and raised the client-directive scan test timeout to 30 s.
- 2026-12-28 · Diecast Hunt Board V5.2: year pills toggle, unused banner removed, eight verified 2027 releases added (146 items / 49 in 2027). Details in `docs/DIECAST-BOARD.md`.
- 2026-12-28 · Diecast Hunt Board V5.1: full-width `/hunt` grid, collapsible desktop sidebar, desktop hover zoom preview.
- 2026-12-27 · Diecast Hunt Board V5: desktop sidebar, mobile Jump / Filter dock, separate 2027 and 2026 tabs, new 2027 releases, chase promotions, and targeted Xianyu price refresh.
- 2026-12-27 · Size and pack-count searches no longer fuzzy-match a different size or pack count (`500ml` stays off `900mL`).
- 2026-12-26 · Starter-pack items with no shop links are hidden so pack counts stay accurate.
- 2026-12-26 · Corrected mismatched starter-pack shop links and pinned verified URLs in `scripts/catalogue/packs.json`.
- 2026-12-26 · Desktop detail-panel titles stay below the sticky top bar.
- 2026-12-26 · `/deals` empty state names the active filters; `Ends soon` stays visible while selected.
- 2026-12-26 · 90-day `price_link_daily` reads on `/deals` and `/worth-a-look` are paged so the 1000-row cap cannot drop history days.
- 2026-12-26 · `/fuel` pages `fuel_prices` so Diesel and nearby 98 RON stations are not cut off.
- 2026-12-26 · Plural and prefix search no longer mid-word or fuzzy-matches unrelated words (`wipes` stays off wiper blades).
- 2026-12-26 · Click-test polish: manage-card buttons, sign-in `next` redirects, shop logos, and 390 px link inputs.
- 2026-12-26 · Motion polish: quieter below-goal price cue, short route transition, reduced-motion respected.
- 2026-12-26 · Optional Saved comparisons (`/comparisons`) and Deals worth a look (`/worth-a-look`), both off by default.
- 2026-12-26 · Security and performance pass: open-redirect and ownership checks, quieter API errors, smaller `/account` and `/` bundles.
- 2026-12-26 · Optional Collection progress summary on `/collection`.
- 2026-12-26 · Optional barcode lookup on `/scan` using on-device scanning and free sources only. Paid vision and automatic SerpApi stay off.
- 2026-12-26 · Tracking header **This week** summary and a Perth fuel cheap-day note on `/fuel`.
- 2026-12-25 · Extension v1.2.0: inline Track button, New product / Add to existing, and rebuilt zip and userscript.
- 2026-12-25 · `/add` can suggest the same product at other shops from free sources only.
- 2026-12-25 · Search groups shops we check, paused shops, and other shops; tighter fuzzy matching.
- 2026-12-25 · About pages gained two existing mascot scenes.
- 2026-12-23 · WA job digest workflows: official portal harvest, citation checks, and private email delivery.
- 2026-12-23 · Diecast AU Release Watcher: RSS plus optional Gemini classification, AU-only alerts, and auto-promote of matched `coming` waves. Details in `docs/DIECAST-BOARD.md`.
- 2026-12-22 · Diecast Hunt Board V4: Xianyu China reference prices on `/hunt`.
- 2026-12-21 · Diecast Hunt Board V2–V3, `/account` regrouped into sections, experimental Hunt tab.
- 2026-12-21 · `scripts/vercel-ignore.sh` compares against `VERCEL_GIT_PREVIOUS_SHA` so a docs commit at the end of a push still deploys.
- 2026-12-18 · Bento Tracking list packs small categories onto shared rows on wide screens.
- 2026-12-18 · Empty-state art placement revised; five staged scenes applied, extras kept or deleted. No new assets without a named spot.
- 2026-12-18 · Extension follow-ups: already-tracked hint, one-price chart copy, rebuilt packages.
- 2026-12-17 · Crawler reliability: bounded retry, 21-minute Actions budget, per-shop health table.
- 2026-12-18 · Six-theme contrast, tap-target, and card-layout polish.
- 2026-12-17 · Everyday grocery catalogue, grocery-aware Picked for you, and free Kmart search fallback.
- 2026-12-17 · Auth, account, and form hardening.
- 2026-12-17 · Eat map: more chains, coupon pills, and faster map loading.
- 2026-12-15 · Optional Apify crawler path and crawler skip/priority flags. See `docs/APIFY-CRAWLER.md`.
- 2026-12-14 · Delete product archives the row so `price_history` is kept; paused shops marked in packs and search.
- 2026-12-14 · Chrome extension v1.1.0 with connect tokens, floating shop panel, `/privacy`, and `/install`.
- 2026-12-14 · Guide Pip faces the heading; Bento Deals cards use one colour; design handbook, user flows, user guide, and roadmap added under `docs/`.
- 2026-12-13 · Drop Tag icon, Pip scenes on Guide / 404 / empty Compare, stable card thumbnails, equal card heights.
- 2026-12-12 · Category rename and move, Picked for you picker, Not interested with Undo, Show more.
- 2026-12-11 · One-tap `/track`, series groups, phone mistap fixes, Woolworths and Big W paused behind `paused-shops.json`.
- 2026-12-11 · Local-first tests; production deploys from `main`. Browser tests in CI run against a server built in the job.

## Still in force

- `price_history` is never deleted or truncated. Product delete archives the product.
- Woolworths and Big W stay paused (`paused-shops.json`). Coles sits behind Imperva (`docs/COLES.md`).
- Email stays off until a sending domain is verified (`docs/EMAIL.md`).
- Picked for you is rules-first. Optional AI re-rank stays behind `AI_PICKS_ENABLED` (off by default).
- Diecast Watcher may call Gemini once per run. That is a product service, not a writing credit.

## Earlier shipped (Nov–Dec 2026)

- Themes: Auto, Light, Dark, Pop, Paper, Console, Bento, saved to the account.
- Price watch, Activity, Collection, At a shop, Perth fuel, Partner link, weekend trip run, AUD / ~RMB display.
- Compare by shop group and per unit; Plan my trip.
- Deals from OzBargain, including Eat as a Deals tab.
- Starter packs, catalogue search, Follow a series, Bought it, restock reminders, smaller-pack flag.
- CSV export and import. SSRF-safe shop-link fetching. Security headers and account hardening.
- Kmart prices from the public Constructor.io search API.
- Hourly `pg_cron` scheduler with GitHub cron as a late fallback.
