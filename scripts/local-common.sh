# Shared helpers for the local* scripts. Sourced, not run. Works with macOS bash 3.2.
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

TSX="$ROOT/node_modules/.bin/tsx"
local_cli() { "$TSX" "$ROOT/backend/src/local/cli.ts" "$@"; }

# Stops a process group started with start_group (the process and everything it spawned).
stop_group() {
  local pid="$1"
  [ -n "$pid" ] || return 0
  kill -TERM -- "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null || true
}

# Starts a command in its own process group so one signal stops it and its children.
# Sets STARTED_PID.
start_group() {
  set -m
  "$@" &
  STARTED_PID=$!
  set +m
}

wait_for_api() {
  local i=0
  while [ "$i" -lt 60 ]; do
    if curl -s -o /dev/null "http://127.0.0.1:3001/api/local/personas"; then return 0; fi
    sleep 0.5
    i=$((i + 1))
  done
  echo "The local API did not start. Run: npx tsx backend/src/local/server.ts" >&2
  return 1
}
