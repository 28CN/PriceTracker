# Browser tests (Playwright)

A small suite that opens the site in Chrome and checks what a visitor sees.
It reads only; nothing is written to production.

## Run it

```bash
npm i
npm run e2e                 # whole suite, against the public site
npx playwright test e2e/theme.spec.ts --project=desktop
npm run e2e:report          # open the HTML report
```

The report and traces go to `node_modules/.cache/pricetracker-e2e/` (not committed).

## Environment variables

| Variable | Default | What it does |
| --- | --- | --- |
| `E2E_BASE_URL` | `https://pricetracker-au.vercel.app` | Site to test |
| `E2E_CHROME` | `/usr/bin/google-chrome` | Chrome to launch (`--no-sandbox`). On CI, unset means Playwright's own Chromium |
| `E2E_LOCAL` | unset | `1` builds and starts the app on port 3100 (`next build && next start`) and tests that. The sample list needs the Supabase env in `.env.local` |
| `E2E_USER`, `E2E_PASSWORD` | unset | A **throwaway test account**. Turns on the write tests |

Never put credentials in a file or in the workflow.

## What runs

Two Chromium projects: `mobile` (390×844) and `desktop` (1280×900). A `setup` project
enters the sample list once per run with the button on `/` (form action `/demo`), because that
sign-in is rate limited. The sample list is read-only.

| File | Covers |
| --- | --- |
| `public.spec.ts` | Home, `/deals`, `/eat` (redirect), `/install`, `/login`, `/register`, a bad `/s/<token>` (404 and `noindex`), in all 7 themes |
| `sample.spec.ts` | Dashboard, `/watch`, `/compare`, Plan my trip in all 7 themes; bottom nav at 390; expanded card and detail panel at 1280; Price lately, Sale calendar, Buy now rows; the Buy now / Wait pill on the chart |
| `theme.spec.ts` | Theme picker: choose each of the 7, reload, it stays (`data-palette`, `localStorage`) |
| `writes.spec.ts` | Starter packs with Undo, search to track, follow a series, Bought it |

Checks on every page and viewport:

- no sideways scroll (`scrollWidth - innerWidth <= 0`);
- no console or page errors (favicon, `vercel.live` and map tiles are ignored);
- axe-core (WCAG 2 A and AA): fails on `serious` or `critical` only, and the full list is attached
  to the report. Axe runs for `light`, `dark` and `pop`; the other themes get the first two checks.

`ozbargain.com.au` and `mitre10.com.au` are blocked in every test (`page.route` abort). The Deals
page shows their items from our own site; their images are blocked and not counted as errors.
Motion is set to reduced, so animations never make a check flaky.

## Skipped

- `writes.spec.ts` skips with a reason unless `E2E_USER` and `E2E_PASSWORD` are set. It runs in the
  desktop project only. Starter packs, follow a series and Bought it clean up after themselves;
  search to track leaves one tracked item on the test account. These tests have not been run yet.
- The side panel test and the Buy now / Wait pill test skip at 390 (the panel is wide-screen only).

## Known failures

Real app problems the suite found are in [E2E-FINDINGS.md](E2E-FINDINGS.md), so their tests stay
red until the fix lands. Test-side fixes go in `e2e/`; app fixes are separate pull requests.

## CI

`.github/workflows/e2e.yml` runs on manual start and on push to `main`, against the production
URL. It is `continue-on-error`, not a required check, and uses no secrets. The HTML report is
uploaded as the `e2e-report` artifact. A push to `main` can run before Vercel finishes deploying.
