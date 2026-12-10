#!/usr/bin/env bash
# npm run ai:verify (V0): at most three synthetic requests to the pinned endpoint; prints statuses, support and token counts.
# Needs OPEN_AI_API_KEY in .env (run npm run local:secrets first). Never prints the key or any response text.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
exec "$ROOT/node_modules/.bin/tsx" "$ROOT/backend/scripts/aiVerify.ts" "$@"
