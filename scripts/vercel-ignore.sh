#!/usr/bin/env bash
# Vercel "Ignored Build Step" (vercel.json -> ignoreCommand).
# Exit 0 = skip this build, exit 1 = build it. When unsure, build.
#
# Skipped:
#   - branches other than main and develop (test locally with
#     scripts/local-test.sh; put "[preview]" in the commit message to force one)
#   - changes that only touch docs, tests, CI files, the crawler, SQL or
#     scripts, none of which change the website
set -u

branch="${VERCEL_GIT_COMMIT_REF:-}"
message="${VERCEL_GIT_COMMIT_MESSAGE:-}"

case "$message" in
  *"[preview]"*|*"[deploy]"*) echo "ignore-build: forced by commit message, building"; exit 1 ;;
esac

if [ "${VERCEL_ENV:-}" != "production" ]; then
  case "$branch" in
    main|develop) ;;
    *) echo "ignore-build: preview for branch '$branch' skipped (only main and develop get previews)"; exit 0 ;;
  esac
fi

prev="${VERCEL_GIT_PREVIOUS_SHA:-}"
if [ -n "$prev" ]; then
  if ! git rev-parse --verify -q "$prev" >/dev/null 2>&1; then
    echo "ignore-build: previous deployed commit $prev not in shallow history, building"; exit 1
  fi
  changed="$(git diff --name-only "$prev" HEAD 2>/dev/null)" || { echo "ignore-build: diff failed, building"; exit 1; }
else
  if ! git rev-parse --verify -q HEAD^ >/dev/null 2>&1; then
    echo "ignore-build: no parent commit to compare, building"; exit 1
  fi
  changed="$(git diff --name-only HEAD^ HEAD 2>/dev/null)" || { echo "ignore-build: diff failed, building"; exit 1; }
fi
[ -n "$changed" ] || { echo "ignore-build: no file changes, skipping"; exit 0; }

while IFS= read -r f; do
  case "$f" in
    docs/*|ai-handoff/*|.actor/*|*.md|.env.local.example|e2e/*|.github/*|crawler/*|supabase/*|scripts/*|*.test.ts|*.test.tsx|*.spec.ts|playwright.config.ts|vitest.config.*|LICENSE|.gitignore) ;;
    *) echo "ignore-build: '$f' changed, building"; exit 1 ;;
  esac
done <<< "$changed"

echo "ignore-build: only docs, tests, CI or tooling changed, skipping"
exit 0
