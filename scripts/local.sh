#!/usr/bin/env bash
# npm run local: DynamoDB Local in Docker, the API on 127.0.0.1:3001 and the app on 127.0.0.1:5173.
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/local-common.sh"

local_cli docker-check || exit 1

for port in 3001 5173; do
  if ! local_cli port-free "$port"; then
    echo "Port $port is already in use. Stop whatever is using it, then run \`npm run local\` again." >&2
    exit 1
  fi
done

local_cli up
local_cli prepare

SERVER_PID=""
VITE_PID=""
cleanup() {
  trap - INT TERM EXIT
  stop_group "$VITE_PID"
  stop_group "$SERVER_PID"
  wait 2>/dev/null || true
  echo "Stopped the API and the app. The database container keeps running; \`npm run local:down\` stops it."
}
trap 'exit 130' INT TERM
trap cleanup EXIT

start_group "$TSX" "$ROOT/backend/src/local/server.ts"
SERVER_PID=$STARTED_PID
wait_for_api

start_group npm run dev -w @intake/frontend
VITE_PID=$STARTED_PID

echo
echo "Ready:  app  http://127.0.0.1:5173   api  http://127.0.0.1:3001   (Ctrl-C stops both)"
echo

while kill -0 "$SERVER_PID" 2>/dev/null && kill -0 "$VITE_PID" 2>/dev/null; do sleep 1; done
echo "One of the two processes exited; stopping the other." >&2
exit 1
