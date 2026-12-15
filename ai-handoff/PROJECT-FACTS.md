# Project facts (long-lived)

## Project

- Repo: https://github.com/28CN/PriceTracker (public). Portfolio project.
- Branches: develop (integration, Vercel preview only) and main (production).
- Live: https://pricetracker-au.vercel.app

## Tech stack (package.json, Node 22.x)

- Next.js ^15.5.29 (App Router), React ^18.3.1, TypeScript ^5.5.4 (strict).
- Supabase: @supabase/supabase-js ^2.45.4, @supabase/ssr ^0.12.7; pg ^8.23.1 for direct SQL.
- UI: lucide-react ^1.57.0 (icons), maplibre-gl ^6.20.0 (Eat and fuel maps), sharp ^0.35.5 (/api/thumb resizing).
- Other: zod ^4.6.7 (validation), ai ^7.0.184 (Vercel AI SDK, optional Picks re-rank behind AI_PICKS_ENABLED), libphonenumber-js, svix (Resend webhooks), undici.
- Tests: vitest ^4.1.12, @playwright/test ^1.65.2, @axe-core/playwright; ESLint 8.
- No framer-motion (removed to keep phone JS lean).
- Python crawler: crawler/ (Playwright), requirements in crawler/requirements.txt.

## Hosting

- Vercel project pricetracker-au, team shingsino-2481s-projects, **Hobby plan**. Functions pinned to hnd1 (Tokyo) in vercel.json.
- Hobby allows 4 h of Fluid Active CPU per 30 days; going over pauses the site. **Release in batches.**
- vercel.json ignoreCommand = scripts/vercel-ignore.sh: only main and develop build; docs/tests/CI/crawler/supabase/scripts-only changes are skipped. Add [preview] to a commit message to force a feature-branch preview.
- No Vercel cron jobs. Scheduling is pg_cron in Supabase plus GitHub Actions.

## Database and auth (Supabase)

- Supabase project yvvreaqbxzcemvgimbpa, region Tokyo. Postgres + Auth (username/password accounts; email optional and off).
- Schema source of truth: supabase/migrations/ (idempotent files). supabase/snapshot/ holds columns, policies, indexes and function privileges for the CI drift check; supabase/tests/ holds pgTAP tests.
- RLS on user tables; explicit GRANTs; the demo account is read-only.
- Read-only SQL locally: node scripts/db.mjs "select 1" (needs SUPABASE_DB_URL). It refuses destructive statements.
- Scheduler: pg_cron job pricetracker-hourly (:00) calls public.scheduled_tick(), which calls /api/internal/scheduled with a Vault secret; claim_scheduled_work() decides what is due.

## External services, APIs and tools

- **SerpAPI**: live shop search (POST /api/search, google_shopping, AU). Limits: 5/day/user, 30/month/user, 8/day site-wide; 24 h cache in product_search_cache.
- **OzBargain feeds**: deals (crawler/deals.py) and Eat fast-food feeds (crawler/eat.py), fetched by the fetch-deals GitHub Action from GitHub's side. Do not load OzBargain from the box or tests.
- **WA FuelWatch**: Perth fuel prices (/fuel).
- **Resend**: email, disabled (EMAIL_ENABLED) until a custom sending domain is verified.
- **Kmart**: prices via Kmart's search API (Constructor.io) since the site blocks crawlers.
- **Crawler**: crawler/main.py (Python + Playwright). Cloud run in GitHub Actions; local Windows scheduled task on the owner's computer (scripts/crawl-background.ps1, scripts/register-tasks.ps1) for shops the cloud run cannot reach.
- **Chrome extension**: extension/ v1.1.0 (Manifest V3), built by scripts/build-extension.mjs into public/pricetracker-extension.zip. Userscript: userscript/pricetracker.user.js v1.1.0. Not published to stores yet.
- **Local AI tools used in development**: Google Antigravity CLI (Gemini, Claude and image generation pools), Cursor, Grok Bot. Not part of the runtime.

## GitHub Actions workflows (.github/workflows/)

| Workflow | Trigger | Purpose |
| --- | --- | --- |
| ci.yml (Application checks) | PRs; pushes to main and develop | types, lint, unit tests, build, Python tests, schema drift, pgTAP |
| e2e.yml (Browser tests) | PR / dispatch | builds the app in the job, runs public and theme specs; not required |
| crawl-prices.yml | cron 30 6 * * 1 and 30 6 * * 4 UTC (fallbacks); dispatch | product price crawl |
| fetch-deals.yml | cron 41 */3 * * * UTC (fallback); dispatch | OzBargain deals + Eat feeds; mainly dispatched by the scheduler |
| find-series.yml | cron 17 21 * * * UTC | Follow a series: new products in shops |
| send-emails.yml | cron */10 * * * * | drains the email outbox; exits quickly while email is off |

## Environment variable names (values never in the repo)

From .env.local.example: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_DB_URL, NEXT_PUBLIC_SITE_URL, AUTH_RATE_LIMIT_PEPPER, BOOTSTRAP_ACCOUNT_TOKEN, BOOTSTRAP_ADMIN_EMAIL, RESEND_API_KEY, RESEND_FROM_EMAIL, RESEND_WEBHOOK_SECRET, EMAIL_WORKER_SECRET, GITHUB_TOKEN, GITHUB_OWNER, GITHUB_REPO, GITHUB_WORKFLOW_ID, GITHUB_REF, SERPAPI_API_KEY, DEMO_ACCOUNT_PASSWORD, EMAIL_ENABLED, NEXT_PUBLIC_EMAIL_ENABLED, SCHEDULER_SECRET, AI_PICKS_ENABLED, and optional crawler settings CRAWL_RETAILERS, CRAWL_SKIP_RETAILERS, CRAWL_HEADLESS, CRAWL_BROWSER_MODE, CRAWL_BROWSER_PATH, CRAWL_BROWSER_PROFILE, CRAWL_STEALTH, CRAWL_SAVE_SNAPSHOTS, CRAWL_PROXY, CRAWL_PROXY_USERNAME, CRAWL_PROXY_PASSWORD.
GitHub Actions secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, optional CRAWL_PROXY*; variable SITE_URL. CI repository variables: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY.

## Shops

- Tracked shops include Coles, Woolworths, Kmart, Target, Big W, Toymate, Toyworld, Bunnings, Chemist Warehouse and JB Hi-Fi (the list the design handbook gives for Deals "Shops we check"). Online deals: Amazon AU, eBay, Temu, AliExpress, Kogan.
- The extension and userscript run on many more AU shop sites (The Reject Shop, Myer, David Jones, Catch, Toys R Us, Best & Less, Priceline, TerryWhite Chemmart, Repco, Supercheap Auto, Autobarn, Officeworks, Harvey Norman, The Good Guys, Dan Murphy's, Petbarn, ...).
- **Paused:** Woolworths and Big W (since 2026-12-08, site offline after a cyber-attack), via paused-shops.json at the repo root.

## Data model summary (from migrations)

- Core: categories, products, tracked_links (shop URLs per product; removed_at = soft-deleted link), price_history (append-only; link_id ON DELETE RESTRICT), crawl_events, crawl_jobs, app_settings.
- Soft deletes: archived_products (product_id, owner_id, archived_at) marks a deleted product; tracked_links.removed_at marks a removed link.
- Accounts: profiles, account_private, user_security, user_roles, notification_preferences, privacy_consents, user_preferences (theme etc.), auth_rate_limits, email_* tables.
- Features: retailer_promo_cycles, product_search_cache, product_search_usage, ozb_deals, ozb_feed_status, ozb_refresh_state, deal_brand_prefs, eat_deals, eat_feed_status, scheduled_tasks, series_finds, share_links (Partner link), purchases (Bought it), collection_marks, trip_runs, trip_run_items, fx_rates, fuel_prices, fuel_refresh_state, pick_dismissals, extension_tokens (ptx_ tokens for the extension).
- Views: price_link_stats, price_link_daily, latest prices.

## Testing

- scripts/local-test.sh check — tsc, lint, unit tests, production build.
- scripts/local-test.sh start — local server on http://localhost:3100 (PT_PORT to change).
- scripts/local-test.sh e2e — public-page browser tests; add --signed for signed-in suites.
- scripts/local-test.sh shots — phone and desktop screenshots in /tmp/shots. scripts/local-test.sh stop.
- Before finishing any change: npx tsc --noEmit, npm run lint, npm test.

## Git and release workflow

1. git checkout develop && git pull; branch feat/... or fix/... from develop.
2. Test locally with scripts/local-test.sh. Commit as Ruoilin Li <noreply@users.noreply.github.com>, human-style messages.
3. Push the branch and open a PR **into develop**. Wait for CI (Application checks) green.
4. **Squash locally** (never GitHub's squash button): git checkout develop && git pull; git merge --squash <branch>; commit as Ruoilin Li; push develop; close the PR with a note saying it was merged.
5. Release about once a day or per finished, tested set: check out develop, run scripts/local-test.sh check (and e2e --signed if possible); make sure new migrations are already applied to production; merge develop into main with a merge commit: git checkout main && git pull && git merge --no-ff develop (as Ruoilin Li) && git push origin main.
6. Check production once: /, /login, /deals, /watch.
- Hotfixes may branch from main, go to main, then merge main back into develop.
