# Release workflow

The site runs on Vercel's free Hobby plan, which allows 4 hours of Fluid Active CPU
every 30 days. Going over pauses the whole site. Almost all of our usage used to come
from testing the live site and from deploying after every small merge. So:
**test on our own machine, batch the changes, and deploy to production about once a day.**

## The branches

| Branch | What it is | Vercel |
| --- | --- | --- |
| `main` | What visitors see. Day-to-day work lands here, directly or through a pull request. | Production deploy |
| `feat/...`, `fix/...` | One change, when a branch is needed. Branch from `main`. | No build unless `[preview]` is in the commit message |
| `develop` | Older integration branch. Still present; CI still runs on pushes to it. Not the daily release path. | Preview build only. Never the live site |

Do not delete `develop` as part of ordinary work.

## Day to day

1. `git checkout main && git pull`. For a small, clean change, work on `main`. For a larger or riskier change, `git checkout -b feat/short-name`.
2. Build it and test it locally (next section). Do not use the live site to test.
3. If you used a branch, open a pull request **into `main`**. Wait for CI (`Application checks`). Prefer a merge commit or a local squash; do not use GitHub's squash button. No rebase, no force-push.
4. Apply any new database migrations to production first. Working sessions never apply production migrations; the owner does that before merge. See `docs/DATABASE.md`.
5. After a production deploy, check `/`, `/login`, `/deals`, `/watch` once.
6. Hotfixes go to `main`. If `develop` is still used for a preview, merge `main` back into `develop` afterwards so the branches do not drift further.

Never delete `price_history` or any price data. Database changes only through migrations with explicit
`GRANT`s and RLS.

## Test locally first

One-time setup on the box (already done on the shared box):

- `~/.config/pricetracker/local.env`, mode 600, outside the repo, never printed or committed. It holds
  `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (the public key) and optionally
  `SUPABASE_SERVICE_ROLE_KEY`, `DEMO_ACCOUNT_PASSWORD`, `AUTH_RATE_LIMIT_PEPPER`. See `.env.local.example` for names.
  Without the service-role key and demo password, the sample-list button does not work locally; use `--signed` instead.
- `/workspace/notes-pro18/tester.cred`, mode 600, `username=` and `password=` of the throwaway test account.
  Used only with `--signed`.

Commands (`scripts/local-test.sh`):

```bash
scripts/local-test.sh check                 # tsc, lint, unit tests and a production build
scripts/local-test.sh start                 # build if source changed, start on http://localhost:3100
scripts/local-test.sh e2e                   # public-page browser tests against the local server
scripts/local-test.sh e2e --signed          # also the signed-in suites with the tester account
scripts/local-test.sh e2e e2e/theme.spec.ts --project=desktop   # extra arguments go to Playwright
scripts/local-test.sh shots                 # phone and desktop screenshots in /tmp/shots
scripts/local-test.sh stop
```

It talks to the real Supabase (reads, plus the tester account's own writes), but the app code runs
locally. The script removes `GITHUB_TOKEN`, `SERPAPI_API_KEY`, `RESEND_API_KEY` and turns email off, so
a local server cannot start workflows, spend search quota or send mail. If port 3100 is taken by
another checkout, use `PT_PORT=3101 scripts/local-test.sh ...`.

`playwright.config.ts` refuses to run against `pricetracker-au.vercel.app` unless `E2E_ALLOW_PROD=1`.
Do not set it for routine work. For a rare production check, open a few pages by hand.

## CI

- `Application checks` (`ci.yml`) runs on every pull request and on pushes to `main` and `develop`:
  types, lint, unit tests, build, Python tests, schema drift.
- `Browser tests` (`e2e.yml`) builds and starts the app inside the CI job and runs the public-page and theme
  specs against it. It never calls the live site. It needs repository variables `SUPABASE_URL` and
  `SUPABASE_PUBLISHABLE_KEY` (both public values) and skips itself without them. It is not a required check.
  The sample-list and signed-in suites run locally with `scripts/local-test.sh e2e --signed`.

## Keeping Vercel quiet

- `vercel.json` has `ignoreCommand: bash scripts/vercel-ignore.sh`. Only `main` and `develop` are built.
  Feature branches are skipped; add `[preview]` to the last commit message to force one.
  Changes that touch only docs, tests, CI files, `crawler/`, `supabase/` or `scripts/` are skipped on
  `main` and `develop` too, so those merges deploy nothing.
- Preview deployments have no `GITHUB_TOKEN`, `GITHUB_REPO`, `GITHUB_WORKFLOW_ID`, `GITHUB_REF` or
  `SERPAPI_API_KEY` (they are Production-only in Vercel), so visiting a preview cannot start crawls or spend
  search quota. There are no Vercel cron jobs; the schedule is `pg_cron` in Supabase calling the production
  URL, and GitHub workflows (`crawl-prices`, `fetch-deals`, `find-series`, `send-emails`).
- `/robots.txt` disallows crawlers, and `/api/thumb` keeps resized pictures in memory.
- To see usage: Vercel dashboard, Usage, Fluid Active CPU. Vercel emails at 75% and 90%.
