# Browser tests (Playwright)

A small suite that opens the site in Chrome and checks what a visitor sees.
It reads only; nothing is written to production.

## Run it

```bash
npm i
scripts/local-test.sh e2e   # whole suite, against a local server (see RELEASE.md)
npx playwright test e2e/theme.spec.ts --project=desktop
npm run e2e:report          # open the HTML report
```

The report and traces go to `node_modules/.cache/pricetracker-e2e/` (not committed).

## Environment variables

| Variable | Default | What it does |
| --- | --- | --- |
| `E2E_BASE_URL` | `http://localhost:3100` | Site to test. The live site is refused unless `E2E_ALLOW_PROD=1` |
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
| `smoke.spec.ts` | Signed-in regression smoke for `/`, `/watch`, `/collection`, `/compare`, `/today`, and `/fuel`: asserts each page's main heading is visible, the document is not stuck on `Loading…`, `<main>` is non-empty, no sideways scroll, and no console/page errors. Runs against the sample session (no secrets) in both `mobile` and `desktop`, plus an optional real-account check when `E2E_USER` and `E2E_PASSWORD` are set |
| `sample.spec.ts` | Dashboard, `/watch`, `/compare`, Plan my trip in all 7 themes; bottom nav at 390; expanded card and detail panel at 1280; Price lately, Sale calendar, Buy now rows; the Buy now / Wait pill on the chart |
| `theme.spec.ts` | Theme picker: choose each of the 7, reload, it stays (`data-palette`, `localStorage`) |
| `writes.spec.ts` | Starter packs with Undo, search to track, follow a series, Bought it |
| `signed-clickthrough.spec.ts` | End-to-end signed-in click-through at 390 and 1280: dashboard sort, Compare per unit, `/today`, `/fuel`, AUD / ~RMB toggle, Woolworths half-price hint, `/collection` (disposable `ptbot-test-` item), Plan my trip, Partner view (create, verify, confirm Turn off, verify 404), and light/dark/pop theme + axe pass. Reuses one saved session (`storageState`, serial, `--workers=1`) and cleans up all test data afterwards |

Checks on every page and viewport:

- no sideways scroll (`scrollWidth - innerWidth <= 0`);
- no console or page errors (favicon, `vercel.live` and map tiles are ignored);
- axe-core (WCAG 2 A and AA): fails on `serious` or `critical` only, and the full list is attached
  to the report. Axe runs for `light`, `dark` and `pop`; the other themes get the first two checks.

`ozbargain.com.au` and `mitre10.com.au` are blocked in every test (`page.route` abort). The Deals
page shows their items from our own site; their images are blocked and not counted as errors.
Motion is set to reduced, so animations never make a check flaky.

## Skipped

- `writes.spec.ts`, `signed-clickthrough.spec.ts`, and the real-account block in `smoke.spec.ts` skip with a reason unless `E2E_USER` and `E2E_PASSWORD` are set. They run in the desktop project only (run signed-in suites with `--workers=1` so `/login` is hit at most once via cached `storageState`). Starter packs, follow a series, Bought it, and `signed-clickthrough.spec.ts` clean up after themselves; search to track leaves one tracked item on the test account.
- The side panel test and the Buy now / Wait pill test skip at 390 (the panel is wide-screen only).

## Known failures

Real app problems the suite found are in [E2E-FINDINGS.md](E2E-FINDINGS.md), so their tests stay
red until the fix lands. Test-side fixes go in `e2e/`; app fixes are separate pull requests.

## CI

`.github/workflows/e2e.yml` builds and starts the app inside the CI job and runs `public.spec.ts` and
`theme.spec.ts` against it (pull requests that touch the app, or manual start). It never calls the live site,
is `continue-on-error`, and is not a required check. The HTML report is uploaded as the `e2e-report` artifact.
The sample-list and signed-in suites run on the box: `scripts/local-test.sh e2e --signed`.
