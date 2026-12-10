#!/usr/bin/env bash
# npm run local:down: stop the DynamoDB Local container. The data stays in .local/dynamodb.
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/local-common.sh"

local_cli down
