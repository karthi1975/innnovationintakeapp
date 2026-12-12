#!/usr/bin/env bash
# npm run local:smoke [-- <base-url>]: the end-to-end smoke test over HTTP (ARCH-local-mock L08).
#   No argument: use the local API on 127.0.0.1:3001, starting the database and the API first when they are not running,
#                and stopping only what this script started. It first says what it will do and goes ahead only with
#                --yes or a typed yes; with no terminal and no --yes it exits having changed nothing.
#   <base-url>:  test the server that is already running there (for example http://127.0.0.1:3111, with its own data).
#                Nothing is started or stopped.
# It adds one request titled "Smoke test <time>", puts every test switch back, and never resets data.
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/local-common.sh"

YES=0
URL=""
for arg in "$@"; do
  case "$arg" in
    --yes) YES=1 ;;
    *) URL="$arg" ;;
  esac
done

if [ -n "$URL" ]; then
  # An address was given: that server is the one tested. Nothing is started or stopped.
  local_cli smoke-check "$URL"
  exit 0
fi

# No address: the normal local app. Say what will happen and get a yes before anything is started or written.
if [ "$YES" = "1" ]; then local_cli smoke-plan --yes; else local_cli smoke-plan; fi

local_cli docker-check || exit 1

STARTED_CONTAINER=0
local_cli container-running || STARTED_CONTAINER=1
SERVER_PID=""
cleanup() {
  trap - EXIT
  stop_group "$SERVER_PID"
  wait 2>/dev/null || true
  if [ "$STARTED_CONTAINER" = "1" ]; then local_cli down; fi
}
trap cleanup EXIT

local_cli up
local_cli prepare

if local_cli port-free 3001; then
  start_group "$TSX" "$ROOT/backend/src/local/server.ts"
  SERVER_PID=$STARTED_PID
  wait_for_api
else
  echo "Using the API that is already running on 127.0.0.1:3001."
fi

local_cli smoke-check "http://127.0.0.1:3001"
