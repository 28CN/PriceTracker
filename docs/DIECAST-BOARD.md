# Diecast Hunt Board (`/hunt`)

An **experimental, personal-use** chase and collector reference board for Australian retail shelves (Kmart, Target, Big W, Woolworths, Costco, Toymate, Toyworld). Hidden from all guests, demo accounts, and other users by default.

## 1. Architecture (Zero DB Migration)

- **Toggle & hidden-pick storage:** Reuses the existing RLS-protected `public.user_preferences` table:
  - `key = 'experimental'` for `{ "diecastBoard": true | false, ... }` (zero extra round trips via `LAYOUT_PREFERENCE_KEYS`).
  - `key = 'diecast_hidden'` for `{ "hiddenIds": string[] }` storing hidden **Hot Singles & Short-Packs** cards via `GET`/`PUT /api/preferences/diecast-hidden` (`src/lib/diecastHidden.ts`). Official Chase sections stay permanent.
- **API:** `GET` / `PUT /api/preferences/experimental` and `GET` / `PUT /api/preferences/diecast-hidden` (both block signed-out and demo accounts).
- **UI toggle:** Account settings → **Preferences → Experimental features → Diecast hunt board** (`src/components/ExperimentalFeaturesSection.tsx`).
- **Navigation:** When turned ON, `Hunt` (`/hunt`) appears as the **5th main tab** in both desktop top nav (`.main-nav-top`) and phone bottom nav (`.main-nav-bottom.has-five-tabs`). All 4 experimental toggles also sit inside one collapsible **Experimental** submenu in `AccountMenu`.
- **Bundle isolation:** `src/data/diecast-board.json` is imported **only** by the Server Component `src/app/(app)/hunt/page.tsx`.
- **Images & zero-token exposure audit:** Stored locally in `public/diecast/<id>.webp` (max 800×800, WebP q82 via `sharp`, auto-trimmed with `safeTrim()`). `scripts/diecast/fetch-images.mjs` supports `{ url, extract }` crops (used for the official Mattel `PANTONE 207` chase card crop) and calls `measureExposure()` from `scripts/diecast/audit-images.mjs` to catch underexposed/dim card photos programmatically with zero LLM tokens.
- **Full-viewport Lightbox:** Clicking a card opens the detail modal; clicking the photo (or **View full image**) opens `src/components/ImageLightbox.tsx` in the native `<dialog>` top layer with click-to-zoom (`1×` ↔ `2.5×`), wheel zoom (`1×`–`4×`), mouse drag-to-pan, touch pinch-to-zoom, top-right `×`, keyboard shortcuts (`+`/`-`/`0`/`Escape`), and click-backdrop close.
- **Navigation & Responsive Layout (V5.3):** Toggleable release pills **`2027`** (default), **`2026`**, **`2025 leftovers`**, and **`Archive`** — click an active pill again to deselect and show all non-archived years (`all`). Full viewport width on `/hunt` only (`:has(.dh-page)`), fluid `repeat(auto-fill, minmax(220px, 1fr))` grid with `1:1` square `.dh-photo-box` frames, collapsible desktop left sidebar rail (`244px` ↔ `40px`, persisted in `localStorage` under `pt:dh:sidebar-collapsed`), and a **~20% larger** desktop hover zoom preview (`410×550`, `150ms` delay, `pointer-events: none`, auto edge-flip via `src/lib/diecastHoverPreview.ts`).
- **Section Order & Grouping (V5.3):** `hw_mainline_chases` → `mbx_chases` → `hw_car_culture_chases` → `hw_hot_singles` (now includes Mystery Models blind bags) → `hw_street_standouts` (**Gold Label & Premium Picks**, 2-Packs & Team Transport sorted at the bottom) → `hw_silver_series` (**Silver Series Picks**, split cleanly from Gold Label) → `hw_monster_trucks_th` (moved next to Rigs & Haulers) → `hw_rigs_novelty` (Pop Culture & movie Monster Trucks, Track Fleet haulers sorted at the bottom) → `other_brand_hype` (Tomica, Spin Master Monster Jam chases).
- **Repeatable Update Skill:** Saved as Antigravity skill `diecast-update` (encodes section rules, RSS/community sources, open-CDN + visual image check, Xianyu Apify budget safety, forced-allocation pruning, and direct-to-`main` release).

## 2. Dataset Schema (`src/data/diecast-board.json`, v2)

Top-level object:

```json
{
  "version": 2,
  "updatedAt": "YYYY-MM-DD",
  "auFocusNote": "Released waves (Out) appear newest-first; announced or unconfirmed future waves (Coming) follow in release order.",
  "cardCornerGuides": [{ "year": 2027, "colorName": "...", "colorKey": "blue", "summary": "..." }],
  "items": [ ... ]
}
```

Per-item fields:

| Field | Required | Notes |
| --- | --- | --- |
| `id` | Yes | Unique slug, e.g. `hw-2027-a-sth`, `hw-2027-b-civic-ek9`, `mbx-2026-pg-holden-vf`, `cc-2026-m8-0`. |
| `section` | Yes | One of 8 sections (official Chases strictly separated from regulars): `hw_mainline_chases` (STH/TH only), `mbx_chases` (Super Chase Basics/Moving Parts only), `hw_car_culture_chases` (0/5 only), `hw_monster_trucks_th` (Redline TH only), `hw_hot_singles` (demand-driven HW & MBX non-chases; hideable), `hw_street_standouts`, `hw_rigs_novelty`, `other_brand_hype`. |
| `brand` | Yes | `Hot Wheels`, `Matchbox`, `Tomica`, or `Other`. Shown prominently on **Other Brands** and Matchbox **Hot Singles** cards. |
| `line` | Yes | For Matchbox Super Chase filtering, use exact format: `Basics` or `Moving Parts` (`Power Grabs` / `Collectors` standouts live in `hw_hot_singles`). |
| `year` | Yes | Model release year (`>= 2025`). |
| `caseOrMix` | Yes | e.g. `Case A`, `Mix 10 (Case L)`, `Pantone Mix 2`. |
| `caseOrder` | Yes | Numeric sort order inside the year (A=1..Q=15; Mix 1=1..12). |
| `toyCode` | Yes | Exact code printed on card/base (or `null` if unannounced preview). |
| `seriesName` | Yes | Mini-collection or theme name (or `null`). |
| `seriesNumber` | Yes | e.g. `46/250`, `0/5`, `#84/125`, `#5/5`, `Unnumbered (vs #1/5)` (or `null`). |
| `castingName` | Yes | **Exact English card name** printed on the package. |
| `tier` | Yes | `STH`, `TH`, `Hot Single`, `Super Chase`, `Short Pack`, `Collectors`, `0/5`, `Redline TH`, `Spectraflame Chase`, `Metal Base`, `Team Transport`, `2-Pack`, `Hauler`, `Hype`. |
| `auStatus` | Yes | `out` (released, sorted newest-first), `coming` (announced/unconfirmed future wave, sorted earliest-first at the end), or `archived` (moved to Archive tab). |
| `image` | Yes | `/diecast/<id>.webp` or `null` (shows clean `Photo pending` placeholder — never substitute a non-chase/wrong-variant card!). |
| `imageKind` | Yes | `carded`, `loose`, or `none` (must be `none` when `image` is `null`). |
| `spotTip` | Yes | Optional **modal-only** note (use `null` for standard chases so cards stay uncluttered). |
| `whyWorth` | Yes | Concise 1-line demand/ratio note shown on cards when non-null (required by tests for `Short Pack`, `Hype`, `Metal Base`, `Spectraflame Chase`, `Hauler`, `Hot Single`). |
| `zhName` / `zhNote` | Optional | Preserved for future Chinese i18n (not rendered in English UI yet). |
| `cnPriceRef` | Optional | Reserved Phase 2 field (`{ platform, priceCny, carded, confidence, checkedAt, sourceUrl? }`). |
| `sources` | Yes | Non-empty array of cross-checked sources. |

### Non-Chase Inclusion & Pegwarmer Pruning Standard (V5)

- **Official Chase sections stay permanent** (`hw_mainline_chases`, `mbx_chases`, `hw_car_culture_chases`, `hw_monster_trucks_th`).
- **Never dump every Ferrari, Porsche, or GT-R into `hw_hot_singles` or `hw_street_standouts`.** Include non-chase releases only when **real secondary-market demand, resale margin, or verified short-pack rarity** justifies peg hunting:
  - **Margin rule (`~2.2×` AU retail-to-CN floor):** Check Xianyu carded pricing (and Die Carz / eBay sold demand for brand-new leaks). Mainlines (~AU\$2–\$3) should show clear collector hype or `¥25+` CN pull; Premiums (~AU\$10–\$12) and Haulers/Rigs should comfortably clear freight + fees (or be iconic 1-per-case IP releases such as *IT* `SS Georgie`, Transformers Ultra Magnus, or *2F2F* Suki's Honda S2000).
  - **Short-pack / tray rarity:** Matchbox Power Grabs 1-per-24-box tray standouts (e.g. Holden VF Commodore SSV) and Track Fleet 1/6 case picks qualify when corroborated.
  - **Automatic pegwarmer pruning:** Remove repeat/re-issued items sitting unsold on AU pegs once China resale drops below margin or a casting repeats verbatim in back-to-back waves (e.g. V5 pruned `sr-2026-scrubba-duck` blue duck and `sr-2026-batmobile` white camo hauler after both flooded shelves and repeated in 2027 Super Rigs Mix 1).
- Users can click **Hide** on any `Hot Singles & Short-Packs` card (with inline **Undo** and a **Hidden (N)** restore tray).

### Matchbox 4-Format Reference

- **Basics**: hanging blister card (`mbx_chases` for official Super Chases marked `SC`).
- **Power Grabs**: small paper box sold in 24-box display trays at Woolworths and Costco (Basics SCs also ship inside these trays; non-chase 1-per-tray standouts live in `hw_hot_singles`).
- **Moving Parts**: blister card with opening doors/hood (`mbx_chases` for official Super Chases marked `SC`).
- **Collectors**: hanging blister card with the car on top and a mini collector paper box underneath (non-chase standouts live in `hw_hot_singles`).

## 3. Community & Leak Sources Directory

Check at least **2 independent sources** every 3–4 weeks so the board stays ahead of Australian pegs (which often receive new cases earlier than the US):

- **Fastest daily leaks & case ratios:**
  - [HWheadline](https://hwheadline.com/) — daily reveals, Silver Series (Pantone, Toyota, Audi) chase alerts, exact 10-car case breakdowns, Monster Trucks mixes. Open `storage.ghost.io` images.
  - [HotWheelsHub](https://hotwheelshub.com/2027-hot-wheels-list/) — collector-numbered `#/250` checklists with disputed-placement notes.
  - [Die Carz](https://diecarz.com/) — searchable Hot Wheels & Matchbox case/mix catalogs, resale trends for Hot Singles, Moving Parts, Power Grabs, Collectors, open `c.diecarz.com` images.
  - [Super Hunt Club](https://superhuntclub.com/2027-treasure-hunts) — STH/TH tracker by case letter.
  - [HWPriceGuide](https://hwpriceguide.com/) — clean carded images (`hwpriceguide.com/dist/images/cars/...`), Pantone chases, Track Fleet, and Mainline singles.
- **Japan & Asia early-warning blogs:**
  - `hotwheels-labo.xyz` — early Japanese-language leaks for Silver Series, Pantone variants, and case breakdowns.
  - [Takara Tomy official monthly Tomica releases](https://www.takaratomy.co.jp/products/tomica/new/) — First Editions and Tomica Premium Racing releases.
  - Malaysia/SEA early factory listings (Shopee MY / Carousell) — often leak Monster Trucks THs and unreleased mainlines 3–6 weeks ahead of retail.
- **Collector news, blogs & forums:**
  - [Lamley Group](https://lamleygroup.com/) & [T-Hunted](https://t-hunted.blogspot.com/) — factory previews and Matchbox/Hot Wheels case news.
  - Reddit: `r/HotWheels` (sort New/Hot for "Australia" / "Kmart" / "Pantone chase" / "Monster Truck TH" / viral singles) and `r/matchbox` (Power Grabs 24-box tray ratios).
  - [Orange Track Diecast](https://orangetrackdiecast.com/) — Silver Series, Car Culture, and Track Fleet checklists.
- **YouTube case unboxers (watch for exact ratios & `#/250`):**
  - `Muazli Marzuki` (early Malaysian mainline case unboxings)
  - `Ministry of Diecast` (full case breakdowns & close-ups)
  - `Championdjk` (Matchbox Collectors, Moving Parts, Car Culture)
- **Australian spotting communities:**
  - AU Hot Wheels / Matchbox Facebook spotting groups (search Kmart / Target / Big W / Toymate / Woolworths case sightings) and collector Discord servers.
- **Open retail image CDNs (verified HTTP 200, no Cloudflare bypass):**
  - `storage.ghost.io` (`hwheadline.com`), `hwpriceguide.com`, `c.diecarz.com`, `takaratomy.co.jp`, Shopify diecast shops (`wheelcollectors.com`, `villagediecast.com`, `carolinasdiecast.com`, `jcardiecast.com`, `saintfrostdiecast.com`).
  - **Do NOT bypass Cloudflare/bot walls** (`hwtreasure.com`, `static.wikia.nocookie.net`, eBay HTML pages).

## 4. Periodic Update SOP

1. Cross-check new releases against Section 3 sources.
2. Update `src/data/diecast-board.json`:
   - Keep official chase sections (`hw_mainline_chases`, `mbx_chases`, `hw_car_culture_chases`, `hw_monster_trucks_th`) 100% pure chases.
   - Put non-chase regulars into `hw_hot_singles` **only** if backed by real demand/resale data.
   - Set `"auStatus": "out"` for anything already hitting shelves; `"coming"` for announced/partial leaks.
   - For hidden chases (e.g. Pantone `207` vs regular `704`), always show the **chase** card photo — never the misleading regular card. Use `image: null` (`Photo pending`) if no accurate photo exists yet.
   - Update `updatedAt` (`YYYY-MM-DD`).
3. Fetch, crop & audit images (zero LLM tokens for exposure checking):
   - Add `{ "<id>": "https://..." }` or `{ "<id>": { "url": "https://...", "extract": { "left": ..., "top": ..., "width": ..., "height": ... } } }` to `scripts/diecast/image-sources.json`.
   - Run `node scripts/diecast/fetch-images.mjs` followed by `node scripts/diecast/audit-images.mjs` (flags missing/orphan/dim/aspect-outlier WebPs programmatically).
   - Visually inspect any newly fetched or flagged WebPs before committing!
4. Annual archiving rollover (e.g. late 2027): set completed 2026 (or 2025) items to `"auStatus": "archived"`.
5. Verify: `npx tsc --noEmit && npm run lint && npm test && npm run build`.
6. Push verified work directly to `main`, then wait for Vercel Production deployment of the new SHA to reach `state: success` before replying.

## 5. China Market Pricing (`cnPriceRef` via Xianyu)

Live reference prices are sourced from **Xianyu (闲鱼)** via Apify actor `unitbytes/goofish-xianyu-search-scraper` (`detailLevel: "summary"`, zero login, zero `$0.07` backup-search fee, flat US\$0.005 start + \$0.002/item — well inside Apify's free US\$5/month allowance):

- **Why Xianyu over Taobao / Pinduoduo:**
  - Taobao keyword search results are predominantly multi-SKU bundles where list price reflects the cheapest car in the listing (misleading for chases), and costs ~10× more per run.
  - Current Apify Pinduoduo actors only read `pifa.pinduoduo.com` (wholesale) or homepage recommendation feeds, not retail keyword search.
  - Xianyu is 1-listing-per-car with collector titles, carded condition, want counts, and real asking prices.
- **Files:**
  - `src/lib/diecastCnPrice.ts` — pure noise filter (`CN_NOISE_RE` excluding deposits, loose cars, empty cards, protectors, auctions, multi-car bundles), deduplication, 10% tail trimming on samples `>= 6`, median + P25–P75 range, and strict confidence grading:
    - `high`: `>= 5` valid carded listings with tight spread (`high <= max(low * 2.2, low + 40)`) — shown on card & modal.
    - `medium`: `>= 3` valid carded listings — shown on card & modal.
    - `low`: `2` listings within 30% of each other — **modal only**, never on outer cards.
    - Otherwise `null` (shows a 1-tap `Check Xianyu` link instead of guessing).
  - `scripts/diecast/cn-price-queries.json` — curated Chinese collector search queries, strict `requiredPatterns` / `forbiddenPatterns`, and `[minPriceCny, maxPriceCny]` bounds for priority `2026–2027` released non-TH cars.
  - `scripts/diecast/fetch-cn-prices.mjs` — batched updater with hard per-batch spend cap (`$0.30`), local raw cache (`--cache=<dir>`), and free replay (`--from-cache=<dir>`):
    ```bash
    # Fetch fresh Xianyu data (uses $APIFY_TOKEN, saves raw JSON outside git)
    node --experimental-strip-types scripts/diecast/fetch-cn-prices.mjs --cache=/tmp/diecast-cn-cache

    # Tune regex rules in cn-price-queries.json and re-filter at $0.00 cost
    node --experimental-strip-types scripts/diecast/fetch-cn-prices.mjs --from-cache=/tmp/diecast-cn-cache
    ```

## 6. Automated AU Release Watcher (V2.2 — Interactions API + Live Google Search Grounding + Auto-Promote)

An ultra-low-token GitHub Actions watcher (`.github/workflows/watch-diecast-au.yml`) runs **Mon/Wed/Fri at 00:00 UTC (08:00 AWST Perth)** and reads `auStatus: "coming"` waves (plus newest released waves for first-time Perth arrival) from `src/data/diecast-board.json`.

- **RSS + paid-tier grounded search (`gemini-3.5-flash-lite`):**
  - Fetches **4 collector RSS feeds** (`HWheadline`, `T-Hunted`, `HotWheels-Labo`, `Orange Track Diecast`, log-only context) plus **4 Google News AU RSS search queries** (`hl=en-AU&gl=AU`, targeting `r/HotWheels`, `r/matchbox`, and YouTube AU retail sightings).
  - With `GEMINI_ENABLE_SEARCH_GROUNDING=true` and billed Gemini Tier 1, `watch-au-releases.mjs` uses the GA **Interactions API** (`/v1beta/interactions`, `tools: [{ type: 'google_search' }]`, `store: false`, `thinking_level: 'low'`, `gemini-3.5-flash-lite`, `~$0.001–$0.0015 USD`/run; hard guard `MAX_GEMINI_CALLS_PER_RUN = 1`). When grounding is disabled, it falls back to `$0` Free Tier classification-only (`responseMimeType: 'application/json'`).
- **Zero-spam rule:**
  - Global RSS leaks are **log-only context** in the Actions Step Summary and **never** trigger emails on their own.
  - Emails fire **only** on high-confidence **Australian retail sightings** of high-value waves: official Chases (STH/TH, Super Chase, 0/5, Redline TH, Pantone chase), Metal Base / Ferrari / Porsche / GT-R / Civic Type R / Holden standouts, viral haulers, **Hot Wheels Superstar Speeders**, **RacerVerse**, **Pop Culture**, and globally famous movie/anime/cartoon collabs (e.g. SpongeBob, *IT* `SS Georgie` paper boat, Disney/Mickey, Marvel, Transformers, Back to the Future).
  - Deduplication is **per wave and stage** (`east_coast` vs `perth`) inside the repo-tracked `scripts/diecast/au-watcher-state.json`. Quiet runs produce **0 emails and 0 commits**.
- **Option B auto-promotion (`contents: write`):**
  - When a high-confidence AU sighting matches an existing `coming` wave in `src/data/diecast-board.json`, the workflow validates the JSON, flips matching items to `"out"`, commits directly to `main` (triggering Vercel Production), and sends one summary email with a copyable follow-up for checking Xianyu prices (`--ids=`).
  - Brand-new uncurated waves are **never** auto-inserted without photos/auditing — instead, the email includes a ready-to-paste board-update instruction with the store, region, and source URL.
- **Files:**
  - `scripts/diecast/watcherCore.mjs` (+ `watcherCore.test.ts`), `scripts/diecast/watch-au-releases.mjs`, `scripts/diecast/au-watcher-state.json`.
- **GitHub Actions secrets** (Settings → Secrets and variables → Actions):
  - `GEMINI_API_KEY` — free Google AI Studio key (no billing needed). Optional variables: `GEMINI_MODEL`, `GEMINI_ENABLE_SEARCH_GROUNDING`.
  - `RESEND_API_KEY` + `DIECAST_ALERT_EMAIL` — self-only alerts using `onboarding@resend.dev` (no custom domain required when `DIECAST_ALERT_EMAIL` matches the Resend account email).
  - `REDDIT_CLIENT_ID` + `REDDIT_CLIENT_SECRET` (+ optional `REDDIT_USERNAME`) — optional; skip if Reddit returns `Max clients have been reached`.
- **Local dry-run / manual test:**
  ```bash
  node scripts/diecast/watch-au-releases.mjs --dry-run
  ```
  Or trigger **Actions → Watch Diecast AU releases → Run workflow** with `send_test_email: true` (and optional `dry_run: true`).

## 7. Board update steps

> Read `docs/DIECAST-BOARD.md` and `PROGRESS.md` (do not re-read the whole repo). Update `src/data/diecast-board.json` (v2) using the Section 3 sources directory (HWheadline, HotWheelsHub, Die Carz, HWPriceGuide, Reddit, YouTube unboxers, SEA leaks). Keep Chase sections pure; only add `hw_hot_singles` picks backed by real resale/buzz; never display a regular card for a hidden chase (use `{ url, extract }` crop or `image: null`). Run `node scripts/diecast/fetch-images.mjs` and `node scripts/diecast/audit-images.mjs`, visually verify new WebPs, optionally refresh `cnPriceRef` via `node --experimental-strip-types scripts/diecast/fetch-cn-prices.mjs --cache=/tmp/diecast-cn-cache` (audit printed titles closely!), update `updatedAt`, run `npx tsc --noEmit && npm run lint && npm test && npm run build`, push directly to `main`, and verify Vercel Production deployment succeeds.
