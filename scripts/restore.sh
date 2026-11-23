#!/usr/bin/env bash
# Restore a KAZI SABA IMS snapshot into a PostgreSQL database.
# Restoration is destructive: point it at a fresh/scratch database, never at the
# live database unless you have explicitly decided to overwrite it.
set -euo pipefail

usage() {
  cat <<'EOF'
Usage:
  scripts/restore.sh --target <postgres-url> (--dir <backup-dir> | --schema-url <url> --seed-url <url>) [--force]

Options:
  --target       Destination database URL (postgres://user:pass@host:port/db)
  --dir          Local backup folder containing schema.sql and seed.sql
  --schema-url   URL to schema.sql (for example a Cloudinary backup link)
  --seed-url     URL to seed.sql (required with --schema-url)
  --force        Allow restoring over the database configured in DATABASE_URL
  -h, --help     Show this help

Examples:
  scripts/restore.sh --target postgres://postgres:postgres@localhost:5432/kazi_saba_restore \
    --dir storage/backups/backup-3

  scripts/restore.sh --target "$RESTORE_DB_URL" \
    --schema-url https://res.cloudinary.com/loulrbd5/raw/upload/.../schema.sql \
    --seed-url https://res.cloudinary.com/loulrbd5/raw/upload/.../seed.sql
EOF
}

TARGET=""
DIR=""
SCHEMA_URL=""
SEED_URL=""
FORCE=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --target) TARGET="${2:-}"; shift 2 ;;
    --dir) DIR="${2:-}"; shift 2 ;;
    --schema-url) SCHEMA_URL="${2:-}"; shift 2 ;;
    --seed-url) SEED_URL="${2:-}"; shift 2 ;;
    --force) FORCE=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $1" >&2; usage; exit 1 ;;
  esac
done

if [[ -z "$TARGET" ]]; then
  echo "Error: --target is required." >&2
  usage
  exit 1
fi

if ! command -v psql >/dev/null 2>&1; then
  echo "Error: psql was not found on PATH. Install the PostgreSQL client first." >&2
  exit 1
fi

if [[ -n "${DATABASE_URL:-}" && "$TARGET" == "$DATABASE_URL" && "$FORCE" -ne 1 ]]; then
  echo "Refusing to restore over the live DATABASE_URL without --force." >&2
  echo "Create a scratch database, for example:" >&2
  echo "  createdb kazi_saba_restore" >&2
  echo "  scripts/restore.sh --target postgres://user:pass@localhost:5432/kazi_saba_restore --dir storage/backups/backup-3" >&2
  exit 1
fi

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

if [[ -n "$SCHEMA_URL" || -n "$SEED_URL" ]]; then
  if [[ -z "$SCHEMA_URL" || -z "$SEED_URL" ]]; then
    echo "Error: --schema-url and --seed-url must be provided together." >&2
    exit 1
  fi
  echo "Downloading snapshot files..."
  curl -fsSL "$SCHEMA_URL" -o "$WORK/schema.sql"
  curl -fsSL "$SEED_URL" -o "$WORK/seed.sql"
elif [[ -n "$DIR" ]]; then
  cp "$DIR/schema.sql" "$WORK/schema.sql"
  cp "$DIR/seed.sql" "$WORK/seed.sql"
else
  echo "Error: provide --dir or --schema-url/--seed-url." >&2
  usage
  exit 1
fi

for file in schema.sql seed.sql; do
  if [[ ! -s "$WORK/$file" ]]; then
    echo "Error: $file is missing or empty." >&2
    exit 1
  fi
done

if ! head -n 20 "$WORK/seed.sql" | grep -qi 'KAZI SABA'; then
  echo "Warning: seed.sql does not look like a KAZI SABA snapshot." >&2
fi

echo "Applying schema.sql..."
psql "$TARGET" -v ON_ERROR_STOP=1 -q -f "$WORK/schema.sql"

echo "Applying seed.sql in a single transaction..."
psql "$TARGET" -v ON_ERROR_STOP=1 -q -1 -f "$WORK/seed.sql"

echo "Restore complete. Sign in with the seeded accounts (password from the seed run)."
