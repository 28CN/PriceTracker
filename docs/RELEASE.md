# Release workflow

The site runs on Vercel's free Hobby plan, which allows 4 hours of Fluid Active CPU
every 30 days. Going over pauses the whole site. Almost all of our usage used to come
from testing the live site and from deploying after every small merge. So:
**test on our own machine, batch the changes, and deploy to production about once a day.**

## The branches

| Branch | What it is | Vercel |
| --- | --- | --- |
| `feat/...`, `fix/...` | One change. Branch from `develop`. | No build (see below) |
| `develop` | Integration branch. Finished, reviewed changes pile up here. | Preview build only. Never the live site |
| `main` | What visitors see. | Production deploy |

## Day to day

1. `git checkout develop && git pull`, then branch: `git checkout -b feat/short-name`.
2. Build it and test it locally (next section). Do not use the live site to test.
3. Open a pull request **into `develop`**. Wait for CI (`Application checks`). Squash-merge it
   with the head SHA matching. 2 to 4 human-style commits per PR, no rebase, no force-push.
4. Repeat. Merging into `develop` builds one preview at most; it does not touch production.
5. **Release** about once a day, or when a set of features is finished and tested together:
   - On the box, check out `develop`, run `scripts/local-test.sh check` and
     `scripts/local-test.sh e2e --signed`, and look at the screenshots.
   - Apply any new database migrations to production first (they are never applied by the agents'
     feature PRs; see `ai-handoff/AGENT-HANDOFF.md`).
   - Open a pull request `develop` into `main`. When CI is green, **merge it with a merge commit**
     (not squash), using the head SHA, so `develop` and `main` keep a shared history and the next release
     only lists new work.
   - Check production once: `/`, `/login`, `/deals`, `/watch`.
6. Hotfixes may go straight to `main` (branch from `main`, PR into `main`), then merge `main` back into
   `develop`.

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
