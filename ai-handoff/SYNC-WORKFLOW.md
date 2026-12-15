# Dual-Track AI Workflow: Grok Bot ↔ Direct Antigravity

> **给 Ruoilin 的中文速览：** 当你在「让 Grok Bot 驱动云端 Antigravity」和「自己直接操作电脑/网页端 Antigravity」之间来回切换时，两个工具**不共享聊天记录**。本流程把 **Git 仓库 + `HANDOFF.md` 顶部状态栏** 作为唯一交接板，避免重复读仓库烧 token、避免改冲突、也避免一天冒出几十个碎 PR。

## 1. Golden rules (anti-chaos & anti-token-burn)

1. **Single driver at a time (no overlapping edits).** Never let Grok Bot and Direct Antigravity edit the same branch/files simultaneously. Finish a session → push → switch.
2. **Repository is the only memory.** Chat history does not sync across devices or tools. Every session starts from `git pull` + `ai-handoff/HANDOFF.md` + `docs/CHANGELOG.md`, and ends by updating them.
3. **Never re-read the whole codebase.** Read ONLY:
   - The top **Handoff Status** block in `ai-handoff/HANDOFF.md`
   - New lines at the top of `docs/CHANGELOG.md`
   - `git log --oneline <last_sha>..HEAD` and `git diff --stat <last_sha>..HEAD`
   Open only the specific files touched by the current task.
4. **Batch changes — no micro-PR spam.**
   - Do **not** open a PR for a tiny 1-line tweak or single polish item.
   - Group related work into **one cohesive feature/batch branch** per work block (e.g., `feat/crawler-reliability`, `feat/grocery-catalogue`, `art/pip-assets`).
   - Target **at most 1–2 PRs per work block** into `develop`, and release `develop → main` **once per finished milestone (or ~once per day)** to protect Vercel's 4 h Hobby CPU budget and keep git history clean for recruiters.
5. **Keep branches clean (max ~3–4 branches in repo).**
   - Permanent branches: `main` (production) and `develop` (integration).
   - GitHub's `delete_branch_on_merge` is enabled (`true`).
   - Whenever you locally squash-merge a branch into `develop`, **immediately delete the remote feature branch** (`git push origin --delete <branch>`).

## 2. Role split by quota & reset cycle

Because Grok Bot and Direct Antigravity reset on different clocks and have different strengths, split work cleanly by **feature block**:

| Driver | Best suited for | Avoid |
| --- | --- | --- |
| **Direct Antigravity** (PC / Web) | Visual design & `generate_image` asset batches, architecture/workflow decisions, quick interactive reviews, continuing open TODOs while Grok Bot is out of quota | Long repetitive unattended loops |
| **Grok Bot → Cloud Antigravity** | Scheduled daily persona walk-throughs, scoped coding + local E2E blocks when its weekly quota resets | Running unbatched micro-PRs or touching a branch Direct Antigravity left mid-flight |

## 3. Mandatory 3-step session lifecycle

### Start of every session (both drivers)
1. Run `git fetch --all --prune && git status`. Check which branch has the latest work (`develop` or an active WIP branch noted in `HANDOFF.md`).
2. Read the top **Session Handoff** table in `ai-handoff/HANDOFF.md` and the newest entries in `docs/CHANGELOG.md`.
3. Run `git log --oneline <last_sha>..HEAD` so you know every commit since the last handoff in 1 command.

### End of every session (both drivers)
1. Run required checks (`npx tsc --noEmit`, `npm run lint`, `npm test`; plus `pytest crawler/tests/` if `crawler/` changed).
2. Update:
   - `ai-handoff/HANDOFF.md` top **Session Handoff** block (Driver, Date, Branch, End SHA, What changed, Exact next step).
   - One short line at the top of `docs/CHANGELOG.md`.
3. Commit as `Ruoilin Li <noreply@users.noreply.github.com>`, push the branch, and print a **2-line handoff prompt** the owner can paste into the next driver.

## 4. Copy-paste switch prompts for Ruoilin

### A. Switching to Direct Antigravity (after Grok Bot runs out of quota)
> 请先 `git fetch --all --prune`，读 `ai-handoff/HANDOFF.md` 顶部的 Session Handoff 和 `docs/CHANGELOG.md` 最新几条，不要重读整个仓库。接着做：<写你要做的 1-2 个任务>。按 `ai-handoff/SYNC-WORKFLOW.md` 打包提交，不要拆成碎 PR；结束前更新 HANDOFF 和 CHANGELOG 并告诉我结束 SHA。

### B. Switching back to Grok Bot (after Grok Bot quota resets)
> Ruoilin 在电脑端用 Antigravity 推进了代码。请先 `git fetch --all --prune`，查看 `ai-handoff/HANDOFF.md` 顶部的 Session Handoff 和 `git log --oneline <上次SHA>..HEAD`，确认当前分支状态后再继续。务必遵守 `ai-handoff/SYNC-WORKFLOW.md`：按功能块打包 PR，不要一天开十几个碎 PR，合并后立刻删掉远程特性分支。
