#!/usr/bin/env bash
# npm run local:secrets: decrypts secrets.enc.env (SOPS + age) into the gitignored .env and prints the NAMES it wrote.
# Values are never printed. On macOS the age key is read from ~/.config/sops/age/keys.txt unless you set SOPS_AGE_KEY_FILE.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

if ! command -v sops >/dev/null 2>&1; then
  echo "sops is not installed. Install it (for example: brew install sops age), then run this again." >&2
  exit 1
fi
if [ -z "${SOPS_AGE_KEY_FILE:-}" ] && [ "$(uname -s)" = "Darwin" ]; then
  export SOPS_AGE_KEY_FILE="$HOME/.config/sops/age/keys.txt"
fi
if [ -n "${SOPS_AGE_KEY_FILE:-}" ] && [ ! -f "$SOPS_AGE_KEY_FILE" ]; then
  echo "The age key file was not found at $SOPS_AGE_KEY_FILE. Ask the team for the key, or set SOPS_AGE_KEY_FILE." >&2
  exit 1
fi

umask 077
TMP="$(mktemp "$ROOT/.env.XXXXXX")"
trap 'rm -f "$TMP"' EXIT
if ! sops decrypt --input-type dotenv --output-type dotenv secrets.enc.env >"$TMP" 2>/dev/null; then
  echo "Could not decrypt secrets.enc.env. Check that your age key is listed in .sops.yaml." >&2
  exit 1
fi
mv "$TMP" .env
trap - EXIT
chmod 600 .env

echo "Wrote .env (mode 600, gitignored). Names set:"
cut -d= -f1 .env | grep -E '^[A-Za-z_][A-Za-z0-9_]*$' | sed 's/^/  /'
