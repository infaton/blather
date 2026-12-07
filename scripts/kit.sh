#!/usr/bin/env bash
# One check for the local kit. It does not install 1C, does not ask for root,
# and does not open a door to the network.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js не найден"
  exit 1
fi

echo "Корень: $ROOT"
npx tsx src/cli/index.ts init >/dev/null
npx tsx src/cli/index.ts kit
