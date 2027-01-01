# Agent guide for PriceTracker

Single rules file. Live state lives in [PROGRESS.md](PROGRESS.md).

## Docs governance (anti-bloat, non-negotiable)

1. **Single source of truth.** Only `AGENTS.md` (rules) and `PROGRESS.md` (state). Never create `HANDOFF*.md`, `PLAN-YYYY-MM-DD.md` or redirect stub `.md` files.
2. **Progressive disclosure.** New sessions read only `AGENTS.md` and `PROGRESS.md`. Never scan `docs/`; open one indexed doc only when changing that area.
3. **No full reads of logs or archives.** Never read `docs/CHANGELOG.md` in full; prepend one line (`- <date> · <what>`). Ignore `docs/archive/`.
4. **Whiteboard.** `PROGRESS.md` holds current state, open bugs and 1–3 todos, under 5 KB. Delete finished items; Git is the diary.
5. **Function, not author.** Comments, commits, PR titles and docs describe behaviour. Handoff detail stays in `PROGRESS.md` or archive notes.
6. **Cap and links.** Shorten growing refs to recent or still-needed content. Check relative doc links before finishing.

## Project

Next.js 15 (App Router), Supabase (Postgres, Auth, RLS), Vercel **Hobby** (4 h Fluid CPU / 30 days; pauses if exceeded), functions pinned to `hnd1`. Live: https://pricetracker-au.vercel.app. Repo: `28CN/PriceTracker`.

## Copy and UI

- Minimal copy: layout explains the screen; optional context via `InfoTip`. Keep labels, accessible names, errors and destructive warnings.
- Everyday words; no emoji decoration. Wished-for price is **Goal**, never "Target" (once per card).
- Never hide a stale price: show it muted with `Last seen <date>`.
- Colours only via `src/app/globals.css` variables. Charts: `.pc-plot` > `.pc-canvas`, `aspect-ratio: 560/160`, never `preserveAspectRatio="none"`.
- Light, quick animations; respect `prefers-reduced-motion`. Check 390px & desktop, light & dark (7 themes for card colours/heights).
- No extra rows inflating cards. Never put Pip inside product, pick or deal cards. Regenerate Pip poses; never mirror-flip.
- Approved (do not redo unasked): Deals, navigation, mobile cards, Compare, Plan my trip, About/Guide/Install shots, landing kangaroo, easter egg.

## Code

- TypeScript strict; pure logic in `src/lib/*.ts` with Vitest tests beside it. No Prettier on whole files (use single quotes).
- Before finishing: `npx tsc --noEmit`, `npm run lint`, `npm test` (plus `pytest crawler/tests/` if `crawler/` changed).
- Crawl failures: run `npm run logs` (`crawl_events`); do not ask for screenshots.
- New shops in `crawler/pending-retailers.json`: add to `crawler/main.py` and `src/lib/retailer.ts`, then remove from the pending file.

## Database

- **Never delete or truncate `price_history`.** Soft deletes only (`archived_products`, `tracked_links.removed_at`; `price_history.link_id` is ON DELETE RESTRICT). Check FK ON DELETE on new relations touching prices.
- Schema changes: new idempotent files in `supabase/migrations/` with explicit `GRANT`s, RLS, `security invoker`, `set search_path = ''`; update `supabase/snapshot/*` and `supabase/tests/`. Never apply prod migrations here; owner applies before merge.

## Secrets and external sites

- Never commit or paste passwords, emails, tokens, keys or vault ids (use `.env.local`; names in `.env.local.example`).
- Never load OzBargain or Mitre 10 from the box, servers or tests. Keep Woolworths and Big W paused (`paused-shops.json`).
- Keep `EMAIL_ENABLED` off until a domain is verified. Prod Playwright needs `E2E_ALLOW_PROD=1` (not routine); test personas one at a time.

## Git

- Identity: `Ruoilin Li <noreply@users.noreply.github.com>` (set per checkout). Short human-style messages.
- No rebase, force-push or history rewriting; never use GitHub's squash button (squash locally).
- Work on `main` for small changes. Branch for risky, parallel, or requested work; one worker per branch; delete after merge. `*.md`-only changes skip Vercel builds.

## Working with the owner

- Voice requests: restate as a numbered list, then execute. Manual steps: exact links and button names.
- Reply in warm, concise Simplified Chinese. Docs stay in English; never invent numbers.

## Reference index (open only when needed)

- `docs/ARCHITECTURE.md` · request path, search, privacy, services, accounts, env vars
- `docs/DATABASE.md` · schema, migrations, drift check
- `docs/RELEASE.md` · branching, local tests, release to `main`
- `docs/TESTING.md`, `docs/E2E.md` · test suites
- `docs/PERFORMANCE.md` · data loading, bundle size
- `docs/DESIGN-HANDBOOK.md` · themes, cards, Deals, Pip rules
- `docs/USER-FLOWS.md`, `docs/USER-GUIDE.md` · navigation, wording
- `docs/ROADMAP.md`, `docs/ASSET-ROADMAP.md` · features, image assets
- `docs/PRICE_INSIGHT.md`, `PICKS.md`, `STARTER-PACKS.md`, `FOLLOW-SERIES.md`, `DIECAST-BOARD.md` · features
- `docs/COLES.md`, `PAUSED-SHOPS.md`, `APIFY-CRAWLER.md` · crawler & shops
- `docs/AUTH-SETUP.md`, `EMAIL.md`, `GITHUB-TOKEN.md` · auth, email, token scope
- `docs/EXTENSION-STORE.md`, `extension/README.md` · browser extension
