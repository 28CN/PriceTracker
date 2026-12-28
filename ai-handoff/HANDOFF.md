# Handoff: current state (27 Dec 2026)

## Session Handoff (read this first!)

| Field | Value |
| --- | --- |
| **Last driver** | `direct-agy` (27 Dec 2026, `feat/default-theme-perf-polish`) |
| **Production (`main`)** | `d67da7a` (Diecast Hunt Board V5); follow-up PR pending/merged on `feat/default-theme-perf-polish` (see `git log -n 5 --oneline`) |
| **Active branch** | `feat/default-theme-perf-polish` |
| **Just completed** | Upgraded Default `Light` / `Dark` / `Auto` themes (`html:not([data-palette])`) with unified `:root` tokens, 3-tier elevated surfaces (fixing flat grey-on-grey `/deals` cards & white-on-white search input), recessed segmented tracks, crisp `--surface-2` inactive count pills, brand-tinted Drop-Tag / neutral summary sparkline, subtle ambient glow + micro-grain, and full WCAG AA contrast while keeping all 4 custom palettes (`Pop`, `Paper`, `Console`, `Bento`) untouched. Fixed intermittent React `#418` streaming hydration race (removed head `<meta>` append from `themeBootstrapScript`, moved `PageTransition` to a zero-DOM sibling, wrapped `RootLayout` `{children}` in `<Suspense>`, which also addresses the `#418` CI flake seen on PR `#198`). Anchored phone `.notifications-panel` inside `.topbar`. Split `/deals` (`EatBoardLazy` + `O(D+R)` `Map` lookups: `133 kB → 122 kB` First Load JS, `−11 kB`) and `/hunt` (on-demand `ImageLightbox`, memoised `DiecastCard`, `useDeferredValue`: `121 kB → 120 kB`), merged `diecastHidden`/`savedComparisons`/`fuel` into cached `fetchLayoutPreferences` (`2 → 1` `user_preferences` reads on `/hunt`, `/comparisons`, `/fuel`), and extended `bundleGuard.ts`. Verified `162/162` Vitest files (`1,379` tests), `14/14` `e2e/theme.spec.ts` (0 flaky), `8/8` `e2e/visitor.spec.ts`, and `FAILURES=0 AXE_BLOCKING=0` across all 192 local route × viewport × theme checks. |
| **Next up** | **For Grok Bot when quota resets:** start with `git pull --ff-only origin main` (or check the open PR from `feat/default-theme-perf-polish` if branch protection blocked direct push), read `docs/CHANGELOG.md` + `git log --oneline d67da7a..HEAD` before editing. Note that the React `#418` hydration fix here resolves the CI flake that hit PR `#198`, and mobile `.notifications-panel` anchoring uses the same class names. For Diecast: Watcher runs automatically Mon/Wed/Fri 08:00 AWST (`gemini-3.5-flash-lite` + Interactions API live Search, `MAX_GEMINI_CALLS_PER_RUN = 1`). |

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
