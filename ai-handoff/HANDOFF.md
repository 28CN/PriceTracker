# Handoff: current state (17 Dec 2026)

## Session Handoff (read this first!)

| Field | Value |
| --- | --- |
| **Last driver** | `direct-agy` (17 Dec 2026, Eat Map Upgrade on `feat/eat-map-upgrade`) |
| **Production (`main`)** | `17d00e9` (released 15 Dec 2026) |
| **Active branch** | `feat/eat-map-upgrade` (PR targeting `develop`) |
| **Just completed** | 1) Broadened Eat sources & coupons (`crawler/eat.py` 25 OzBargain feeds incl. `cat/dining-takeaway` & delivery platforms, `<ozb:meta coupon>` + `extractCouponCode` Copy pills, official voucher links, fuel/subscription exclusions); 2) Expanded Eat from 20 to 36 channels (1,043 Perth stores across 33 chains & 187 suburbs in `public/eat/stores-perth.json` + Uber Eats/DoorDash/Menulog) and expanded `WEEKLY_DEALS` to 13 recurring weekly & everyday specials (`checked = 2026-12-17`); 3) Integrated Eat tokens with Light, Dark, Pop, Paper, Console & Bento themes and removed the `.eat-in-deals` warm wrapper box; 4) Optimised MapLibre loading & mobile UX (`positron`/`dark` + parallel `/planet` TileJSON inlining, `computeSmartBounds`/`WA_MAX_BOUNDS`, persistent mobile map mount, floating zoom/reset/expand controls, loading overlay & WebGL fallback). Verified `tsc`, `lint`, `npm test` (127 files / 1,108 tests), `pytest` (`test_eat.py` + `test_deals.py`: 23 passed), `npm run build` (`/deals` 132 kB, `/fuel` 115 kB, `/` 165 kB), and headless Chromium checks at `390×844` and `1280×800` across all 6 explicit themes. |
| **Next up** | 1) Owner review & regular merge (never squash-merge) of the `feat/eat-map-upgrade` PR into `develop`; 2) Scheduled image-asset cron (`e5a7d7fd-e2a7-51f0-8a8d-9cb6898c68b0`) resumes on 20 Dec (~10:40 AWST) for the remaining 8 Cycle 3 assets; 3) Tackle Todo #1 (grocery catalogue expansion). |

Live site: https://pricetracker-au.vercel.app · See [SYNC-WORKFLOW.md](SYNC-WORKFLOW.md) before switching between Grok Bot and Direct Antigravity.

## What is live, by area

- **Tracking list (Dashboard, /)**: collapsible categories; category **rename** and **move product to another category** (#133); sort by Default / Biggest drop / Lowest vs usual; summary strip and This week panel on desktop; detail panel on desktop now **stays in view while scrolling** (sticky, PRO-33); phone cards expand on tap with the pencil edit at bottom left (approved look); Goal price; stale prices muted with "Last seen <date>"; new products show **"New · first price check pending"** and stay out of /manage "Needs attention" for 24 h; **Delete product** archives the product (soft delete, PRO-33) so it can be tracked again later with its history.
- **Shop links**: removing a shop link is a **soft delete** (tracked_links.removed_at, PRO-34). Re-adding the same URL restores the link and its price history.
- **Add and search (/add, dashboard search)**: paste shop links (shop detected automatically); catalogue "From our shop list"; live "Search shops" via SerpApi; starter packs; Picked for you (picker New product / Add to existing, Not interested with in-place Undo, Show more); Follow a series with Track all; This week's specials. Since PRO-33, paused shops are marked or skipped in starter packs, /add specials, catalogue search and Deals chips; search ranks trackable shops first and offers direct search links to active supported shops plus "Paste a shop link"; pasting a product URL into search offers "Track this link".
- **Compare (/compare)**: shop groups, Price vs Per unit, **Plan my trip** (approved). PRO-33 removed misleading "0/0 cheapest" and kept "No price yet" on one line.
- **Deals (/deals)**: Shops we check / Online shopping / Eat tabs (approved layout). Deal cards use one calm colour in every theme (Bento deal cards are surface-1 white since PRO-30); deal titles clamp at **3 lines** so the price and shop stay visible; tiny Pip in the footer.
- **Browser companion**: Chrome extension **v1.1.0** and a userscript (v1.1.0): remembered sign-in through scoped, revocable extension tokens (/extension/connect), floating shop panel with one-tap add and a mini price-history chart for tracked items, /privacy page, versioned download on /install, Android PWA share. Not yet published to the Chrome Web Store or Greasy Fork.
- **Other pages**: Price watch, Activity, Collection, At a shop, Perth fuel, Partner link, public profiles, CSV export/import, Bought it, Restock, AUD / ~RMB toggle, 7 theme choices (Auto, Light, Dark, Pop, Paper, Console, Bento), account settings.
- **Design**: Drop Tag icon; Pip the quokka mascot in six theme outfits; Pip scenes on the Guide, Install, 404 and empty Compare; left-facing Guide step art (PRO-30); account menu Pip.

## Recently shipped (14 Dec 2026)

| Task | What | Commits on develop |
| --- | --- | --- |
| PRO-26 | Docs consolidation: design handbook, user flows, user guide, roadmap, README docs index (#145) | ac27674 |
| PRO-30 | Pip faces the heading: left-facing Guide art (redrawn, not mirrored), seated Pip-with-phone on Install, tiny Pip in the Deals footer and account dropdown; Bento deal cards one colour; deal titles clamp 3 lines (#146, #148) | 0298d28 |
| PRO-31 | Chrome extension v1.1.0 + token connect (/extension/connect), /privacy, zip and userscript; migration 202612140001_extension_tokens.sql (#147, #149) | 85958f0 |
| PRO-32 / PRO-33 | Persona testing on prod with 4 accounts; findings fixed: product soft delete (202612140002_archived_products.sql), paused-shop handling, sticky detail panel, new-product state, Compare fixes, one-line mobile category headers, search ranking + direct shop search links (#150, #151) | 9f4f086 |
| PRO-34 | Soft delete of shop links (202612140003_soft_delete_shop_links.sql); re-adding a removed URL restores link and history; verified the price_history row count was unchanged on prod (#152) | 18b17e2 |

Note: #150 was squash-merged through GitHub and is credited to the wrong account name (see PITFALLS.md). History was not rewritten.

## Open todo (priority order)

1. **Search redesign for everyday groceries (high).** Even after ranking trackable shops first, searches like "cola" or "bananas" can return zero supported-shop results, because Google Shopping AU is dominated by independents and marketplaces for staples. Proposal:
   - **Option A (recommended first):** grow the curated catalogue (src/data/catalogue.json, ~100 items) to ~500–800 common Australian staples (drinks, fresh, dairy, snacks, pantry, baby, pharmacy) with verified **Coles, Chemist Warehouse, Kmart and Target** links beside the Woolworths/Big W ones. No API cost, instant local search, no bot risk; also improves starter packs and Picked for you for grocery users.
   - **Option B (small follow-up):** when google_shopping returns fewer than 2 active supported-shop hits, run a site-restricted query (site:coles.com.au/product OR site:kmart.com.au/product OR site:target.com.au/p OR site:chemistwarehouse.com.au/buy) through SerpApi organic search, or public retailer search endpoints, cached in product_search_cache for 24–72 h.
   - **Option C:** extension-assisted shop search: the direct shop search links lead to shop pages where the extension v1.1.0 floating Track panel works.
   - Recommendation: A, then B.
2. **"Picked for you" relevance for grocery users (high).** Snack, vegetarian and baby personas were shown dishwashing liquid, garden products, tools and car additives; only the toy collector got relevant picks. Likely helped by Option A.
3. **Crawler reliability (medium).** PRO-23 Block B: investigate the cancelled crawl runs on 10 Dec, and Coles issues (Coles sits behind Imperva; see docs/COLES.md). Planned: per-shop retry/back-off, a per-shop health line in the workflow summary, a manual "I saw it at $X" entry for shops the cloud crawler cannot reach.
4. **Pip art with a clearer left gaze (low).** The PRO-30 left-facing Guide art is mostly front-on; it needs a clearer gaze toward the heading. Regenerate, never mirror.
5. **Extension follow-ups (low).** Show the tracked state before the user clicks; 1280x800 store screenshots; note in the overlay when the chart has only one price point. Real-site testing (see caveats).
6. **Daily persona runs (ongoing, light load).** One persona at a time, 2–3 s between page loads. Per persona: log in (flag > 8 s); expand every category and note changed prices, "No price yet", "Last seen", missing thumbnails, below-goal / dropped counts; one persona search (sam "cola", vera "spinach", bella "wipes", dan "hot wheels") and check whether supported-shop results can be tracked; one rotating CRUD action per day (A add a product by link, B rename a category and Escape-cancel, C move a product and back, D set/change a Goal, E Picked for you add + Not interested + Undo, F Compare + Deals text, G delete something no longer wanted); log date, persona, actions, bugs, screenshots. Never open OzBargain or Mitre 10; don't add Woolworths/Big W links; don't bulk-edit the database.
7. **Test-data slips to fix on a later persona run.** bella's "Huggies Ultra Dry Nappies Boys Size 4" has a Chemist Warehouse link that is actually the Size 5 jumbo pack. dan's Makita 18V drill Bunnings URL was guessed and is probably not a real product page; verify it (and what the crawler reports).
8. **Roadmap items not started:** Supabase Storage thumbnail cache, Discovery Phase 1a (see ROADMAP.md).

## Decisions waiting for the owner

- Keep or remove the account-settings **"Clear price history"** button? /api/account/data with scope price-history still hard-deletes that user's own price_history rows, which conflicts with "price_history is NEVER deleted". Do not change it until she answers.
- Should the **Bento Tracking-list product cards** also use one colour? They still cycle five pastels (html[data-palette='bento'] .product-card:nth-child(5n + …) in src/app/globals.css). Left as is because she approved that page before.
- Older roadmap questions (paused shops in Picked for you, discovery topic creation, search quota, thumbnail storage privacy) are listed in ROADMAP.md.

## Owner manual steps not yet done

These are for Ruoilin to do in dashboards; give exact steps with links and button names when reminding her.

- Supabase: turn on leaked-password protection, and check the Auth redirect URLs.
- GitHub: email privacy setting.
- Vercel: add the env var AUTH_RATE_LIMIT_PEPPER.
- Optional: SUPABASE_SERVICE_ROLE_KEY for local signed-in testing.
- Optional, her choice: publish the extension to the Chrome Web Store (one-time US$5 developer fee) and the userscript to Greasy Fork. Steps were already sent; listing text is in docs/EXTENSION-STORE.md.

## Known caveats

- The extension was tested only on stand-in shop pages, not on real shop sites.
- The left-facing Pip art needs a clearer gaze (todo 4).
- Signed-in checks locally are limited: the local env lacks SUPABASE_SERVICE_ROLE_KEY, so signed-in flows were verified on production with the test accounts.
- Sign-in on prod was slow when two personas logged in at the same time (~32 s vs ~4 s alone). Watch for it; it may be the Vercel Hobby CPU limit.
- PR #1 (beta shop search page) is still open and not part of main.
