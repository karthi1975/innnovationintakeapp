#!/usr/bin/env bash
# npm run test:contracts: every database-gated backend test, against DynamoDB Local (the same files run on the in-memory fake in `npm run verify`).
# Extra arguments go to vitest, e.g. `npm run test:contracts -- --maxWorkers=1`.
# With `--external-db` first (CI, or a container you started yourself) the database at DYNAMODB_LOCAL_ENDPOINT is used and Docker is
# not touched. It is a flag, not just the variable, because backend/src/local/docker.test.ts runs this script and must still see the
# Docker check fail, whatever variables the calling shell has.
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/local-common.sh"

EXTERNAL=0
if [ "${1:-}" = "--external-db" ]; then
  shift
  EXTERNAL=1
  if [ -z "${DYNAMODB_LOCAL_ENDPOINT:-}" ]; then echo "--external-db needs DYNAMODB_LOCAL_ENDPOINT" >&2; exit 1; fi
fi

REPORT="$(mktemp -d)/report.json"
STARTED_CONTAINER=0
cleanup() {
  trap - EXIT
  rm -rf "$(dirname "$REPORT")"
  if [ "$STARTED_CONTAINER" = "1" ]; then local_cli down; fi
}
trap cleanup EXIT

if [ "$EXTERNAL" = "0" ]; then
  local_cli docker-check || exit 1

  local_cli container-running || STARTED_CONTAINER=1
  local_cli up
  DYNAMODB_LOCAL_ENDPOINT="http://127.0.0.1:8000"
fi
export DYNAMODB_LOCAL_ENDPOINT
# Setting this variable is what switches the database-gated tests on (backend/test/contracts/dynamoEnv.ts). The gated files are
# spread over several folders, so the whole backend suite runs.
npm run test:run -w @intake/backend -- --reporter=default --reporter=json --outputFile.json="$REPORT" "$@"

# A whole run must have run every test that needs the database, also one added later. A run of chosen files or test names is not whole.
for arg in "$@"; do
  case "$arg" in --testNamePattern*|-t*|[!-]*) exit 0 ;; esac
done
node tools/check-database-tests.mjs "$REPORT"
