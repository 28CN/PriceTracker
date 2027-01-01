# E2E findings

Found by the Playwright suite ([E2E.md](../E2E.md)) on 6 Dec 2026, run from a Linux box with Chrome
against `https://pricetracker-au.vercel.app` (the sample list for signed-in pages), in the final
full run. Every item is a WCAG 2 A/AA failure reported by axe-core as `serious`; the suite found
no horizontal overflow, no console errors and no page errors on any page, theme or viewport.
Contrast figures are the ones axe measured (needs 4.5:1 for normal text).

Nothing here was fixed in this task (`src/` was out of scope). Each item is a small fix for its own PR.

| # | Severity | Where | Problem |
| --- | --- | --- | --- |
| 1 | Medium | Not-found page, Dark theme | Unreadable text |
| 2 | Medium | `/deals`, Pop theme | Tab counts unreadable |
| 3 | Medium | Every page, Light theme | Active nav item low contrast |
| 4 | Medium | Dashboard at 390, all themes | Picks row cannot be reached by keyboard |
| 5 | Low | Light theme | White text on the brand button, 4.4:1 |
| 6 | Low | Light theme | Green chips and pills, 4.29:1 |
| 7 | Low | Light theme | Smaller grey text on a few pages |
| 8 | Low | Dashboard, any theme | Loading placeholders have a label they may not carry |

## 1. Not-found text unreadable in Dark (Medium)

- Page: `/s/<invalid token>` (any unknown address). Viewports: 390 and 1280. Theme: Dark.
- What happens: text is `#000000` on `#323734`, contrast 1.73. Next's default 404 page keeps its own text colour, the app paints the page dark.
- Selector: `p` inside the 404 body.
- Suggested fix: add `src/app/not-found.tsx` that uses the theme variables (and a link home). The page already returns 404 with `noindex`.

## 2. `/deals` tab counts unreadable in Pop (Medium)

- Page: `/deals` and `/deals?tab=eat`. Viewports: 390 and 1280. Theme: Pop.
- What happens: the number next to Shops, Online and Eat is `#4d4d4d` on `#111111`, contrast 2.23.
- Selector: `#deals-tab-shops > .deals-count` (same for `online`, `eat`).
- Suggested fix: `.deals-count` uses `background: var(--line)`, which is `#111111` in Pop (globals.css, Pop block). Give Pop (and any theme with a dark `--line`) a lighter count background, or use `--surface-2`.

## 3. Active nav item in Light (Medium)

- Pages: every page with the top bar (1280) or bottom bar (390): home, Deals, Install, Compare, dashboard.
- What happens: the active link label is `#6677a8` on `#e7eaf4`, contrast 3.66 (4.12 to 4.14 on the 390 bottom bar, 12px). The same pairing is used by the active Compare shop group chip (`.compare-group.is-active`, 3.66) and the highlighted rows on Install (`.phone-row.is-highlight > span`, 3.66, 12px bold).
- Selectors: `.main-nav-top .is-active[aria-current="page"] > span:nth-child(2)`, `.main-nav-bottom .is-active[aria-current="page"] > span:nth-child(2)`, `.compare-group.is-active`, `.phone-row.is-highlight > span`.
- Suggested fix: use the darker `--accent` (`#596b9c`) for text on `--accent-soft`. Check it gives 4.5:1 before shipping.

## 4. Picks row cannot be scrolled by keyboard at 390 (Medium)

- Page: dashboard (sample list), 390 wide, all themes.
- What happens: "Picked for you" scrolls sideways but has nothing focusable inside, so keyboard users cannot scroll it (axe `scrollable-region-focusable`).
- Selector: `.PicksForYou_grid__*` (`src/components/PicksForYou.module.css`, `.grid`).
- Suggested fix: give the scroller `tabindex="0"`, `role="region"` and an `aria-label` such as "Picked for you", or make each card a link or button.

## 5. Primary button text 4.4:1 in Light (Low)

- Pages: home, Login, Register (and every `.button.primary`). Viewports: 390 and 1280. Theme: Light.
- What happens: white on `#6677a8` is 4.4:1 at 13px regular.
- Selector: `.primary` (for example `form.auth-form button.primary`, home "Start tracking").
- Suggested fix: use `--accent` (`#596b9c`) as the primary button background in Light, or make the label bold and 14px or larger.

## 6. Green chips and pills 4.29:1 in Light (Low)

- Pages: dashboard, Price watch. Viewports: 390 and 1280. Theme: Light.
- What happens: `#477a65` on `#e7f1ec`, 12px.
- Selectors: `.category-deals` (inside `.tone-teal` and `.tone-mint` headers), `.goal-line.is-at-goal .goal-line-text > span`, `.verdict-pill.tone-good`, `.watch-tag.is-success`, `.watch-chip-count` in `a[href$="#buy"]`.
- Suggested fix: a slightly darker green text token for the success tone.

## 7. Smaller grey text in Light (Low)

- Home landing, 390 and 1280: struck-through old prices `.ticket-special > del`, `.ticket-half > del`, `#8d8478` on `#fffdf8`, 3.62:1, 9 to 10px. Also seen in Pop.
- `/deals` and `/deals?tab=eat`: `.deals-source` and its link, `#687184` on `#f3f5f8`, 4.48:1 (just under).
- Suggested fix: darken the muted text used in these two places by a small step.

## 8. Loading placeholders carry a label (Low, timing-dependent)

- Page: dashboard, any theme. Axe flagged `aria-prohibited-attr` when it ran while the page was still loading.
- What happens: `span.summary-value-skel` and `div.tw-skel-stack` have `aria-label` ("Loading", "Loading this week") with no role, which ARIA does not allow.
- Suggested fix: add `role="status"` to the wrapper, or drop the `aria-label` and use visually hidden text. The suite now waits for `[aria-busy="true"]` to clear before running axe, so it no longer fails on this.

## Not bugs, noted

- On a phone (under 720px) Price watch lists "All items" as rows, not a table, and the Price lately column only exists on the wide table. This looks intended, so the test checks the table at 1280 and the list at 390.
- Network timeouts from the test box (`ERR_TIMED_OUT` on `/deals` and `/register` at 390) passed on retry and are not app problems.
