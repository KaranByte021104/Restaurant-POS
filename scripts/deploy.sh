#!/usr/bin/env bash
# Idempotent production deploy (Sprint 21). Run from repo root on the server.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

if ! command -v pnpm >/dev/null 2>&1; then
  echo "pnpm is required" >&2
  exit 1
fi

pnpm install --frozen-lockfile
pnpm db:migrate
pnpm --filter @pos/shared build
pnpm --filter @pos/server build

if command -v pm2 >/dev/null 2>&1; then
  pm2 reload ecosystem.config.js --env production || pm2 start ecosystem.config.js --env production
else
  echo "pm2 not found — build complete; start the server manually." >&2
fi
