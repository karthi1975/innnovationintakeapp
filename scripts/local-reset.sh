#!/usr/bin/env bash
# npm run local:reset: wipe the local data and seed again.
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/local-common.sh"

local_cli docker-check || exit 1
local_cli up
local_cli reset
