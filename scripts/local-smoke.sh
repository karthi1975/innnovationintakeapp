#!/usr/bin/env bash
# npm run local:smoke: start what is needed, call the API as a person, assert, stop what was started.
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/local-common.sh"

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

local_cli smoke-check
echo "Smoke test passed."
