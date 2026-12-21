# Diecast Hunt Board (`/hunt`) — Guide & Agent Handoff

An **experimental, personal-use** chase and collector reference board for Australian retail shelves (Kmart, Target, Big W, Woolworths, Costco, Toymate, Toyworld). Hidden from all guests, demo accounts, and other users by default.

## 1. Architecture (Zero DB Migration)

- **Toggle storage:** Reuses the existing RLS-protected `public.user_preferences` table with `key = 'experimental'` and JSON value `{ "diecastBoard": true | false, "collection": ..., "atAShop": ..., "perthFuel": ... }`.
- **Zero extra round trips:** `src/lib/layoutPreferences.ts` includes `experimental` in the existing batched `LAYOUT_PREFERENCE_KEYS` query shared by `RootLayout` and server pages.
- **API:** `GET` / `PUT /api/preferences/experimental` (blocks signed-out and demo accounts, strictly validates boolean patches via `src/lib/experimental.ts`).
- **UI toggle:** Account settings → **Preferences → Experimental features → Diecast hunt board** (`src/components/ExperimentalFeaturesSection.tsx`).
- **Navigation:** When turned ON, `Hunt` (`/hunt`) appears as the **5th main tab** in both desktop top nav (`.main-nav-top`) and phone bottom nav (`.main-nav-bottom.has-five-tabs`). All 4 experimental toggles also sit inside one collapsible **Experimental** submenu in `AccountMenu`.
- **Bundle isolation:** `src/data/diecast-board.json` is imported **only** by the Server Component `src/app/(app)/hunt/page.tsx`.
- **Images:** Stored locally in `public/diecast/<id>.webp` (max 800×800, WebP q80 via `sharp`, auto-trimmed with `safeTrim()` / `threshold: 25` so blister cards line up uniformly top-to-bottom). Displayed with `object-fit: contain` on a crisp white backdrop so card edges and corner codes stay readable in Light and Dark themes.
- **Modal zoom:** Tapping/clicking the modal photo toggles 2× scrollable/pannable zoom, and **Open full image** links directly to the local WebP so mobile users can also native two-finger pinch-zoom to read fine print.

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
| `id` | Yes | Unique slug, e.g. `hw-2027-a-sth`, `mbx-2026-pg-holden-vf`, `cc-2026-m8-0`. |
| `section` | Yes | One of 7 sections: `hw_mainline_chases`, `mbx_chases`, `hw_car_culture_chases`, `hw_monster_trucks_th`, `hw_street_standouts`, `hw_rigs_novelty`, `other_brand_hype`. |
| `brand` | Yes | `Hot Wheels`, `Matchbox`, `Tomica`, or `Other`. Shown prominently on **Other Brands** cards (omitted on HW/MBX cards). |
| `line` | Yes | For Matchbox filtering, use exact format: `Basics`, `Power Grabs`, `Moving Parts`, or `Collectors`. |
| `year` | Yes | Model release year (`>= 2025`). |
| `caseOrMix` | Yes | e.g. `Case A`, `Mix 10 (Case L)`, `Pantone Mix 2`. |
| `caseOrder` | Yes | Numeric sort order inside the year (A=1..Q=15; Mix 1=1..12). |
| `toyCode` | Yes | Exact code printed on card/base (or `null` if unannounced preview). |
| `seriesName` | Yes | Mini-collection or theme name (or `null`). |
| `seriesNumber` | Yes | e.g. `38/250`, `0/5`, `#84/125`, `#5/5`, `Unnumbered (vs #1/5)` (or `null`). |
| `castingName` | Yes | **Exact English card name** printed on the package. |
| `tier` | Yes | `STH`, `TH`, `Hot Single`, `Super Chase`, `Short Pack`, `Collectors`, `0/5`, `Redline TH`, `Spectraflame Chase`, `Metal Base`, `Team Transport`, `2-Pack`, `Hauler`, `Hype`. |
| `auStatus` | Yes | `out` (released, sorted newest-first), `coming` (announced/unconfirmed future wave, sorted earliest-first at the end), or `archived` (moved to Archive tab). |
| `image` | Yes | `/diecast/<id>.webp` or `null` (never hotlink external CDNs directly in the UI). |
| `imageKind` | Yes | `carded`, `loose`, or `none` (must be `none` when `image` is `null`). |
| `spotTip` | Yes | Optional **modal-only** note (use `null` for standard chases so cards stay uncluttered; fill only when the photo differs from the chase variant or needs packaging context). |
| `whyWorth` | Yes | Concise 1-line demand/ratio note shown on cards when non-null (required by tests for `Short Pack`, `Hype`, `Metal Base`, `Spectraflame Chase`, `Hauler`, `Hot Single`). |
| `zhName` / `zhNote` | Optional | Preserved for future Chinese i18n (not rendered in English UI yet). |
| `cnPriceRef` | Optional | Reserved Phase 2 field (`{ platform, priceCny, carded, confidence, checkedAt, sourceUrl? }`). |
| `sources` | Yes | Non-empty array of cross-checked sources. |

### Matchbox 4-Format Reference

- **Basics**: hanging blister card (Super Chases marked `SC`).
- **Power Grabs**: small paper box sold in 24-box display trays at Woolworths and Costco (check both Super Chases AND 1-per-tray short-packs like `#84/125 Holden VF Commodore SSV` yellow and Matchbox The Movie `2020 Nissan GT-R Nismo`).
- **Moving Parts**: blister card with opening doors/hood (Super Chases marked `SC`).
- **Collectors**: hanging blister card with the car on top and a mini collector paper box underneath (rubber tyres, upgraded tampo).

## 3. Community & Leak Sources Directory

Check at least **2 independent sources** every 3–4 weeks so the board stays ahead of Australian pegs (which often receive new cases earlier than the US):

- **Fastest daily leaks & case ratios:**
  - [HWheadline](https://hwheadline.com/) — daily reveals, Silver Series (Pantone, Toyota, Audi) chase alerts, exact 10-car case breakdowns, Monster Trucks mixes. Open `storage.ghost.io` images.
  - [HotWheelsHub](https://hotwheelshub.com/2027-hot-wheels-list/) — collector-numbered `#/250` checklists with disputed-placement notes.
  - [Die Carz](https://diecarz.com/) — searchable Hot Wheels & Matchbox case/mix catalogs, Moving Parts, Power Grabs, Collectors, open `c.diecarz.com` images.
  - [Super Hunt Club](https://superhuntclub.com/2027-treasure-hunts) — STH/TH tracker by case letter.
  - [HWPriceGuide](https://hwpriceguide.com/) — clean carded images (`hwpriceguide.com/dist/images/cars/...`), Pantone chases, Track Fleet, and Mainline singles.
- **Japan & Asia early-warning blogs:**
  - `hotwheels-labo.xyz` — early Japanese-language leaks for Silver Series, Pantone variants, and case breakdowns.
  - [Takara Tomy official monthly Tomica releases](https://www.takaratomy.co.jp/products/tomica/new/) — First Editions and Tomica Premium Racing releases.
  - Malaysia/SEA early factory listings (Shopee MY / Carousell) — often leak Monster Trucks THs and unreleased mainlines 3–6 weeks ahead of retail.
- **Collector news, blogs & forums:**
  - [Lamley Group](https://lamleygroup.com/) & [T-Hunted](https://t-hunted.blogspot.com/) — factory previews and Matchbox/Hot Wheels case news.
  - Reddit: `r/HotWheels` (sort New/Hot for "Australia" / "Kmart" / "Pantone chase" / "Monster Truck TH") and `r/matchbox` (Power Grabs 24-box tray ratios).
  - [Orange Track Diecast](https://orangetrackdiecast.com/) — Silver Series, Car Culture, and Track Fleet checklists.
- **YouTube case unboxers (watch for exact ratios & `#/250`):**
  - `Muazli Marzuki` (early Malaysian mainline case unboxings)
  - `Ministry of Diecast` (full case breakdowns & close-ups)
  - `Championdjk` (Matchbox Collectors, Moving Parts, Car Culture)
- **Australian spotting communities:**
  - AU Hot Wheels / Matchbox Facebook spotting groups (search Kmart / Target / Big W / Toymate / Woolworths case sightings) and collector Discord servers.
- **Open retail image CDNs (verified HTTP 200, no Cloudflare bypass):**
  - `storage.ghost.io` (`hwheadline.com`), `hwpriceguide.com`, `c.diecarz.com`, `takaratomy.co.jp`, Shopify diecast shops (`wheelcollectors.com`, `villagediecast.com`, `carolinasdiecast.com`, `jcardiecast.com`, `saintfrostdiecast.com`).
  - **Do NOT bypass Cloudflare/bot walls** (`hwtreasure.com`, `static.wikia.nocookie.net`, eBay HTML pages). Always visually inspect fetched WebPs (contact sheet via `sharp`) before committing!

## 4. Periodic Update SOP

1. Cross-check new releases against Section 3 sources.
2. Update `src/data/diecast-board.json`:
   - Set `"auStatus": "out"` for anything already hitting shelves (no guessing "maybe AU pegs").
   - Set `"auStatus": "coming"` for announced/partial leaks (e.g. Case E–H STHs with no TH confirmed yet) — they automatically sort to the end of each section in ascending release order.
   - Keep `spotTip: null` on standard chases; add concise `whyWorth` on short-packs, hidden Pantone chases, metal bases, iconic movies, or AU-local cars.
   - Update `updatedAt` (`YYYY-MM-DD`).
3. Fetch & auto-trim new images:
   - Add `{ "<id>": "https://..." }` to `scripts/diecast/image-sources.json` (open HTTP-200 URLs only).
   - Run `node scripts/diecast/fetch-images.mjs` (automatically runs `safeTrim()` + resize to max 800×800 WebP q80).
   - Visually inspect every newly fetched WebP before committing!
4. Annual archiving rollover (e.g. late 2027): set completed 2026 (or 2025) items to `"auStatus": "archived"`.
5. Verify: `npx tsc --noEmit && npm run lint && npm test && npm run build`.

## 5. Phase 2 Notes — China Marketplace Pricing (Deferred)

Held back until high-precision exact-SKU lookups are feasible:

- Taobao, Pinduoduo, and Xianyu gate anonymous scraping behind login walls and CAPTCHAs (never bypass them).
- Comparison-plugin APIs generally require an exact item ID/URL rather than fuzzy casting names, and listings mix loose/carded, short/long card, lots, and deposits.
- Recommended approach: start with curated manual `cnPriceRef` entries on the top ~20–30 high-margin chases, plus optional outbound exact-code search links.

## 6. Copy-Paste Handoff Prompt for Grok Bot / Other Agents

> Read `docs/DIECAST-BOARD.md` and `ai-handoff/HANDOFF.md` (do not re-read the whole repo). Update `src/data/diecast-board.json` (v2) using the Section 3 sources directory (HWheadline, HotWheelsHub, Die Carz, HWPriceGuide, Reddit, YouTube unboxers, SEA leaks). Use `out` vs `coming`, keep `spotTip: null` on standard chases, include concise `whyWorth` on short-packs/Pantone chases/standouts, fetch open HTTP-200 images into `scripts/diecast/image-sources.json`, run `node scripts/diecast/fetch-images.mjs`, visually verify new WebPs, update `updatedAt`, run `npx tsc --noEmit && npm run lint && npm test && npm run build`, and push verified work directly to `main` (per owner's production release rule).
