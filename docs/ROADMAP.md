# PriceTracker Roadmap

**Date:** 15 Dec 2026 (updated in the AI handoff pass)  
**Status:** Current (reconciles the 12 Dec discovery roadmap, the 14 Dec Claude review, and Ruoilin's 14 Dec product priorities)  
**Live site:** <https://pricetracker-au.vercel.app>

## Plain-language summary

PriceTracker helps everyday Australian shoppers track prices across local stores, spot genuine sales, and compare rival shops without manual upkeep or noisy AI gimmicks.

Right now, the core watchlist, themes, price insights, one-tap tracking, and first two rounds of our **Pip** quokka illustrations are live. Next, we are focusing on five practical improvements:

1. **Better everyday usability and density** — cleaner cards, unified styling on the offline-stores Deals tab (no distracting per-store or rotating card colours), and calm, readable density on the Tracking list and Deals.
2. **Daily real-user testing with persona accounts** — walking through ordinary shopping tasks every day (adding, renaming, moving, deleting, goals, Compare, Deals) to catch real UX rough edges before adding bigger systems.
3. **A mature browser companion** — upgrading the Chrome extension from a basic popup launcher to a shared-login companion with an in-shop floating track button and a price-history overlay for items you already track, plus realistic mobile paths (PWA Share, shortcuts, or userscript apps).
4. **Reliable product thumbnails in Supabase Storage** — caching small 10–40 KB thumbnails on add and price checks so cards stay fast, crisp, and resilient against shop CDN blocks.
5. **Rules-first, demand-driven product discovery** — growing **Picked for you** without manual catalogue curation by reusing real user demand (follows, searches, deals) in a shared pool, with AI kept optional and offline.

---

## Operating cadence

Work proceeds automatically on every model quota reset while protecting the Vercel Hobby plan's **4 hours of Fluid Active CPU per 30 days** (verify rolling vs billing-cycle window in the Vercel dashboard):

- **Test locally first:** Feature branches (`feat/*`, `fix/*` branched from `develop`) run typechecks, lint, Vitest, production builds, and Playwright E2E locally via `scripts/local-test.sh` against a local Next.js server — never routine automated sweeps against production.
- **Batch into `develop`, release to `main`:** Reviewed PRs squash-merge into `develop`; releases batch into `main` via merge commit roughly once a day or per finished feature set. `scripts/vercel-ignore.sh` skips Vercel builds for feature branches and docs/test/CI-only merges.
- **Database safety:** `price_history` is append-only (never deleted or truncated). Any new schema migration is applied to production by the owner before merging the code that uses it.
- **Production persona walk-throughs:** Lightweight, human-paced daily persona walk-throughs on production focus strictly on ordinary user journeys (not heavy load or brute-force loops), respecting Vercel CPU and SerpApi's 8/day site cap.

See [RELEASE.md](../docs/RELEASE.md) and [AGENT-HANDOFF.md](AGENT-HANDOFF.md).

---

## Reconciliation: Discovery Roadmap vs Claude Review

The 12 Dec discovery roadmap (the 12 Dec discovery roadmap draft, Gemini-assisted) proposed a rules-first, demand-driven shared discovery pool (**Option C built on A**: deterministic rules serve users; optional AI runs offline per topic; no live conversational browsing agent). The 14 Dec Claude review audited every claim against `develop` (`4802f94`). Here is what was adopted, adjusted, or rejected:

| Topic | Discovery roadmap proposal | Claude review finding | Decision for this roadmap |
| --- | --- | --- | --- |
| **Core architecture** | Option C built on A: rules-first shared pool, demand-driven topics, 30-day inactivity expiry, daily GitHub Action refresh, zero new Vercel cron | Agreed | **Adopted.** No live chat agent as primary architecture; no impression logging; no vector embeddings; no `pg_trgm`. |
| **Phase 0 status** | Listed picker, rename/move, Show more, Not interested as in progress | Already shipped in PRs #133 and #135 | **Adopted.** Phase 0 UI work moved to **Done**; daily real-user persona testing becomes the gate into Phase 1. |
| **Phase 1 sequencing** | Ship `discovery_topics` + `discovery_items` migration immediately | Split into **1a** (zero migration: interest chips, "What do you want to track?" box, reuse existing `deal_brand_prefs` follows + starter packs) and **1b** (shared pool tables after 1a proves demand) | **Adopted.** Protects Vercel and avoids premature migrations. |
| **Per-request scoring cost** | Score pool in memory on every request | Scanning thousands of rows per request would burn Vercel CPU | **Adopted.** Require indexed lookup by topic key and candidate caps (e.g. 50 per topic, 200 per user) before scoring in 1b. |
| **Dismissal schema** | Reuse `pick_dismissals` for brand/topic penalties | Current `pick_dismissals` stores `item_id text` only (sufficient for static catalogue, not URL-keyed pool items or brand down-ranking) | **Adopted.** Keep `pick_dismissals` as-is for catalogue picks; add URL/item key + `topic_key`/brand columns when building 1b. Defer "removed soon after adding" negative signal out of Phase 1. |
| **Search cache lifetime** | Extend `product_search_cache` to 7–14 days | Conflicts with shipped 24 h price freshness and `Prices from <date>` labels | **Adopted.** Keep 24 h for price display; store longer-lived *topic* metadata (title, shop, URL, image, `seen <date>`) separately in 1b. |
| **Global quality score** | Use `(adds+1)/(adds+dismissals+5)` in Phase 1 | Statistically noisy below tens of users | **Adjusted.** Collect counts in 1b, but keep Phase 1 ranking per-user; turn on global score only once real multi-user volume exists. |
| **Paused shops in Picks** | Show paused-shop picks with a "price checks limited" badge and down-rank | Woolworths is ~40% of catalogue links (60/152); picks code already drops paused links and items with no active link | **Adopted (pending owner confirmation).** Keep **hiding** paused shops (Woolworths, Big W); badge only limited-crawl active shops (e.g. Bunnings, Coles). |
| **Shared-table privacy & abuse** | Mentioned general hygiene | `series_finds` intentionally restricts reads to followers; a public pool needs demand thresholds, short normalised keys (`^[a-z0-9 ]{1,40}$`), no user IDs, topic-creation rate limits, and global caps | **Adopted.** Hard requirement for Phase 1b. Also **verify** SerpApi terms on caching Google Shopping results in a shared table before building 1b. |
| **Target CI claim** | Claimed Target is blocked in CI matching handoff notes | `docs/FOLLOW-SERIES.md` lists Target as searched by the daily finder (while `README.md`/`AGENT-HANDOFF.md` list Target among price-crawler CI skips — two different scripts) | **Rejected imprecise phrasing.** Distinguish price crawler (`crawler/main.py`, where Kmart/Target/Big W/Toymate/Bunnings/Chemist Warehouse hit bot walls, though Kmart now uses Constructor.io) from series finder (`scripts/finds/run.mjs`, where Bunnings is skipped and Coles is paced). |
| **Chat helper (Phase 3)** | Optional intent translator later | Agreed, with a hard guard: must share the same quota + pool write path as the button | **Adopted.** Deferred to **Later**, gated on outside users. |

---

## Phased Roadmap

### Done (shipped through 13 Dec 2026, `develop` at `4802f94`)

- **Core tracking, price insights & themes:** Watchlist with stale-price visibility (`Last seen <date>`), per-shop usual price (`usualPrice.ts`), real vs fake discount verdicts (`PRICE_INSIGHT.md`), Price watch (`/watch`), Compare + Weekend trip run (`/compare`), Activity (`/activity`), Collection (`/collection`), At a shop (`/today`), Perth fuel (`/fuel`), Partner link (`/s/[token]`), CSV export/import, AUD/~RMB display toggle, and 7 theme options (`Auto`, `Light`, `Dark`, `Pop`, `Paper`, `Console`, `Bento`) synced to accounts.
- **Category CRUD & Picked for you Phase 0 (#133, #135):** Category rename, moving products between categories, Picked for you picker dialog (New product / Add to existing with Keep vs Replace same-shop conflict handling), per-user **Not interested** (`pick_dismissals`) tucked into the card's bottom row with in-place **Undo** (no extra row bloating card height), and **Show more** / **Refresh** batching (up to 32 picks).
- **Card stability & visual polish (#139, #141):**
  - Product cards in the same grid row share equal heights (`align-items: stretch` on `.product-grid`).
  - Product thumbnails stay visible after reload and hold a fixed-size box with the shop logo while loading (no text shift); unreachable Woolworths/Big W URLs fall back to another shop link's usable photo.
  - Bento Deals wide image banner fits the entire OzBargain thumbnail (`grid-template-rows: minmax(0, 1fr)` + `object-fit: contain`) with clean white side margins instead of cropping top and bottom.
- **Drop Tag icon & Pip mascot Phases 1–2 (#137, #143):**
  - Replaced the old upward stock-chart icon with the **Drop Tag** (price tag + downward arrow) across favicon, PWA, Apple touch, Chrome extension icons, and the top-bar `BrandMark`.
  - Shipped Pip (Western Australian quokka) in 6 theme outfits (`Mascot.tsx`) on empty tracked list, login/register, Guide hero, and Install hero, plus Phase 2 scenes (`PipArt.tsx`) on four Guide sections, 404, and empty Compare, anchored to the multi-pose reference sheet (`docs/media/pip-pose-sheet.webp`).
- **One-tap Track & Chrome extension v1 (#126):** `/track` picker page (new product or add to existing), Android PWA `share_target`, updated desktop bookmarklet, and Chrome extension v1.0.0 (`extension/`, packaged as `public/pricetracker-extension.zip` on `/install`) with toolbar button and right-click **"Track in PriceTracker"**.
- **Outage & performance safeguards (#118, #120, #122, #128, #129):** Woolworths and Big W cleanly shelved via `paused-shops.json` (`Last price before the outage`); `/` First Load JS trimmed from 177 kB to 154 kB and Supabase SSR queries reduced; local-first release workflow and secret-free visitor E2E checks established.

---

## Status update 15 Dec 2026

Shipped on 14 Dec 2026 (details in [HANDOFF.md](HANDOFF.md)):

- **Now 1 (persona testing):** done for day 1 with four production persona accounts; findings fixed in PRO-33 (#150). Daily runs continue.
- **Now 2 (Deals colours):** done in PRO-30; Bento deal cards use one colour. Bento Tracking-list cards: owner decision pending.
- **Now 4 (Pip facing):** left-facing Guide art shipped in PRO-30; clearer left gaze still needed.
- **Now 5 (docs):** done in PRO-26; on 15 Dec 2026 the agent docs moved into `ai-handoff/`.
- **Next 2 (mature extension):** extension v1.1.0 with token connect, floating shop panel and tracked price history shipped in PRO-31. Store publishing is the owner's choice.
- **New next items:** search redesign for everyday groceries, Picked for you relevance for grocery users, product and shop-link soft deletes (done), crawler reliability.

Current priorities and open decisions: [HANDOFF.md](HANDOFF.md).

---

### Now (active priorities — Dec 2026)

#### 1. Persona-based real-user testing on production
- **Goal:** Catch real UX rough edges in ordinary daily shopping before layering on new systems.
- **Approach:** Maintain a small set of dedicated persona test accounts with distinct, realistic interests (for example: a snack/soft-drink shopper, a vegetarian vegetable tracker, a baby/family shopper, a die-cast collector — keeping credentials strictly outside the repo).
- **Routine:** Run a light daily walk-through of everyday tasks on production: **add** (link paste, search, starter pack, picks), **rename** product/category, **recategorize / move**, **delete** (link and product), **set/edit Goal**, **Compare**, and **Deals**. Log every friction point as a focused PR to `develop`.
- **Gate:** Serves as the live quality bar before starting Discovery Phase 1b.

#### 2. Deals offline-store colour cleanup
- **Problem:** On the **Shops we check** (offline stores) Deals tab, showing different background colours across cards for many stores (Coles, Woolworths, Kmart, Target, Big W, Toymate, Toyworld, Bunnings, Chemist Warehouse, JB Hi-Fi, etc.) reads as visual clutter and is impossible to memorise.
- **Current code state (`src/app/globals.css` & `src/components/DealsBoard.tsx`):**
  - In **Light, Dark, Pop, Paper, and Console**, `.deal-card` already uses neutral theme surfaces (Console uses subtle alternating zebra rows); `DealsBoard.tsx` does not attach `data-shop` to `.deal-card`.
  - In **Bento**, however, `html[data-palette='bento'] .deal-card:nth-child(5n + 1..5)` (lines 14967–14985 of `src/app/globals.css`) cycles every deal card through five pastel fills (`--bento-mint`, `--bento-peach`, `--bento-sky`, `--bento-butter`, `--bento-lilac`), producing a noisy patchwork across mixed stores.
  - Separately, `src/app/globals.css` defines 22 `--shop-*` accent tokens (`[data-shop='...']`, lines 5248–5348) used on product-card shop dots, placeholder boxes, and active `/today` pills.
- **Target design:** Unify Deals card backgrounds (including Bento's **Shops we check** tab and online deals) to a calm, consistent surface matching the active theme; distinguish stores **only by the shop logo (`RetailerLogo`) and small store label**. Keep semantic highlights only for real state (e.g. `On your list` / `New for you` / `Save X%`).

#### 3. Density & readability tuning (Tracking list and Deals)
- **Goal:** Show more useful information per screen on both the Tracking list (`/`) and Deals (`/deals`) while staying organized, calm, and low-fatigue.
- **Guardrail:** Reasonable density — never cramming 100 items onto one screen, never sacrificing tap targets (`>= 44 px` on phones) or legibility, and preserving the shipped card hygiene (equal card heights per row, steady fixed thumbnail box, no redundant extra control rows, full-frame `contain` deal thumbnails).
- **Focus areas:** Tighten wasted vertical gaps between groups/cards where safe, keep scanned metadata (product name, cheapest price, shop, Goal, checked date) aligned across rows, and check both 390 px mobile and desktop widths in all 6 visual themes.

#### 4. Pip mascot facing fix & relaxed placement rules
- **Facing rule (mandatory):** Pip must face toward the heading, copy, or UI element it points at. Right now, illustrations placed on the right side of a heading can face away from the text.
- **Asset rule (no mirror-flipping):** Regenerate proper left-facing and right-facing poses anchored to `docs/media/pip-pose-sheet.webp` + canonical masters. **Never mirror-flip** existing art (`scaleX(-1)` or horizontal image flip), because flipping breaks left/right-hand prop logic and asymmetrical accessories.
- **Relaxed frequency rule:**
  - **High-frequency pages (Tracking list, Deals):** Scanning efficiency and clean density remain top priority — never put Pip inside product cards or deal cards. However, decoration is **not strictly banned**: unobtrusive Pip spots are welcome in the scroll-away header area, page footer, or dropdown menus (such as the theme or account menu).
  - **Low-frequency pages (Home landing, Login/Register, Guide, Install, 404, empty states):** Richer, playful Pip illustrations remain encouraged.

#### 5. Docs consolidation & retirement
- Merge overlapping visual/design specs into one canonical `docs/DESIGN-HANDBOOK.md`, add `docs/ROADMAP.md`, `docs/USER-FLOWS.md`, and `docs/USER-GUIDE.md`, refresh the `README.md` documentation index, and retire or stub outdated duplicate docs (done in the 14 Dec docs consolidation: design principles, the visual system and the Pip spec are merged into [DESIGN-HANDBOOK.md](DESIGN-HANDBOOK.md), and the retired docs point there).

---

### Next (near-term milestones)

#### 1. Supabase Storage thumbnail cache
- **Why:** Today `products.image_url` and `tracked_links.image_url` store raw retailer URLs fetched on demand through `/api/thumb` (`src/app/api/thumb/route.ts`), resized with `sharp` and cached only in per-instance serverless memory (`src/lib/thumbCache.ts`). Cold starts re-fetch and re-encode images on Vercel CPU, and shop CDN blocks (Big W, Woolworths) force fallback placeholders.
- **Scale check:** The owner's account has ~55 products / 111 shop links. Storing compact 10–40 KB WebP/PNG thumbnails takes only a few MB — easily within Supabase Storage's **1 GB free tier** (verify current free-tier egress/storage quota in the Supabase dashboard). Starter packs already prove the size budget (93 cached 160×160 WebPs in `public/catalogue/` total 275.5 KB).
- **Plan:**
  - Create a dedicated Supabase Storage bucket for cached thumbnails (public read or signed/proxied — verify best egress/cache-header pattern).
  - On product add, link add, and scheduled price checks, download reachable shop images, normalise/resize to a small WebP (10–40 KB), upload to Storage, and record the cached path/URL.
  - Run a one-time backfill script for existing reachable product/link images (note: **Big W** and **Woolworths** image hosts are currently unreachable during their outage and remain skipped until those hosts recover).
  - Also feeds Discovery Phase 1b so pool cards do not break on third-party hotlink blocks.

#### 2. Mature Chrome extension + mobile quick-track paths
- **Current state (`extension/` v1.0.0):** Manifest V3 with `activeTab`, `contextMenus`, `scripting` only; no host permissions or auto-injected content scripts. Clicking the toolbar icon or right-clicking **"Track in PriceTracker"** extracts OG/JSON-LD image & price and opens `https://pricetracker-au.vercel.app/track?...&from=ext` in a 420×640 popup window. It already shares the browser's site cookies when the popup opens, but has no in-extension auth awareness, no floating page button, and no already-tracked overlay.
- **Upgrades planned:**
  1. **Shared login:** If you are signed in on `pricetracker-au.vercel.app`, the extension recognises your session automatically; if signed out, you can sign in cleanly inside the extension popup/flow without losing the current product page.
  2. **Floating in-shop button:** On supported Australian shop product and search pages (e.g. Coles, Kmart, Target, Bunnings, Toyworld, etc.), render a small unobtrusive floating button for one-tap tracking. (Requires scoping host permissions carefully and keeping the injected widget lightweight and theme-respectful.)
  3. **Already-tracked price-history overlay:** When visiting a product URL already on your list, indicate **Tracked** on the floating button and let you open a compact in-page overlay showing your saved Goal, current cheapest shop, and recent price history — without leaving the shop page.
  4. **Distribution path:**
     - **Now/Next:** Host the downloadable package and setup guide on `/install` (already live for v1.0.0 at `/pricetracker-extension.zip`), keeping `scripts/build-extension.mjs` + unit tests in sync.
     - **Later:** Publish to the **Chrome Web Store** (requires one-time developer registration and review), and/or publish a lightweight **userscript** version on **Greasy Fork** (for Tampermonkey / Violentmonkey).
  5. **Mobile reality & alternatives:** Chrome on **Android** and **iOS** does **not** support standard desktop Chrome extensions. Mobile quick-tracking therefore relies on:
     - **Android:** Installed PWA with `share_target` → `/track` (already shipped; tap **Share → PriceTracker** from any shop app or Chrome), plus optional userscript-capable mobile browsers (e.g. Firefox Android / Kiwi / Edge mobile — verify current extension support if needed).
     - **iPhone / iPad:** Safari Share Sheet via Apple **Shortcuts** opening `/track?url=...` (update `/about` Guide copy from `/add?url=` to `/track?url=`), or Safari userscript apps (e.g. Userscripts app / Stay) if userscript support is added.

#### 3. Discovery Phase 1a (zero-migration demand signals)
- **Cold-start experience:** For users tracking fewer than ~3 items, show **interest chips** built directly on existing Starter Packs plus a **"What do you want to track?"** box.
- **Reuse existing tables:** Typing a topic normalises it, checks the existing catalogue, `product_search_cache`, and recent OzBargain deals instantly; offers explicit **"Search shops now"** (existing SerpApi quota) and **"Follow `<topic>`"** (writing to existing `deal_brand_prefs`).
- **Smarter Picks without new tables:** Feed the user's followed brands/series from `deal_brand_prefs` into `rulePicks()` alongside tracked titles and packs.

#### 4. Crawler & hint reliability (carried from Dec 10 Block B)
- **Crawler resilience:** Add per-shop retry/back-off so one failing shop never fails the whole run; print a compact per-shop health line (last good check) in the GitHub Actions workflow summary and flag shops with no good check in 7 days.
- **Coles & Bunnings practical workaround:** Because Coles sits behind Imperva (`docs/COLES.md`) and Bunnings blocks cloud runners, match weekly catalogue/deals entries where possible and add a clearly labelled manual **"I saw it at $X"** entry on the card for shops the cloud crawler cannot reach.
- **Price-hint accuracy audit:** Audit `Price lately` and `Smaller pack` thresholds against real history (read-only), tighten false positives, and expand unit tests.

---

### Later (conditional on demand, stability, or outside users)

#### 1. Discovery Phase 1b — Lazy shared discovery pool (requires owner-applied migration)
- **Trigger:** Start once Phase 1a and persona testing show real multi-topic demand outside the 12 curated starter packs.
- **Before coding:** Verify SerpApi's terms of service regarding storing Google Shopping metadata in a shared site table.
- **Design:**
  - New migration (RLS + explicit `GRANT`s, applied by owner before merge): `discovery_topics` (normalised key `^[a-z0-9 ]{1,40}$`, demand counts, `last_demanded_at`, `is_active`), `discovery_items` (unique URL, title, brand, shop, image/cached thumb, `seen_at`, source: `serpapi` / `series_finds` / `ozbargain`), and extended dismissal feedback keyed by normalised URL + `topic_key`/brand.
  - **Privacy & abuse guards:** Promote a topic globally only after real action (**Follow** or **+**, or `>= 2` users — not raw typed queries); never store user IDs in shared tables; rate-limit topic creation per user and cap total active topics in the daily GitHub Action.
  - **Performance guard:** Index lookups by `topic_key` and cap candidates (e.g. 50 per topic, 200 per user) before scoring in memory on Vercel.
  - **Expiry:** Stop refreshing topics inactive for ~30 days; never delete stored `price_history`.
  - **Docs follow-up:** Consolidate `PICKS.md`, `STARTER-PACKS.md`, and `FOLLOW-SERIES.md` into one Discovery guide once 1b lands.

#### 2. Discovery Phase 2 — Optional offline AI topic normaliser
- **Trigger:** Only if Phase 1b shows noisy titles or poor recall in real usage (not on a calendar).
- **Design:** Runs strictly inside the daily GitHub Action, once per new topic, with a hard daily cap and rules fallback. Results are cached for everyone.

#### 3. Discovery Phase 3 — "Describe what you want" intent translator
- **Trigger:** Only after real outside users arrive.
- **Design:** One small-model call translates a plain sentence into structured `{ topics, maxPriceAud }`, then hands off to the rules engine and shared pool through the exact same quota and write path as the search button. Never a live browsing agent.

#### 4. Chrome Web Store & Greasy Fork release
- Package and submit the mature Chrome extension to the Chrome Web Store; optionally publish a companion userscript on Greasy Fork / Tampermonkey for Firefox and mobile userscript browsers.

#### 5. Re-enable Woolworths & Big W + Email alerts
- **Woolworths / Big W:** Keep paused in `paused-shops.json` until both sites have been stable for at least a week after the 8 Dec outage; run a single-link `CRAWL_INCLUDE_PAUSED=1` test before re-enabling (`docs/PAUSED-SHOPS.md`). Revisit the Woolworths half-price rhythm hint after prices resume.
- **Email alerts & digests:** Blocked until PriceTracker has a verified custom sending domain in Resend (`docs/EMAIL.md`). When enabling, review the shelved `email-send-immediately` branch and verify the cost/schedule of `send-emails.yml`.

---

## Open decisions for Ruoilin

1. **Paused shops in Picked for you:** Keep hiding Woolworths/Big W items while paused (current code, recommended) vs showing them badged?
2. **Global topic creation rule (Phase 1b):** Create/promote a shared discovery topic only on explicit **Follow** or **+** (recommended), or on any typed search?
3. **Search quota at scale:** If outside users grow, keep SerpApi at 8/day site-wide or revisit a low-cost tier later?
4. **Thumbnail Storage privacy:** Use a public-read Supabase Storage bucket with immutable hashed filenames (simplest, fastest CDN caching, zero Vercel proxy CPU) or signed URLs? *(Recommended: public-read bucket with content-hash filenames for non-private retail product thumbnails — verify no user-uploaded private photos are ever mixed in.)*

---

## Related docs

- [AGENT-HANDOFF.md](AGENT-HANDOFF.md) — project history, hosting, and operational boundaries
- [RELEASE.md](../docs/RELEASE.md) — local-first testing, `develop` batching, and Vercel CPU protection
- [DESIGN-HANDBOOK.md](DESIGN-HANDBOOK.md)  — themes, card/grid rules, Deals styling, and Pip mascot guidelines
- [USER-FLOWS.md](USER-FLOWS.md)  — visitor, new-user, and returning-user journeys
- [USER-GUIDE.md](../docs/USER-GUIDE.md)  — plain-English how-to for shoppers
- [PAUSED-SHOPS.md](../docs/PAUSED-SHOPS.md) — Woolworths and Big W outage flag and re-enable checklist
- [COLES.md](../docs/COLES.md) — Coles public price-source investigation
- [EMAIL.md](../docs/EMAIL.md) — email feature flags and enablement checklist
- [PERFORMANCE.md](../docs/PERFORMANCE.md) — measured timings, bundle sizes, and query counts
- [TESTING.md](../docs/TESTING.md) — automated tests and the human-journey CRUD checklist
- [CHANGELOG.md](../docs/CHANGELOG.md) — chronological log of shipped changes

---

## Appendix — Claude second opinion (14 Dec 2026)

Full review text, kept for reference. Where it differs from the reconciliation table above, the table records the decision.

Reviewed: the 12 Dec discovery roadmap draft (Gemini-assisted, 12 Dec 2026) and
`discovery-research/*`, checked against branch `docs/pro26-consolidate` at `4802f94` (develop, 13 Dec 2026).
Written 14 Dec 2026. This fills in the empty "§13 Claude second opinion" placeholder.

### Verdict

Agree with the direction: **rules first, a demand-driven shared pool, AI only as an optional offline
helper, no chat agent as the main design.** The roadmap's reasoning (SerpApi 8/day site cap, Vercel
4 h CPU, anti-bot shops, email off) holds up against the code. Where I differ is mostly sequencing and
some pool details. The document is also **one release behind the code**: Phase 0 has already shipped.

### Facts checked against the code

| Roadmap claim | Verdict | Evidence |
| --- | --- | --- |
| Quota 5/day/user, 30/month/user, 8/day site, 24 h fresh cache | Correct | `LIMITS` and `CACHE_HOURS` in `src/lib/productSearch.ts`; `consume_search_quota` RPC (Sydney calendar day). Cache is **24 h**, not the 7–14 days the roadmap proposes. |
| Catalogue: 12 packs, 99 items, 152 shop links | Correct | `src/data/catalogue.json` (built 29 Nov 2026). |
| Picked for you "shows 8" | **Outdated** | `GET /api/catalogue/picks` returns up to 32 (`RETURN_LIMIT`); the client has **Show more** (`PicksForYouClient.tsx`). Only the optional AI re-rank is capped at 8. |
| `+` adds with `category: null` | **Outdated** | A picker now offers New product / Add to existing, with a category choice and same-shop conflict handling (#133, `pickAttach.ts`). |
| Categories can't be renamed or moved | **Outdated** | `PATCH /api/categories/[id]` accepts `name`; `PATCH /api/products/[id]` accepts `categoryId` / `categoryName` (#133). |
| "Not interested" per user | **Done** | `pick_dismissals` table (owner-only RLS, demo cannot write; migration `202612120001`); in-place Undo (#135). It stores only `item_id`. It excludes the item. It does **not** lower the brand or topic score, as roadmap §7 wants. |
| Picks ignore paused shops | Partly different | Picks do not badge paused-shop items; they **drop paused links and drop items with no active link** (`activeLinksFor` in the route, `isLinkPaused` in `picks.ts`). See risk 1. |
| Series finds: daily 21:17 UTC, 40 keys, auto-add ≤5 per user per key per run | Correct | `find-series.yml`, `scripts/finds/plan.mjs`. Auto-add also only looks at finds first seen in the last 3 days. |
| Series finds are "shared by follow key" | Half true | Stored once per `(follow_key, url)`, but the RLS policy lets a user read a row **only if they follow that key** (via `deal_brand_prefs`, `state = 'follow'`). A shared pool for everyone needs a different policy (see risk 3). |
| Gemini: "Target is blocked in CI, matches the handoff notes" (§12) | **Not supported** | `docs/FOLLOW-SERIES.md` lists Target among the shops the daily finder searches. Documented CI blockers are Bunnings (skipped) and Coles (paced, stops on a challenge). Woolworths is paused. I found no list saying Kmart, Target, Toymate, Chemist Warehouse are "skipped in CI" in the handoff. Mark as unverified. |
| "Hourly GitHub Action" for OzBargain | Imprecise | A `pg_cron` job ticks hourly and `claim_scheduled_work()` decides what is due (adaptive, about every 30 min while someone visits `/deals`, `/eat` on its own clock). The workflow's own cron (`41 */3 * * *`) is a late fallback. |
| Woolworths and Big W paused since 8 Dec | Correct | `paused-shops.json`, `docs/PAUSED-SHOPS.md`. |
| Vercel Hobby, 4 h Fluid Active CPU per 30 days | Correct | `docs/RELEASE.md`. The roadmap says "rolling 30 days"; the docs say "every 30 days". Minor; verify in the Vercel dashboard. |
| Email off | Correct | `EMAIL_ENABLED` flags, `docs/EMAIL.md`. The `send-emails` workflow still has a `*/10` cron (it exits quickly when email is off; verify its cost). |
| AI re-rank: off by default, 10 calls/hour/user, names only, allow-list | Correct | `AI_PICKS_ENABLED`, `AI_RATE_LIMIT = 10`, `filterAiPicks`. |
| "Skip `pg_trgm`, match in memory" | Correct | Matches README ("skipping `pg_trgm` at this data size"). |

Two things the roadmap **misses that already exist** and should be reused:

- **Deals brand follow / mute** (`deal_brand_prefs`, `src/lib/dealsForYou.ts`) is already a per-user interest signal. It is the same table that gates `series_finds` reads. Use it as the "topics I care about" source instead of inventing a new interest store.
- **Starter packs** already act as interest chips for the catalogue. The cold-start work is a chooser on top of them, not a new concept.

### Agreements

1. C built on A; B only later as an intent translator, never a browsing agent.
2. Topics created from real demand only, refreshed only while demanded, `price_history` never deleted.
3. Daily GitHub Action does the work; Vercel only reads and scores. Zero new Vercel cron.
4. Explicit "Search shops now" instead of silent live searches (keeps the 8/day site cap meaningful).
5. A global promotion threshold (follow/add or ≥2 users) so one odd query does not pollute everyone.
6. No impression logging; no embeddings; no new scrapers in the prototype.

### Disagreements and changes I suggest

1. **Phase 0 is finished; re-label it.** #133 and #135 shipped the picker, Show more, rename/move and Not interested + Undo. What is left of Phase 0 is the real-user test habit, which the owner has now asked for (persona accounts, see `docs/ROADMAP.md`). Treat that as the gate for Phase 1.
2. **Split Phase 1 so the first slice needs no migration.** Slice 1a: cold-start interest chips and a "What do you want to track?" box that writes a follow (`deal_brand_prefs`) and runs the existing explicit search; Picked for you adds follow/brand signals from deals. No new tables. Slice 1b: `discovery_topics` / `discovery_items`, only after 1a shows real demand. This protects Vercel and the "never apply migrations from an agent session" rule.
3. **Scoring must not scan a growing pool per request.** Today `rulePicks` scores 99 items in memory on every load (two DB reads plus CPU on Vercel). With thousands of pool rows that becomes the main Vercel cost. Look up by topic key with an index and cap candidates (for example 50 per topic, 200 per user) before scoring. State this as a success criterion.
4. **Per-user feedback needs more than `item_id`.** Pool items have no stable catalogue ID. Use a normalised URL (or `discovery_items.id`) as the dismissal key, and store `topic_key`/brand on the dismissal row so the brand penalty in §7 is possible. Today's `pick_dismissals` has `item_id text` only, which is fine for the catalogue but not enough here.
5. **Cache lifetime.** The roadmap's 7–14 day search cache conflicts with the shipped 24 h freshness rule and with "Prices from <date>" labels. Keep 24 h for price display. Add a separate longer-lived *topic* result (titles, images, URLs; price shown as "seen <date>") rather than extending `product_search_cache`.
6. **Do not make the global quality score a Phase 1 item.** `(adds+1)/(adds+dismissals+5)` is meaningless below roughly tens of users. Collect counts, but defer using them to rank until there is data. Keep Phase 1 ranking per-user.
7. **Roadmap §12 should drop the "Target blocked in CI" sentence** or cite the source. See the table above.
8. **Chat helper (Phase 3).** Fine as a later idea. Add a hard prerequisite: it must write to the shared pool through the same quota path as the button, never through its own path.

### Missing risks

1. **Paused-shop dependence is heavier than described.** Woolworths is 60 of 152 catalogue links (about 40%). The picks code already hides items with no live link, which is the safe choice. The roadmap's "badge and down-rank" proposal would show items whose price will not update. For paused shops keep hiding; use the badge only for shops that are merely hard to crawl (Bunnings, Coles). Ask the owner (open question 1) with this fact.
2. **Shared-table privacy.** A world-readable `discovery_topics` lists what other people track (free-text keywords). Expose only topics that passed the demand threshold, strip long or unusual text (the `follow_key` rule `^[a-z0-9 ]{1,40}$` is a good model), and never store user IDs in shared tables. Note the existing `series_finds` policy deliberately avoids global read.
3. **Abuse and write path.** Any account can register and create topics. Rate-limit topic creation per user (reuse `consumeAuthRateLimit`), cap total active topics, and give the Action a global budget (it already caps follow keys at 40).
4. **Search-result licence.** Storing SerpApi Google Shopping results in a shared table may be restricted by SerpApi's terms. Mark as **verify** before building 1b; keep only fields needed (title, shop, URL, image URL, seen date).
5. **Image dependence.** Pool items carry third-party image URLs and several hosts already refuse datacentre IPs (`/api/thumb` redirects the browser for Big W and Woolworths). Discovery cards inherit the same broken-image problem. Link this to the thumbnail cache item in the roadmap.
6. **Dismissal vs removal semantics.** "Removed soon after adding counts as a mild negative" needs a timestamp on the removed link/product (not in the `products` schema today as a user-visible event). Keep it out of Phase 1.
7. **The owner PC crawler is not a dependency** of discovery (agreed), but prices for Bunnings still are. Discovery items from Bunnings will look fresh in the pool and stale on the list.
8. **Doc drift.** Four docs (`PICKS.md`, `STARTER-PACKS.md`, `FOLLOW-SERIES.md`, this roadmap) now describe overlapping pieces. After Phase 1 they should be one "Discovery" section. See the docs consolidation note in **Now** above.

### Suggested phase changes

| Roadmap phase | Change |
| --- | --- |
| 0 | Mark **Done** (picker, Show more, rename/move, Not interested + Undo). Add "persona test routine" as the remaining, ongoing part. |
| 1 | Split into **1a** (interest chips, "What do you want to track?", follow signal from Deals brand follows, no new tables) and **1b** (shared pool tables, topic expiry, per-user dismissal key). 1b needs a migration, applied by the owner before merge. |
| 2 (AI topic normaliser) | Keep, but gate on measured poor recall in 1a/1b, not on calendar. Run only in the daily Action, one call per new topic. |
| 3 (describe-what-you-want) | Keep as Later; require outside users first. |
| 4 (email digests) | Keep as Later; blocked on a verified sending domain. |
| New | "Discovery docs consolidation" once 1b lands. |

### Answers to the roadmap's open questions (recommendations, owner decides)

1. Paused shops: **hide** (current behaviour). Badge limited-check shops only.
2. Which searches create a shared topic: only **Follow** or **+** (a real action), not a typed search.
3. Search tier: revisit only if more than a handful of regular users; the pool should make the 8/day cap rarely bind.
4. Chat helper: after real outside users, not this year by default.
