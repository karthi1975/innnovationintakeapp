#!/usr/bin/env bash
# npm run test:contracts: the contract suites against the in-memory fake AND DynamoDB Local.
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/local-common.sh"

local_cli docker-check || exit 1

STARTED_CONTAINER=0
local_cli container-running || STARTED_CONTAINER=1
cleanup() {
  trap - EXIT
  if [ "$STARTED_CONTAINER" = "1" ]; then local_cli down; fi
}
trap cleanup EXIT

local_cli up
# Setting this variable is what switches the DynamoDB Local contract tests on.
DYNAMODB_LOCAL_ENDPOINT="http://127.0.0.1:8000" npm run test:run -w @intake/backend -- test/contracts
