---
description: Wrap up a PriceTracker session cleanly without bloating docs
---

1. Run verification checks before committing:
   - `npx tsc --noEmit`
   - `npm run lint`
   - `npm test`
   - `pytest crawler/tests/` (only if `crawler/` changed)
2. Update `PROGRESS.md` only (keep it under 5 KB; remove finished items, leave current state, open bugs and the next 1–3 todos).
3. Prepend **one line** to the top of `docs/CHANGELOG.md` under `## What's new since Nov 29` (`- <date> · <who> · <what>`). Do not read the rest of the file.
4. Confirm `AGENTS.md` and `PROGRESS.md` are both under 5 KB and no stub `.md` files were created.
5. Stage only relevant changes, commit with a short human-style message (no rebase, force-push or history rewriting), and verify `git status` is clean.
6. Reply in warm, concise Simplified Chinese with exact links/button names for any manual steps the owner needs to complete. Do not push unless asked.
