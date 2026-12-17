# Handoff: current state (17 Dec 2026)

## Session Handoff (read this first!)

| Field | Value |
| --- | --- |
| **Last driver** | `direct-agy` (17 Dec 2026, Everyday Grocery Catalogue, Smart Picks & Search Upgrade on `feat/grocery-catalogue-picks-upgrade`) |
| **Production (`main`)** | `17d00e9` (released 15 Dec 2026) |
| **Active branch** | `feat/grocery-catalogue-picks-upgrade` (branched from `develop` at `a04166c` and synced with `bedf7f0` after PR #156) |
| **Just completed** | Merged PR #156 (`feat/auth-account-hardening`) into `develop` (`a04166c`, followed by `bedf7f0` asset cooldown check 62h52m to 20 Dec 10:40 AWST) and completed Block 2: 1) Crawler + catalogue build support for Kmart Constructor (`ac.cnstrc.com`), The Reject Shop (`products.xml` + PDP), bare `rejectshop.com.au` host matching, accented brand normalization (`Nescafé`, `TRESemmé`), and local `/catalogue/*.webp` reuse on `--merge`; 2) Expanded `packs.json` and rebuilt `src/data/catalogue.json` (`106.4 KB`, `15` packs / `182` items / `152` active-shop items / `176` hosted `.webp` thumbnails), adding `Drinks & coffee`, `Baby care`, and `Pet care` packs and icons in `StarterPacksClient.tsx`; 3) Upgraded `rulePicks` (`src/lib/picks.ts`) and `/api/catalogue/picks` with `categoryName` loading, keyword hints, expanded AU grocery/baby/pet brands, and shopper domain affinity so grocery/snack/vegetarian/baby/pet shoppers stop receiving DIY/toy fallback picks; 4) Added free Kmart Constructor live search fallback/supplementation (`productSearch.ts`, `/api/search`), instant tokenless tracking in `ProductSearchHits.tsx`, and Reject Shop / Priceline direct links (`shopSearchLinks.ts`). Verified `pytest crawler/tests` (`151 passed`), `npx tsc --noEmit`, `npm run lint`, `npm test` (`129` files / `1,132` tests), `npm run build`, and signed-in Playwright + Axe across 48 checks (`/`, `/add`, `/deals`, `/compare` x 6 themes x `390x844`/`1280x800`: 0 overflow, 0 console/page errors, `Drinks & coffee`/`Baby care`/`Pet care` rendered 15/9/12 `.webp` thumbnails, `/api/catalogue/picks` returned 32 grocery picks for a vegetarian test profile; 0 serious/critical Axe violations on `/`, `/add`, `/deals`; 3 pre-existing `/compare` Pop contrast items queued for Block 3). |
| **Next up** | 1) Block 3: full 6-theme UI polish, crawler health & release; 2) When image quota unlocks on 20 Dec (~10:40 AWST), the active cron trigger (`e5a7d7fd-e2a7-51f0-8a8d-9cb6898c68b0`) will resume to generate the remaining 8 Cycle 3 assets (`kip-series-finder.webp`, `bob-paused-patience.webp`, `trio-weekend-trip.webp`, `ui-button-stamps.webp`, `ui-corner-botanicals.webp`, `ui-divider-ornaments.webp`, `ui-console-grid-bg.webp`, `store-promo-marquee.webp`). |

Live site: https://pricetracker-au.vercel.app · See [SYNC-WORKFLOW.md](SYNC-WORKFLOW.md) before switching between Grok Bot and Direct Antigravity.

## What is live, by area

- **Tracking list (Dashboard, /)**: collapsible categories; category **rename** and **move product to another category** (#133); sort by Default / Biggest drop / Lowest vs usual; summary strip and This week panel on desktop; detail panel on desktop now **stays in view while scrolling** (sticky, PRO-33); phone cards expand on tap with the pencil edit at bottom left (approved look); Goal price; stale prices muted with "Last seen <date>"; new products show **"New · first price check pending"** and stay out of /manage "Needs attention" for 24 h; **Delete product** archives the product (soft delete, PRO-33) so it can be tracked again later with its history.
- **Shop links**: removing a shop link is a **soft delete** (tracked_links.removed_at, PRO-34). Re-adding the same URL restores the link and its price history.
- **Add and search (/add, dashboard search)**: paste shop links (shop detected automatically); catalogue "From our shop list"; live "Search shops" via SerpApi with free live Kmart Constructor fallback/supplementation and zero-round-trip trackable hit resolution; starter packs (`15` packs including `Drinks & coffee`, `Baby care`, `Pet care`); Picked for you (domain affinity, category context, picker New product / Add to existing, Not interested with in-place Undo, Show more); Follow a series with Track all; This week's specials. Paused shops are marked or skipped across packs, specials, catalogue search, and Deals chips; search ranks trackable shops first and offers direct search links to active supported shops including The Reject Shop and Priceline plus "Paste a shop link".
- **Compare (/compare)**: shop groups, Price vs Per unit, **Plan my trip** (approved). PRO-33 removed misleading "0/0 cheapest" and kept "No price yet" on one line.
- **Deals (/deals)**: Shops we check / Online shopping / Eat tabs (approved layout). Deal cards use one calm colour in every theme (Bento deal cards are surface-1 white since PRO-30); deal titles clamp at **3 lines** so the price and shop stay visible; tiny Pip in the footer.
- **Browser companion**: Chrome extension **v1.1.0** and a userscript (v1.1.0): remembered sign-in through scoped, revocable extension tokens (/extension/connect), floating shop panel with one-tap add and a mini price-history chart for tracked items, /privacy page, versioned download on /install, Android PWA share. Not yet published to the Chrome Web Store or Greasy Fork.
- **Other pages**: Price watch, Activity, Collection, At a shop, Perth fuel, Partner link, public profiles, CSV export/import, Bought it, Restock, AUD / ~RMB toggle, 7 theme choices (Auto, Light, Dark, Pop, Paper, Console, Bento), account settings.
- **Design**: Drop Tag icon; Pip the quokka mascot in six theme outfits; Pip scenes on the Guide, Install, 404 and empty Compare; left-facing Guide step art (PRO-30); account menu Pip.

## Recently shipped (14–17 Dec 2026)

| Task | What | Commits on develop |
| --- | --- | --- |
| PRO-26 | Docs consolidation: design handbook, user flows, user guide, roadmap, README docs index (#145) | ac27674 |
| PRO-30 | Pip faces the heading: left-facing Guide art (redrawn, not mirrored), seated Pip-with-phone on Install, tiny Pip in the Deals footer and account dropdown; Bento deal cards one colour; deal titles clamp 3 lines (#146, #148) | 0298d28 |
| PRO-31 | Chrome extension v1.1.0 + token connect (/extension/connect), /privacy, zip and userscript; migration 202612140001_extension_tokens.sql (#147, #149) | 85958f0 |
| PRO-32 / PRO-33 | Persona testing on prod with 4 accounts; findings fixed: product soft delete (202612140002_archived_products.sql), paused-shop handling, sticky detail panel, new-product state, Compare fixes, one-line mobile category headers, search ranking + direct shop search links (#150, #151) | 9f4f086 |
| PRO-34 | Soft delete of shop links (202612140003_soft_delete_shop_links.sql); re-adding a removed URL restores link and history; verified the price_history row count was unchanged on prod (#152) | 18b17e2 |
| Eat Map | OzBargain coupon extraction, 36 Perth dining/delivery channels & 13 recurring specials, integrated across all themes (#155) | 35f30cf |
| Block 1 | Auth, username/slug/email/timezone hardening, UX polish, error boundaries, skip link, paused-shop warnings (#156) | a04166c |
| Block 2 | Everyday grocery/drinks/baby/pet catalogue (`15` packs, `182` items, `152` active), bare `rejectshop.com.au` crawler, Kmart Constructor fallback/supplementation, Smart Picks domain affinity (`feat/grocery-catalogue-picks-upgrade`) | Pending PR |

Note: #150 was squash-merged through GitHub and is credited to the wrong account name (see PITFALLS.md). History was not rewritten.

## Open todo (priority order)

1. **Search redesign for everyday groceries — Done in Block 2 (optional follow-up remains).** Expanded `src/data/catalogue.json` to `15` packs / `182` items (`152` active) with Kmart, The Reject Shop, and Target links alongside `Drinks & coffee`, `Baby care`, and `Pet care`; added free live Kmart Constructor fallback/supplementation in `/api/search` and Reject Shop / Priceline direct shop links. Remaining future follow-up when run from a residential IP / Playwright session: enrich Coles and Chemist Warehouse links in `packs.json` where bot walls block datacentre fetches.
2. **"Picked for you" relevance for grocery users — Done in Block 2.** `rulePicks` and `/api/catalogue/picks` now infer shopper domain affinity from product titles, `categories.name`, and tracked retailers so grocery/snack/vegetarian/baby/pet shoppers receive everyday picks instead of tools, car care, or toys.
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
