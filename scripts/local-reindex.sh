#!/usr/bin/env bash
# npm run local:reindex: rebuild the similar-request index of the IT request in the running local database.
# With LOCAL_ITR_EMBED=on it also asks the embedding endpoint for vectors (needs the key from npm run local:secrets).
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/local-common.sh"

exec "$TSX" "$ROOT/backend/scripts/reindex.ts" "$@"
