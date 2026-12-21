# Owner rules (non-negotiable)

## Data and database

- **price_history is NEVER deleted or truncated.** Use soft deletes everywhere: products are archived (archived_products), shop links are marked removed (tracked_links.removed_at), and price_history.link_id is ON DELETE RESTRICT.
- Database changes only through new migration files in supabase/migrations/, with explicit GRANTs and RLS (security invoker functions/views, set search_path = ''). Migrations are applied to production **before** merging code that needs them. Update supabase/snapshot/ and add pgTAP tests when adding a migration.

## Secrets and privacy

- The repository is public. Never commit or paste secrets, passwords, email addresses, vault ids, tokens or keys.
- No email notifications from PR work.

## External sites

- Never load or scrape OzBargain or Mitre 10 from the box, servers or CI (they are blocked in tests and flagged in history).
- Woolworths and Big W stay shelved through paused-shops.json until they are stable again (docs/PAUSED-SHOPS.md).

## Git and releases

- Test locally first (scripts/local-test.sh). Use `develop` / preview only while testing work-in-progress; once a change or batch is tested and CI is green, release it straight to `main` (production) so the owner can see it directly on `https://pricetracker-au.vercel.app` instead of leaving finished work parked in preview. Keep batching related changes to protect the Vercel Hobby CPU limit.
- **No micro-PR spam:** group related work into one cohesive feature/batch PR per work block instead of opening dozens of tiny PRs a day. Always delete the remote feature branch immediately after merging/squashing (keep the repo to `main`, `develop`, and active WIP branches only). See `ai-handoff/SYNC-WORKFLOW.md`.
- Commits are authored as Ruoilin Li <noreply@users.noreply.github.com> with short human-style messages. No rebase, no force-push, no history rewriting.
- Do not use GitHub's squash merge (UI/API): it credits the wrong account. Squash locally instead (see PROJECT-FACTS.md).

## Approved and not to be redone without asking

Deals layout, navigation, mobile card look, Compare, Plan my trip, the About/Guide/Install screenshots, the landing kangaroo and its easter egg.

## Design

- No redundant rows that make cards taller.
- High-frequency pages (Tracking list, Deals) put efficient, readable, reasonably dense information first. Unobtrusive Pip is fine there in spots like a scroll-away header, the footer or a dropdown menu. Never put Pip inside product, pick or deal cards.
- Low-frequency pages may have richer Pip art.
- Pip must face the heading or thing it points at, using properly regenerated left- or right-facing poses, never mirror flips (flipping breaks left/right-hand prop logic).
- Use theme colours only through the CSS variables in src/app/globals.css.

## Working with the owner

- The owner types requests by voice, free-form. First restate them as a numbered, precise list of requirements, then implement exactly those.
- When the owner must do something manually, give exact step-by-step instructions with page links and the button names to click.
- Reply to the owner in warm, concise Simplified Chinese.

## Testing

- Testing must walk through ordinary CRUD operations: create, rename, recategorize, move, delete, and similar. Look for gaps proactively (for example a category name that could not be edited) instead of waiting for the owner to find them.
- Run persona-based real-user flows on the production test accounts.

## Tools and quota

- Split work between Antigravity and other agents by feature block (or one writes and one tests) so two agents do not read the same code and waste quota.
- Use each tool's quota fully in every reset cycle; keep AI credit overages off.
- Give agents tight briefs with small tool budgets; long-running agents burn quota.
