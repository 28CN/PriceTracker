# Diecast Hunt Board (`/hunt`) — Guide & Agent Handoff

An **experimental, personal-use** chase and collector reference board for Australian retail pegs (Kmart, Target, Big W, Toymate, Toyworld). Hidden from all guests, demo accounts, and other users by default.

## 1. Architecture (Zero DB Migration)

- **Toggle storage:** Reuses the existing RLS-protected `public.user_preferences` table with `key = 'experimental'` and JSON value `{ "diecastBoard": true | false }`.
- **Zero extra round trips:** `src/lib/layoutPreferences.ts` adds `experimental` to the existing batched `LAYOUT_PREFERENCE_KEYS` query shared by `RootLayout` and server pages.
- **API:** `GET` / `PUT /api/preferences/experimental` (mirrors `/api/preferences/currency`, blocks signed-out and demo accounts, strictly validates boolean patches via `src/lib/experimental.ts`).
- **UI toggle:** Account settings → **Experimental features** → **Diecast hunt board** (`src/components/ExperimentalFeaturesSection.tsx`).
- **Navigation:** When turned ON, `Hunt` (`/hunt`) appears as the **5th main tab** in both desktop top nav (`.main-nav-top`) and phone bottom nav (`.main-nav-bottom.has-five-tabs`). When OFF, `navItemsFor()` returns the exact default navigation.
- **Bundle isolation:** `src/data/diecast-board.json` is imported **only** by the Server Component `src/app/(app)/hunt/page.tsx`. It is never imported in `layout.tsx`, `MainNav`, `ExperimentalProvider`, or dashboard modules.
- **Images:** Stored locally in `public/diecast/<id>.webp` (max 480×480, WebP q78 via `sharp`) and displayed with `object-fit: contain` on a crisp white backdrop so card edges, numbers (`0/5`, `SC`, `TH`), and dark/gold finishes stay clearly visible in Light and Dark themes.

## 2. Dataset Schema (`src/data/diecast-board.json`)

Top-level object:

```json
{
  "version": 1,
  "updatedAt": "YYYY-MM-DD",
  "auFocusNote": "Sorted for Australian retail pegs...",
  "cardCornerGuides": [{ "year": 2027, "colorName": "...", "colorKey": "blue", "summary": "..." }],
  "items": [ ... ]
}
```

Per-item fields:

| Field | Required | Notes |
| --- | --- | --- |
| `id` | Yes | Unique slug, e.g. `hw-2027-a-sth`, `mbx-2026-mp-mix8`, `cc-2026-m8-0`. Used for `public/diecast/<id>.webp`. |
| `section` | Yes | One of `hw_mainline_chases`, `mbx_chases`, `hw_car_culture_chases`, `hw_monster_trucks_th`, `hw_premium_standouts`, `other_brand_hype`. |
| `brand` | Yes | `Hot Wheels`, `Matchbox`, `Tomica`, or `Other`. |
| `line` | Yes | e.g. `Mainline`, `Basics`, `Moving Parts`, `Car Culture`, `Team Transport`, `2-Pack`, `Silver Series`, `Super Rigs`, `Track Fleet`, `Monster Trucks`. |
| `year` | Yes | Model release year (`>= 2025`). |
| `caseOrMix` | Yes | e.g. `Case A`, `Mix 8`, `MP Mix 4`, `Oct 2026`. |
| `caseOrder` | Yes | Numeric sort order inside the year (A=1..Q=15; Mix 1=1..12). |
| `toyCode` | Yes | Exact code printed on card/base (or `null` if unannounced preview). |
| `seriesName` | Yes | Mini-collection or theme name (or `null`). |
| `seriesNumber` | Yes | e.g. `38/250`, `0/5`, `3/4`, `#97` (or `null`). |
| `castingName` | Yes | **Exact English card name** printed on the blister card. |
| `tier` | Yes | `STH`, `TH`, `Super Chase`, `0/5`, `Redline TH`, `Metal Base`, `Team Transport`, `2-Pack`, `Hauler`, `Hype`. |
| `auStatus` | Yes | `au_hot` (100), `au_recent` (80), `au_upcoming` (60), `au_older` (40), `archived` (0). |
| `image` | Yes | `/diecast/<id>.webp` or `null` (never hotlink external CDNs directly in the UI). |
| `imageKind` | Yes | `carded`, `loose`, or `none` (must be `none` when `image` is `null`). |
| `spotTip` | Yes | Concise 1-line peg spotting cue (paint, wheels, emblem, card badge). |
| `whyWorth` | Yes | Optional reason a standout casting carries strong collector demand (or `null`). |
| `zhName` / `zhNote` | Optional | **Future i18n prep:** Chinese collector nickname/notes preserved in data, intentionally not rendered while UI is English-only. |
| `cnPriceRef` | Optional | **Reserved Phase 2 field:** `{ platform: 'taobao' \| 'pinduoduo' \| 'xianyu', priceCny, carded, confidence: 'high' \| 'medium' \| 'low', checkedAt, sourceUrl? }`. |
| `sources` | Yes | Non-empty array of cross-checked sources. |

## 3. Periodic Update SOP (Every Few Months)

1. **Cross-check newly revealed/released cases against at least 2 sources:**
   - Hot Wheels Mainline STH/TH & Car Culture 0/5: [hwtreasure.com](https://www.hwtreasure.com/), [Hot Wheels Wiki](https://hotwheels.fandom.com/), [hwpriceguide.com](https://hwpriceguide.com/), [Orange Track Diecast](https://orangetrackdiecast.com/).
   - Matchbox Basics & Moving Parts Super Chase: [Matchbox Wiki](https://matchbox.fandom.com/wiki/Super_Chase), [DieCarz](https://diecarz.com/matchbox/2026/super-chase).
   - Australian peg timing (`au_hot` / `au_recent` / `au_upcoming`): cross-check r/HotWheels Australia sightings, AU diecast Facebook groups, and local eBay AU listings.
   - Tomica hype picks (bottom section only): [Takara Tomy official monthly release pages](https://www.takaratomy.co.jp/products/tomica/new/).
2. **Update `src/data/diecast-board.json`:**
   - Add new items with exact carded `castingName`, `toyCode`, `seriesNumber`, and `auStatus`.
   - Bump older `au_hot` waves down to `au_recent` or `au_older` so the `Active AU pegs` tab stays focused on the latest 3–6 waves + upcoming previews.
   - Update `updatedAt` to today's ISO date (`YYYY-MM-DD`).
3. **Fetch & optimize new images:**
   - Add `{ "<id>": "https://..." }` entries to `scripts/diecast/image-sources.json` using **open HTTP-200 image URLs only** (`hwpriceguide.com`, `c.diecarz.com`, `takaratomy.co.jp`, and Shopify diecast retailer CDNs such as `villagediecast.com`, `carolinasdiecast.com`, `wheelcollectors.com`, and `saintfrostdiecast.com`). Always visually inspect every newly fetched WebP before committing—especially any eBay snippet (`i.ebayimg.com`), which can return unrelated images. **Do NOT bypass Cloudflare challenges** (e.g. `hwtreasure.com` and `static.wikia.nocookie.net` block automated HTTP fetches).
   - Run:
     ```bash
     node scripts/diecast/fetch-images.mjs
     ```
   - Visually inspect any newly fetched images to confirm the car/card matches the item (never ship a wrong photo or generic placeholder logo).
4. **Annual archiving rollover (e.g. late 2027):**
   - Change completed 2026 items (or 2025 items when retiring them) to `"auStatus": "archived"`.
   - They automatically disappear from `Active AU pegs` / `All 2026–27` / `2025 leftovers` and move cleanly into the `Archive` tab with no code changes.
5. **Verify:**
   - Run `npx tsc --noEmit`, `npm run lint`, and `npm test`.
   - `src/lib/diecastBoard.test.ts` automatically validates unique IDs, required fields, valid enums, and that every non-null `image` path exists on disk under `public/diecast/` (> 1 KB).

## 4. Phase 2 Notes — China Marketplace Pricing (Deferred)

The owner requested holding off on Taobao / Pinduoduo / Xianyu price lookups until they can be **high-precision** (no vague ranges):

- **Core technical barriers:** Taobao, Pinduoduo, and Xianyu aggressively gate anonymous scraping behind login walls, slider CAPTCHAs, and device fingerprints. Per project rules, never bypass CAPTCHAs or bot checks.
- **Comparison-plugin APIs ("比价插件"):** Most public browser extensions pull historical prices by Taobao/JD item ID rather than fuzzy casting-name search, and many encrypt or rate-limit endpoints. They are reliable **only** once you already have an exact SKU/item URL.
- **Accuracy traps for diecast:** Listings often mix loose vs carded, US vs international cards, short vs long cards, acrylic protectors, bulk lots ("打包"), or deposit links ("定金"), so naive keyword averages produce unusable ±50% noise.
- **Recommended Phase 2 approach:**
  1. Start with **curated manual / semi-automated `cnPriceRef` entries** for the top ~20–30 high-margin chases (e.g. Ferrari STH, Car Culture 0/5, Rexy Team Transport, Matchbox R35 SC) — recording `priceCny`, `carded: true`, `platform`, `checkedAt`, and `confidence`.
  2. Optionally add a **per-card search link** (safe outbound link, zero scraping) opening Xianyu / Taobao with exact toy code + casting name (`JJM17 Ferrari F40`).
  3. Only integrate an automated API if a sanctioned, legal affiliate/open API returns exact-SKU sold prices with clear carded/loose filters.

## 5. Copy-Paste Handoff Prompt for Grok Bot / Other Agents

> Read `docs/DIECAST-BOARD.md` and `ai-handoff/HANDOFF.md` (do not re-read the whole repo). Update `src/data/diecast-board.json` for the latest Hot Wheels, Matchbox, Car Culture 0/5, Monster Trucks TH, Premium standouts and Tomica hype picks for Australian retail pegs. Use open HTTP-200 image sources in `scripts/diecast/image-sources.json` (never bypass Cloudflare), run `node scripts/diecast/fetch-images.mjs`, visually verify new WebPs, update `updatedAt`, run `npx tsc --noEmit && npm run lint && npm test`, and open one batched PR targeting `develop`.
