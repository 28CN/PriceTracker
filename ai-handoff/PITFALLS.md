# Pitfalls and lessons learned

## Git and GitHub

- **Squash merge through GitHub credits the wrong account** ("Naiguang"). gh pr merge --author-email rejects the noreply address ("Invalid email address"). **Working method:** check the PR head SHA, squash locally on develop with a commit authored as Ruoilin Li <noreply@users.noreply.github.com>, push develop, and close the PR with a note.
- The shared box's global git identity is the GitHub account name, not Ruoilin. Always pass or configure the Ruoilin Li identity before committing (git -c user.name=... -c user.email=..., or git config for the checkout).
- #150 landed through the GitHub squash and carries the wrong author. Do not rewrite history to fix it.

## Testing

- The local env lacks SUPABASE_SERVICE_ROLE_KEY, so the sample-list button and some signed-in paths do not work locally. Signed-in checks were done on production with the test accounts, by hand and at a human pace. Optional: the owner can add the key for local signed-in testing.
- Playwright refuses to run against pricetracker-au.vercel.app unless E2E_ALLOW_PROD=1. Do not set it for routine work.
- Playwright full-page screenshots repeat the sticky header / bottom nav in the middle of the image. That is a capture artefact, not a layout bug; use viewport screenshots to judge layout.
- Parallel logins on prod were slow (~32 s vs ~4 s alone). Test personas one at a time.

## Database

- **Removing a shop link used to cascade-delete its price history** (tracked_links → price_history ON DELETE CASCADE). Fixed in PRO-34 (202612140003): links are soft-deleted with removed_at, price_history.link_id is ON DELETE RESTRICT, and tracked_links.product_id became ON DELETE SET NULL. **Check the FK ON DELETE behaviour of every new table or relation that touches price data.**
- Products could not be deleted at all before PRO-33; the fix archives them in archived_products instead of deleting rows.
- The account "Clear price history" action still hard-deletes the user's rows; pending the owner's decision (HANDOFF.md).
- Migrations must be idempotent: production was historically patched by hand.

## Design

- **Bento nth-child(5n) pastel cycling produced "rainbow" deal cards.** Fixed for Deals (all Bento deal cards use surface-1). Tracking-list cards still cycle; owner decision pending. Watch later CSS rules that re-introduce the cycling (the override sits near the end of globals.css).
- Deal titles clamp at 3 lines, not 2, so OzBargain prices and shop names stay visible.
- Mirror-flipping Pip art breaks props and accessories; regenerate poses.
- "Rainbow" colours and redundant rows were owner complaints; check card heights and colours in every theme.

## Hosting and quota

- **Vercel Hobby CPU limit (4 h Fluid Active CPU per 30 days):** many small production deploys and heavy live-site testing used it up. Batch releases to main; docs/test-only merges are skipped by scripts/vercel-ignore.sh.
- Agents that ran 190–270 tool calls each used a large share of the weekly quota. Keep briefs tight and scoped.

## Shops and crawler

- Some shops block cloud runners (Bunnings; Coles is behind Imperva and paced). Kmart prices come from Kmart's search API instead of the blocked site.
- OzBargain and Mitre 10 are blocked in every browser test; never load them from the box.
- Woolworths and Big W have been offline since 8 Dec 2026; they are paused via paused-shops.json. Many catalogue items only had Woolworths links, so paused-shop handling was added in PRO-33.
- Grocery searches ("cola", "bananas") return mostly untrackable shops; see the search redesign in HANDOFF.md.

## Persona test data

- Test data mistakes, not site bugs: bella's Chemist Warehouse link for Size 4 nappies points to the Size 5 jumbo pack; dan's Makita Bunnings URL was guessed. Fix or verify on a later run.
