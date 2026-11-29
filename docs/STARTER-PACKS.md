# Starter packs

Starter packs are ready-made lists of everyday Australian products (such as *Milk & dairy*, *Household*, *Bunnings garden*, *Makita tools*, *Car care*, and *Hot Wheels & Matchbox*) that a user can add in one tap from `/add`, `/manage`, or the empty home screen, then untick or remove what they do not want.

## Search

The same catalogue also powers the local **From our shop list** group inside `ProductSearch` (between *On your list* and *Other shops*, once 2+ characters are typed). Pure matching lives in `src/lib/catalogueSearch.ts` (`searchCatalogue`), which matches item names and pack names via `src/lib/searchMatch.ts` (including space-free forms such as `hotwheels` -> *Hot Wheels*), ranks exact-word and prefix hits ahead of fuzzy hits, and uses zero search quota. Users can tick one or more items, toggle each item's shops (keeping at least one on), and track them in one request via `POST /api/catalogue/track` with `perItemRetailers` and `category: null` (items go to the uncategorised group).

## Editing packs

Pack definitions live in `scripts/catalogue/packs.json`. Each pack has an `id`, display `name`, Lucide `icon` name, `category` (used when creating or reusing a user category), and `items`. Each item lists `shops`:

- **Searchable shop entry**: `{ "query": "dairy farmers full cream milk 2l", "must": ["dairy farmers", "full cream", "2l"] }`. All lower-case words in `must` must appear in the chosen search result's title/size.
- **Fixed URL entry**: `{ "url": "https://..." }`. Used without fetching; keeps the item name with `price: null` and `image: null`.

## Rebuilding the catalogue

```bash
node scripts/catalogue/build.mjs
# Rebuild a single pack and merge into src/data/catalogue.json:
node scripts/catalogue/build.mjs --pack dairy
# Rebuild one or more shops and merge into src/data/catalogue.json:
node scripts/catalogue/build.mjs --shop coles --merge
node scripts/catalogue/build.mjs --shop coles --shop woolworths --merge
```

Options:

- `--pack <id>`: rebuild only the named pack and keep other packs from `src/data/catalogue.json`.
- `--shop <key>` (repeatable): fetch/resolve only the given shop key(s) (e.g. `coles`, `woolworths`, `bunnings`).
- `--merge`: load existing `src/data/catalogue.json` and only replace/add links for the given `--shop` key(s), keeping all other links, items, and per-shop timestamps in `builtAtByShop`. Items that were previously dropped (such as the Coles-only milk item) are added back automatically if they gain a link.
- `--images` / `--images-only`: download and resize item thumbnails to `public/catalogue/<itemId>.webp` (either after a build or standalone from the existing `src/data/catalogue.json`).

## Images

Retailer CDNs such as `cdn0.woolworths.media` block browser image requests, so `build.mjs --images` (or `--images-only`) fetches each item's thumbnail with a 1 s gap, skips blocked shop hosts (`kmart`, `bigw`, `repco`, `ozbargain`, `mitre10`), resizes it with `sharp` to 160×160 `contain` on white WebP (≤ 12 KB), saves it to `public/catalogue/<itemId>.webp`, and points `catalogue.json` at that local path (or `null` if download fails). Measured on the current catalogue: **93** images hosted in `public/catalogue/` (**275.5 KB** total; 1 Woolworths 404 and 5 items with no image stay `null`). `StarterPacks` loads `/catalogue/...` paths directly without `browserCanLoadImage`, and `/api/catalogue/track` expands them to absolute `https://` URLs via `src/lib/siteUrl.ts` so `/api/thumb` can serve them on product cards.

Per-shop pacing:

- Most searchable shops run serially per shop with at least a **1.5 s** gap, a normal desktop Chrome User-Agent, and up to 2 retries.
- **Coles** runs strictly serially (no parallel requests) with a **9 s ± 3 s** random gap (`6–12 s`), Chrome `Accept` and `Accept-Language` headers, and cookies preserved from the first Coles response for subsequent Coles requests. If Coles returns an anti-bot challenge page (`Pardon Our Interruption` / HTTP 403), `build.mjs` waits **90 s** and retries once; if it is still challenged, it stops Coles for the rest of the run.

Any item with zero links is dropped and printed in a warning at the end. Pure HTML/JSON parsers live in `scripts/catalogue/parse.mjs` with unit tests in `scripts/catalogue/parse.test.ts`.

## Shop search support

- **Searched by `build.mjs`**: Woolworths (JSON search API with session cookie), Coles (`__NEXT_DATA__`), Bunnings (`__NEXT_DATA__`), Supercheap Auto (HTML tiles), Autobarn (HTML tiles), Toyworld (Shopify `suggest.json`), and Target (`__NEXT_DATA__`).
- **Fixed URLs only** (never fetched by `build.mjs` due to Cloudflare/bot blocks): Kmart, Big W, Repco, Toymate, and The Reject Shop.
- **Skipped**: Chemist Warehouse (Cloudflare 403) and Priceline (JS-only search results).
- Note: Coles search triggers an Imperva anti-bot challenge (`Pardon Our Interruption`) on the second query from datacentre IPs even with 9 s ± 3 s pacing, session cookies, and a 90 s cooldown retry; `build.mjs` stops querying Coles if the retry is still challenged and keeps fixed Coles URLs. Rebuilding with `node scripts/catalogue/build.mjs --shop coles --merge` from a residential IP populates full Coles search links without re-fetching other shops.

## Last build (measured)

- Last run: `node scripts/catalogue/build.mjs --shop coles --merge` at `2026-11-29T10:42:36.858Z` (other shops kept from `2026-11-29T10:34:17.094Z` in `builtAtByShop`)
- Output: `src/data/catalogue.json` — **64.9 KB** (66,497 bytes), **12 packs**, **99 items**, **152 shop links**
- Coles run result: query #1 (`morning fresh dishwashing liquid 900ml`) returned 18 results and 7 cookies; query #2 (`quilton toilet tissue 24 pack`) returned Imperva `Pardon Our Interruption` (HTTP 200) both initially and after the 90 s retry, so Coles stopped for the run and all existing links were preserved.
- Dropped during build: 1 item (`coles-full-cream-milk-3l` in `dairy`, due to the Coles anti-bot challenge).

| Pack | Items | Links by shop |
| --- | ---: | --- |
| Household (`household`) | 9 | Woolworths 9, Coles 1 |
| Paper goods (`paper`) | 8 | Woolworths 8 |
| Milk & dairy (`dairy`) | 9 | Woolworths 9 |
| Snacks (`snacks`) | 8 | Woolworths 8 |
| Pantry (`pantry`) | 8 | Woolworths 8 |
| Garden (`garden`) | 8 | Bunnings 8 |
| Makita tools (`makita`) | 8 | Bunnings 8 |
| DeWalt tools (`dewalt`) | 7 | Bunnings 7 |
| Car care (`car`) | 10 | Supercheap Auto 10, Autobarn 10, Repco 2 |
| Hot Wheels & Matchbox (`diecast`) | 9 | Toyworld 9, Target 7, Woolworths 6, Big W 4, Coles 3, Kmart 2, Toymate 2, The Reject Shop 1 |
| Toys (`toys`) | 7 | Target 6, Toyworld 6, Woolworths 4, Big W 3, Kmart 1, Toymate 1, Coles 1 |
| Pharmacy basics (`health`) | 8 | Woolworths 8 |
