#!/usr/bin/env bash
# Local-first testing: build and run the app on this machine against the real
# Supabase, then run the browser tests or screenshots against that server.
# Nothing here talks to the production site, so testing costs no Vercel CPU.
#
#   scripts/local-test.sh start [--rebuild]   build if needed, start on :3100
#   scripts/local-test.sh stop
#   scripts/local-test.sh status
#   scripts/local-test.sh e2e [--signed] [playwright args...]
#   scripts/local-test.sh shots               phone and desktop screenshots
#   scripts/local-test.sh check               tsc + lint + unit tests + build
#
# Settings come from a mode-600 file outside the repo (default
# ~/.config/pricetracker/local.env, override with PT_LOCAL_ENV). Its values are
# never printed. --signed also loads E2E_USER and E2E_PASSWORD from a mode-600
# credentials file (default /workspace/notes-pro18/tester.cred, override with
# PT_TESTER_CRED) that has username= and password= lines.
# Another checkout on the same machine can use its own port: PT_PORT=3101.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

PORT="${PT_PORT:-3100}"
ENV_FILE="${PT_LOCAL_ENV:-$HOME/.config/pricetracker/local.env}"
CRED_FILE="${PT_TESTER_CRED:-/workspace/notes-pro18/tester.cred}"
STATE="$ROOT/node_modules/.cache/pricetracker-local"
PID_FILE="$STATE/server.pid"
LOG_FILE="$STATE/server.log"
STAMP_FILE="$STATE/built-for"
BASE="http://localhost:$PORT"
mkdir -p "$STATE"

die() { echo "local-test: $*" >&2; exit 1; }

require_private_file() {
  [ -f "$1" ] || die "missing $1 (see docs/RELEASE.md, 'One-time setup')"
  local mode
  mode="$(stat -c '%a' "$1")"
  case "$mode" in 600|400) ;; *) die "$1 must be mode 600 (it is $mode). Run: chmod 600 $1" ;; esac
}

load_env() {
  require_private_file "$ENV_FILE"
  set -a
  # shellcheck disable=SC1090
  . "$ENV_FILE"
  set +a
  # Always test against ourselves, whatever the file says.
  export NEXT_PUBLIC_SITE_URL="$BASE"
  for v in NEXT_PUBLIC_SUPABASE_URL NEXT_PUBLIC_SUPABASE_ANON_KEY; do
    [ -n "${!v:-}" ] || die "$v is empty in $ENV_FILE"
  done
  export SUPABASE_URL="${SUPABASE_URL:-$NEXT_PUBLIC_SUPABASE_URL}"
  # A local server must never start GitHub workflows, spend search quota or send email.
  unset GITHUB_TOKEN GITHUB_OWNER GITHUB_REPO GITHUB_WORKFLOW_ID GITHUB_REF SERPAPI_API_KEY RESEND_API_KEY || true
  export EMAIL_ENABLED=false NEXT_PUBLIC_EMAIL_ENABLED=false
}

load_creds() {
  require_private_file "$CRED_FILE"
  local k v
  while IFS='=' read -r k v; do
    v="${v%\"}"; v="${v#\"}"; v="${v%\'}"; v="${v#\'}"
    case "$k" in
      username) export E2E_USER="$v" ;;
      password) export E2E_PASSWORD="$v" ;;
    esac
  done < <(tr -d '\r' < "$CRED_FILE")
  [ -n "${E2E_USER:-}" ] && [ -n "${E2E_PASSWORD:-}" ] || die "$CRED_FILE needs username= and password= lines"
}

source_stamp() {
  # Changes whenever source or the lockfile changes, so we know when to rebuild.
  { git rev-parse HEAD; git diff HEAD --stat -- src public package-lock.json next.config.mjs; git ls-files --others --exclude-standard -- src public; } 2>/dev/null | sha1sum | cut -d' ' -f1
}

running() {
  [ -f "$PID_FILE" ] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null
}

port_busy() {
  curl -s -o /dev/null -m 3 "$BASE/" 2>/dev/null
}

do_stop() {
  if running; then
    pkill -P "$(cat "$PID_FILE")" 2>/dev/null || true
    kill "$(cat "$PID_FILE")" 2>/dev/null || true
    sleep 1
    echo "stopped"
  else
    echo "not running"
  fi
  rm -f "$PID_FILE"
}

do_start() {
  local rebuild=0
  [ "${1:-}" = "--rebuild" ] && rebuild=1
  load_env
  [ -x node_modules/.bin/next ] || npm ci --no-audit --no-fund
  local stamp; stamp="$(source_stamp)"
  if [ "$rebuild" = 1 ] || [ ! -d .next ] || [ "$(cat "$STAMP_FILE" 2>/dev/null || true)" != "$stamp" ]; then
    if running; then do_stop; fi
    echo "building (next build)..."
    npx next build > "$STATE/build.log" 2>&1 < /dev/null || { tail -30 "$STATE/build.log"; die "build failed"; }
    echo "$stamp" > "$STAMP_FILE"
  fi
  if running; then echo "already running on $BASE"; return; fi
  if port_busy; then die "port $PORT is already used by another server. Use PT_PORT=<free port> (and E2E_BASE_URL follows automatically)."; fi
  setsid nohup npx next start -p "$PORT" > "$LOG_FILE" 2>&1 < /dev/null &
  echo $! > "$PID_FILE"
  for _ in $(seq 1 60); do
    if curl -fs -o /dev/null "$BASE/login"; then echo "ready on $BASE"; return; fi
    sleep 1
  done
  tail -20 "$LOG_FILE"
  die "server did not become ready"
}

do_e2e() {
  local signed=0
  if [ "${1:-}" = "--signed" ]; then signed=1; shift; fi
  do_start
  export E2E_BASE_URL="$BASE"
  if [ "$signed" = 1 ]; then load_creds; fi
  npx playwright test "$@"
}

do_shots() {
  do_start
  BASE="$BASE" node scripts/mobile-shots.mjs
  echo "screenshots are in /tmp/shots"
}

do_check() {
  load_env
  npx tsc --noEmit
  npm run lint --silent
  npm test --silent
  npx next build > "$STATE/build.log" 2>&1 < /dev/null || { tail -30 "$STATE/build.log"; die "build failed"; }
  source_stamp > "$STAMP_FILE"
  echo "check ok"
}

cmd="${1:-}"; shift || true
case "$cmd" in
  start)  do_start "$@" ;;
  stop)   do_stop ;;
  status) if running; then echo "running on $BASE (pid $(cat "$PID_FILE"))"; else echo "not running"; fi ;;
  e2e)    do_e2e "$@" ;;
  shots)  do_shots ;;
  check)  do_check ;;
  *) sed -n '2,20p' "$0" | sed 's/^# \{0,1\}//'; exit 2 ;;
esac
