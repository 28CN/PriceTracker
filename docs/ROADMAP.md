# PriceTracker Roadmap

**Date:** 1 Jan 2027  
**Live site:** <https://pricetracker-au.vercel.app>  
**Current state and open bugs:** [PROGRESS.md](../PROGRESS.md)

## Plain-language summary

PriceTracker helps everyday Australian shoppers track prices across local stores, spot genuine sales, and compare rival shops.

Live today: the watchlist, seven themes, price insights, one-tap tracking, the Chrome extension and userscript, Picked for you, Deals, Compare, and the optional Diecast Hunt Board.

## Operating cadence

- Test locally first (`scripts/local-test.sh`). Do not use the live site for routine checks.
- Production is `main`. See [RELEASE.md](RELEASE.md). The `develop` branch still exists; it is no longer the daily integration branch.
- `price_history` is append-only. The owner applies schema migrations to production before merge.
- Protect the Vercel Hobby plan (4 hours of Fluid Active CPU per 30 days).

## Decisions still in force

These came out of the December discovery review and still guide later work:

- Discovery stays rules-first. Optional model help, if added later, runs offline per topic. No live chat as the main design.
- No impression logging, vector embeddings, or `pg_trgm` at this data size.
- Phase 1a uses existing tables (interest chips, follows, starter packs). Shared pool tables (`discovery_topics` / `discovery_items`) wait until 1a shows real demand.
- Score a shared pool by indexed topic lookup with candidate caps, not by scanning every row on each request.
- Keep `pick_dismissals` for catalogue picks. A later pool needs a URL or item key plus topic/brand.
- Keep the 24 h search-cache freshness for prices. Longer-lived topic metadata, if added, is stored separately.
- Keep hiding paused Woolworths and Big W items in Picked for you unless the owner decides otherwise.
- A shared topic table, if built, needs demand thresholds, short normalised keys, no user IDs, and rate limits. Check SerpApi terms before storing shared shopping results.
- Distinguish the price crawler (`crawler/main.py`) from the series finder (`scripts/finds/run.mjs`) when describing which shops CI can reach.
- A later “describe what you want” helper must use the same quota and write path as the search button.

## Done (high level)

- Core tracking, stale-price labels, usual price, discount verdicts, Price watch, Compare, Activity, Collection, At a shop, Perth fuel, Partner link, CSV, currency toggle, seven themes.
- Category rename/move, Picked for you picker, Not interested + Undo, Show more.
- Stable card heights and thumbnails. Drop Tag icon and Pip scenes on low-frequency pages.
- `/track`, PWA share, Chrome extension through v1.2.0, userscript fallback.
- Woolworths and Big W paused. Docs consolidated under `docs/` with `AGENTS.md` and `PROGRESS.md` as the startup pair.
- Diecast Hunt Board (optional) and the AU release watcher.

## Now

1. **Persona walk-throughs** on ordinary tasks (add, rename, move, delete, Goal, Compare, Deals). Credentials stay outside the repo.
2. **Pip Guide art** with a clearer left gaze. Regenerate; never mirror-flip.
3. **Crawler reliability:** per-shop retry/back-off (partly shipped) and a labelled manual “I saw it at $X” entry for shops the cloud crawler cannot reach. See `docs/COLES.md`.
4. **Bento Tracking-list card colour:** owner decision pending (one colour vs cycling pastels).

## Next

1. **Supabase Storage thumbnail cache** so cards stay fast when shop CDNs block hotlinks. Keep files small (about 10–40 KB). Skip unreachable Woolworths/Big W hosts while paused.
2. **Discovery Phase 1a** (no migration): interest chips and a “What do you want to track?” box on existing follows, catalogue, cache, and deals.
3. **Price-hint accuracy:** audit `Price lately` and `Smaller pack` against real history.

The Chrome extension already has shared login, a floating Track button, and a tracked-item panel. Store publishing is the owner’s choice (`docs/EXTENSION-STORE.md`).

## Later

1. **Discovery Phase 1b** — shared pool tables, owner-applied migration, privacy and abuse guards, 30-day inactivity expiry. Never delete `price_history`.
2. **Optional offline topic normaliser** — only if 1a/1b show noisy titles; daily Action, hard cap, rules fallback.
3. **“Describe what you want”** — only after outside users; same quota path as search.
4. **Chrome Web Store and Greasy Fork** — owner decision.
5. **Re-enable Woolworths and Big W** after a stable week (`docs/PAUSED-SHOPS.md`). **Email alerts** after a verified sending domain (`docs/EMAIL.md`).

## Open decisions

1. Keep hiding paused-shop picks (current behaviour) or show them with a badge?
2. For a future shared pool, create a topic only on Follow or add (recommended), or on any typed search?
3. If outside users grow, keep SerpApi at 8/day site-wide or revisit a paid tier?
4. Thumbnail Storage: public-read bucket with content-hash names (recommended for non-private shop photos) or signed URLs?
5. Keep or remove the account **Clear price history** button? It still hard-deletes that user’s own `price_history` rows. Do not change it until the owner answers.

## Related docs

- [RELEASE.md](RELEASE.md) — local tests, `main`, and Vercel CPU protection
- [DESIGN-HANDBOOK.md](DESIGN-HANDBOOK.md) — themes, cards, Deals, Pip
- [USER-FLOWS.md](USER-FLOWS.md) — navigation and journeys
- [USER-GUIDE.md](USER-GUIDE.md) — shopper how-to
- [PAUSED-SHOPS.md](PAUSED-SHOPS.md) — Woolworths and Big W
- [COLES.md](COLES.md) — Coles price source
- [EMAIL.md](EMAIL.md) — email flag
- [PERFORMANCE.md](PERFORMANCE.md) — measured timings
- [TESTING.md](TESTING.md) — automated tests
- [CHANGELOG.md](CHANGELOG.md) — shipped changes
- [PROGRESS.md](../PROGRESS.md) — current state and todos
