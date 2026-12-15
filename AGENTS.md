# Agent guide for PriceTracker

**Start with [`ai-handoff/README.md`](ai-handoff/README.md).** It is the index of the AI handoff folder: owner rules, current state and todo, pitfalls, project facts, accounts, design handbook, user flows and roadmap.

Then read this guide, `README.md`, `docs/PERFORMANCE.md`, `docs/ARCHITECTURE.md` and `docs/TESTING.md`.

## Project

- Next.js 15 (App Router) + Supabase (Postgres, Auth, RLS) + Vercel. Functions are
  pinned to `hnd1` (Tokyo), next to the database.
- A portfolio project that HR and engineers will read. Practical, with restrained
  novelty. Not showy. Solid engineering with written-down decisions.

## Copy and UI

- Minimal copy: let layout and hierarchy show what things do. Use the `InfoTip`
  component instead of helper text. Keep form labels, accessible names and
  warnings for destructive actions.
- Everyday words a 70-year-old shopper understands. No emoji decoration.
- The user's wished-for price is called **Goal**, never "Target" (Target is a shop).
  Show it once per card.
- Never hide a stale price behind a click. Show it muted with `Last seen <date>`.
- Theme colours only through the variables in `src/app/globals.css`
  (light accent `#6677a8`, dark accent `#e3a45d`). No hard-coded colours in components.
- Charts: outer `.pc-plot`, inner `.pc-canvas` with `aspect-ratio: 560/160`.
  Never use `preserveAspectRatio="none"`.
- Animations are light, quick and elegant, and respect `prefers-reduced-motion`.
- Check every screen at 390px and at desktop width, in light and dark themes.

## Code

- TypeScript strict. Keep pure logic in `src/lib/*.ts` with Vitest tests beside it.
- Do not run Prettier on whole files. Match the existing style (single quotes).
- Before finishing: `npx tsc --noEmit`, `npm run lint`, `npm test` must all pass.

## Database

- Never delete or truncate rows in `price_history`.
- Schema changes only as new files in `supabase/migrations/` with explicit
  `GRANT`s, RLS respected, `security invoker` functions/views and
  `set search_path = ''`. Update `supabase/snapshot/*` and add pgTAP tests in
  `supabase/tests/` when you add a migration.
- Never apply migrations to production from an agent session.

## Git

- One pull request, 3 to 4 short human-style commits.
- Identity: user.name `Ruoilin Li`, user.email `noreply@users.noreply.github.com`.
- No rebase, no force-push, no history rewriting.

## Changes from the owner or Antigravity

The owner sometimes edits the site herself with Antigravity (or by hand). Agents
cannot see those conversations, so the repository is the shared memory:

- Every change, from anyone, goes in as a commit pushed to GitHub (a branch or
  `main`) with a clear one-line message saying what changed and why.
- Each change also adds one short line at the top of `docs/CHANGELOG.md`
  (date, who, what). No code walkthroughs; the diff has the details.
- Agents start every session with `git pull`, then read `docs/CHANGELOG.md` and
  `git log --oneline <last known SHA>..HEAD` (plus `git diff --stat` for that
  range). Open only the files that changed. Do not re-read the whole codebase.
- When you finish, add your own CHANGELOG line and report the SHA you ended at,
  so the next session knows where to start.
- Non-expert step-by-step guide (Windows + Antigravity): `ai-handoff/WORKING-WITH-ANTIGRAVITY.md`.

## Docs

- English. Never invent numbers: only report measurements you actually took,
  and say how you took them.
