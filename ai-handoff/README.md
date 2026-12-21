# PriceTracker AI handoff folder

> **给 Ruoilin 的说明（中文）：** 这个文件夹是给本机 Antigravity 的完整交接资料。先读本页目录，再按顺序读 RULES.md（不能违反的规则）、HANDOFF.md（目前进度和待办）、PITFALLS.md（踩过的坑）、PROJECT-FACTS.md（技术栈、数据库、服务、环境变量名）、ACCOUNTS.md（有哪些账号、哪些在用来测试），以及设计手册、用户流程和路线图。以后求职时，把整个 ai-handoff/ 文件夹删掉或移走即可，旧路径下都留了指向这里的说明。仓库里没有任何密码、邮箱或密钥；测试账号的密码由你私下保管。

**Written:** 15 Dec 2026 · **Code state:** develop and main at 18b17e2 ("Keep price history when a shop link is removed", #152, released 14 Dec 2026). Start every session with git pull and compare against this SHA.

## Start here (reading order for an AI agent)

1. [../AGENTS.md](../AGENTS.md) — short project guide (copy, code, database, git).
2. [RULES.md](RULES.md) — the owner's non-negotiable rules. Read before changing anything.
3. [HANDOFF.md](HANDOFF.md) — current state, recently shipped work, open todo with priorities, decisions waiting for the owner, caveats.
4. [PITFALLS.md](PITFALLS.md) — mistakes already made and how to avoid them.
5. [PROJECT-FACTS.md](PROJECT-FACTS.md) — stack and versions, hosting, database, services, workflows, env var names, shops, data model, tests, git/release workflow.
6. [ACCOUNTS.md](ACCOUNTS.md) — which accounts exist and what each is used for (no credentials).
7. [DESIGN-HANDBOOK.md](DESIGN-HANDBOOK.md) — current design: copy rules, themes and tokens, Drop Tag icon, cards, Deals styling, density, Pip mascot rules.
8. [USER-FLOWS.md](USER-FLOWS.md) — navigation, route map, visitor / new-user / returning-user journeys, ordinary CRUD actions.
9. [ROADMAP.md](ROADMAP.md) — plan by status (Done, Now, Next, Later) and discovery research.
10. [SYNC-WORKFLOW.md](SYNC-WORKFLOW.md) — dual-track handoff protocol between Grok Bot and Direct Antigravity (anti-chaos, anti-micro-PR, token-saving).
11. [../docs/CHANGELOG.md](../docs/CHANGELOG.md) — one line per change, newest first. Then check what changed since the SHA above: git log --oneline <that SHA>..HEAD.

## Files in this folder

| File | What it is |
| --- | --- |
| README.md | This index. |
| HANDOFF.md | Status, active Session Handoff block, todo list, pending owner decisions. |
| SYNC-WORKFLOW.md | Dual-track Grok Bot ↔ Direct Antigravity switch protocol & batch-PR rules. |
| ASSET-ROADMAP.md | Multi-cycle Gemini image-generation plan, WA mascot lore & sidekick cast. |
| PITFALLS.md | Lessons learned. |
| PROJECT-FACTS.md | Long-lived technical facts. |
| RULES.md | Owner rules. |
| ACCOUNTS.md | Accounts and roles (no secrets). |
| DESIGN-HANDBOOK.md | Canonical design reference (moved from docs/ on 15 Dec 2026). |
| USER-FLOWS.md | User flows and site map (moved from docs/). |
| ROADMAP.md | Roadmap (moved from docs/). |
| AGENT-HANDOFF.md | Older handoff: PR-by-PR history, where things run, access to ask for (moved from docs/; current status is in HANDOFF.md). |
| WORKING-WITH-ANTIGRAVITY.md | Step-by-step guide for the owner editing the site with Antigravity on Windows (moved from docs/). |
| LEGACY-PREVIEW-NOTES.md | Notes on the old static preview pages (moved from docs/). |

## Other docs that stay in docs/

- [../README.md](../README.md) — project overview and documentation index.
- [../docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md) — request path, prices, checks, search, privacy.
- [../docs/DATABASE.md](../docs/DATABASE.md) — schema rules, migrations, CI drift check.
- [../docs/RELEASE.md](../docs/RELEASE.md) — local-first testing, develop/main, Vercel CPU protection.
- [../docs/TESTING.md](../docs/TESTING.md), [../docs/E2E.md](../docs/E2E.md), [../docs/E2E-FINDINGS.md](../docs/E2E-FINDINGS.md) — tests, browser tests, findings.
- [../docs/PERFORMANCE.md](../docs/PERFORMANCE.md) — measured timings.
- [../docs/PAUSED-SHOPS.md](../docs/PAUSED-SHOPS.md) — Woolworths/Big W pause flag and re-enable checklist.
- [../docs/COLES.md](../docs/COLES.md) — Coles price-source investigation.
- [../docs/PRICE_INSIGHT.md](../docs/PRICE_INSIGHT.md), [../docs/PICKS.md](../docs/PICKS.md), [../docs/STARTER-PACKS.md](../docs/STARTER-PACKS.md), [../docs/FOLLOW-SERIES.md](../docs/FOLLOW-SERIES.md) — feature details.
- [../docs/AUTH-SETUP.md](../docs/AUTH-SETUP.md), [../docs/EMAIL.md](../docs/EMAIL.md), [../docs/GITHUB-TOKEN.md](../docs/GITHUB-TOKEN.md) — auth, email flags, GitHub token scope.
- [../docs/EXTENSION-STORE.md](../docs/EXTENSION-STORE.md) — Chrome Web Store / Greasy Fork listing text and publishing steps (owner-facing).
- [../extension/README.md](../extension/README.md) — extension internals.
- [../docs/USER-GUIDE.md](../docs/USER-GUIDE.md) — user-facing guide (kept in docs/; the site and README link to it).
- Stubs left behind: docs/DESIGN-HANDBOOK.md, docs/ROADMAP.md, docs/USER-FLOWS.md, docs/AGENT-HANDOFF.md, docs/WORKING-WITH-ANTIGRAVITY.md and docs/LEGACY-PREVIEW-NOTES.md now point here. docs/DESIGN.md, docs/VISUAL-DESIGN-SYSTEM.md and docs/VISUAL-DESIGN-SPEC.md point to the design handbook; docs/ADD-FROM-SHOPS.md points to the user guide.

## Keeping this folder current

When you finish work, update HANDOFF.md (state, todo), add new lessons to PITFALLS.md, and add a line to docs/CHANGELOG.md. Report the SHA you ended at.

- [PLAN-2026-12-18.md](PLAN-2026-12-18.md): plan from 18 Dec (Bento sparse categories, deal sources, series/variant tracking, who does what).
