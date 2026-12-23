# Diecast Hunt Board (`/hunt`) — Guide & Agent Handoff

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

### Curation Rule for `Hot Singles & Short-Packs`

**Never dump every Ferrari, Porsche, or GT-R into `hw_hot_singles`.** Only include a regular non-chase car when **real secondary-market resale premium or community buzz** justifies it (e.g. `2027 Case B #46/250 '99 Honda Civic Type R (EK9)` trading US$10–$14 on Die Carz + Reddit hype; `2027 Case B #48/250 Cadillac Formula 1 Team`; `Matchbox Power Grabs Holden VF Commodore SSV` 1/24 AU tray favorite). Users can click **Hide** on any Hot Single (with inline **Undo** and a **Hidden (N)** restore tray).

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

## 6. Automated AU Release Watcher (V2.1 — Zero-Spam + Free Google News AU Search + Auto-Promote)

An ultra-low-token GitHub Actions watcher (`.github/workflows/watch-diecast-au.yml`) runs **Mon/Wed/Fri at 00:00 UTC (08:00 AWST Perth)** and reads `auStatus: "coming"` waves (plus newest released waves for first-time Perth arrival) from `src/data/diecast-board.json`.

- **Free search + Free Tier AI (no billing required):**
  - Fetches **4 collector RSS feeds** (`HWheadline`, `T-Hunted`, `HotWheels-Labo`, `Orange Track Diecast`, log-only context) plus **4 Google News AU RSS search queries** (`hl=en-AU&gl=AU`, targeting `r/HotWheels`, `r/matchbox`, and YouTube AU retail sightings).
  - Gemini 3.x `google_search` grounding is paid-tier-only on AI Studio, so by default `watch-au-releases.mjs` runs **Free Tier classification-only** (`gemini-3.8-flash` → `gemini-3.5-flash-lite` → `gemini-3.5-flash` → `gemini-3.1-flash-lite`, `responseMimeType: 'application/json'`), skipping the API call completely when there are 0 AU candidates. Set repo variable `GEMINI_ENABLE_SEARCH_GROUNDING=true` only if you attach a billed Gemini project.
- **Zero-spam rule:**
  - Global RSS leaks are **log-only context** in the Actions Step Summary and **never** trigger emails on their own.
  - Emails fire **only** on high-confidence **Australian retail sightings** of high-value waves: official Chases (STH/TH, Super Chase, 0/5, Redline TH, Pantone chase), Metal Base / Ferrari / Porsche / GT-R / Civic Type R / Holden standouts, viral haulers, **Hot Wheels Superstar Speeders**, **RacerVerse**, **Pop Culture**, and globally famous movie/anime/cartoon collabs (e.g. SpongeBob, *IT* `SS Georgie` paper boat, Disney/Mickey, Marvel, Transformers, Back to the Future).
  - Deduplication is **per wave and stage** (`east_coast` vs `perth`) inside the repo-tracked `scripts/diecast/au-watcher-state.json`. Quiet runs produce **0 emails and 0 commits**.
- **Option B auto-promotion (`contents: write`):**
  - When a high-confidence AU sighting matches an existing `coming` wave in `src/data/diecast-board.json`, the workflow validates the JSON, flips matching items to `"out"`, commits directly to `main` (triggering Vercel Production), and sends one summary email with a copyable Antigravity prompt for checking Xianyu prices (`--ids=`).
  - Brand-new uncurated waves are **never** auto-inserted without photos/auditing — instead, the email includes a ready-to-paste Antigravity instruction with the store, region, and source URL.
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

## 7. Copy-Paste Handoff Prompt for Grok Bot / Other Agents

> Read `docs/DIECAST-BOARD.md` and `ai-handoff/HANDOFF.md` (do not re-read the whole repo). Update `src/data/diecast-board.json` (v2) using the Section 3 sources directory (HWheadline, HotWheelsHub, Die Carz, HWPriceGuide, Reddit, YouTube unboxers, SEA leaks). Keep Chase sections pure; only add `hw_hot_singles` picks backed by real resale/buzz; never display a regular card for a hidden chase (use `{ url, extract }` crop or `image: null`). Run `node scripts/diecast/fetch-images.mjs` and `node scripts/diecast/audit-images.mjs`, visually verify new WebPs, optionally refresh `cnPriceRef` via `node --experimental-strip-types scripts/diecast/fetch-cn-prices.mjs --cache=/tmp/diecast-cn-cache` (audit printed titles closely!), update `updatedAt`, run `npx tsc --noEmit && npm run lint && npm test && npm run build`, push directly to `main`, and verify Vercel Production deployment succeeds.
