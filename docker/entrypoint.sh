#!/bin/sh
set -e

PRISMA="/app/db/node_modules/.bin/prisma"

if [ "${SKIP_MIGRATIONS}" != "true" ]; then
  echo "[entrypoint] applying database migrations..."
  attempt=1
  until node "$PRISMA" migrate deploy --schema /app/prisma/schema.prisma; do
    if [ "$attempt" -ge 12 ]; then
      echo "[entrypoint] migrations failed after $attempt attempts" >&2
      exit 1
    fi
    echo "[entrypoint] database not ready (attempt $attempt), retrying in 5s..." >&2
    attempt=$((attempt + 1))
    sleep 5
  done
fi

if [ "${SEED_BASE}" = "true" ]; then
  echo "[entrypoint] running foundation seed (idempotent)..."
  /app/db/node_modules/.bin/tsx /app/prisma/seed.ts
fi

echo "[entrypoint] starting KAZI SABA IMS on port ${PORT:-3000}"
exec node server.js
