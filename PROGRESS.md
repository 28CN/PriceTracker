# Progress (whiteboard)

Current state, open bugs and the next 1–3 todos only. Under 5 KB. Delete items when done; Git keeps the history.

**Updated:** 2 Jan 2027 · **Last code SHA:** `57248aa` + Diecast V5.3 on `main`. Start with `git log --oneline 57248aa..HEAD`.

## Current state

- Production `main` is live and clean. Latest work: **Diecast Hunt Board V5.3** (`/hunt`: Gold Label vs Silver Series split, Monster Trucks TH next to Rigs, haulers/2-packs sorted at bottom, ~20% larger hover zoom `410×550`, carded R34/Sneakerhead + Big W Legends Tour Mustang + Racing Culture RX-7 + Mystery Models + Monster Jam chase, **151 items / 149 WebPs / 58 Xianyu CN refs**; saved `diecast-update` skill). Details in `docs/DIECAST-BOARD.md`.
- Diecast Watcher runs automatically Mon/Wed/Fri 08:00 AWST (Gemini, one call per run).
- Apify free monthly budget (`$5.00`, resets 14 Jan 2027): **`~$0.35 USD` left** after `$0.1110` V5.3 Xianyu batch.
- Woolworths and Big W are still paused (`paused-shops.json`).
- Chrome extension and userscript v1.1.0 are built but not published to any store.

## Open bugs and caveats

- PR #198 (`fix/notif-panel-phone-0510`) is still open for review.
- PR #1 (old beta shop search) is still open and not part of `main`.
- `Server-Timing` header is empty on the signed-in `/` page.
- The extension was tested only on stand-in shop pages, not real shop sites.
- Local env lacks `SUPABASE_SERVICE_ROLE_KEY`, so signed-in checks are done on production with the test accounts.
- Persona test-data slips: bella's Chemist Warehouse "Size 4" nappy link is the Size 5 jumbo pack; dan's Makita Bunnings URL was guessed.

## Next up

1. Diecast: watch for carded photos of `Tooned Purple Passion` TH and Mystery Models `#03` Porsche 911 Carrera RS 2.7, confirmed case letters for `'16 Bugatti Chiron` STH & `'98 Toyota Altezza` STH, and re-crawl Dec 22 Xianyu prices once >30 days old (after Apify resets Jan 14).
2. Crawler reliability: per-shop retry/back-off and a manual "I saw it at $X" entry for shops the cloud crawler cannot reach (Coles behind Imperva, see `docs/COLES.md`).
3. Pip Guide art with a clearer left gaze (regenerate, never mirror).

Later ideas (see `docs/ROADMAP.md`): deal sources beyond OzBargain (measure overlap first), series/variant tracking on `tracked_links`, Supabase Storage thumbnail cache.

## Waiting for the owner

- Keep or remove the account **"Clear price history"** button? It still hard-deletes the user's own `price_history` rows. Do not change it until she answers.
- Should Bento Tracking-list cards use one colour instead of cycling five pastels?
- Manual dashboard steps: Supabase leaked-password protection and Auth redirect URLs; GitHub email privacy; Vercel env `AUTH_RATE_LIMIT_PEPPER`; optional Chrome Web Store / Greasy Fork publishing (`docs/EXTENSION-STORE.md`).
