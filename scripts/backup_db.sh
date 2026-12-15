#!/usr/bin/env bash
set -euo pipefail

export PATH="/opt/homebrew/bin:/usr/local/bin:${PATH}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
BACKUP_DIR="${REPO_ROOT}/backups"
mkdir -p "${BACKUP_DIR}"

TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
OUTPUT_FILE="${1:-${BACKUP_DIR}/enterprise_pm_${TIMESTAMP}.sql}"

if ! command -v pg_dump >/dev/null 2>&1; then
  echo "Error: pg_dump not found on PATH." >&2
  exit 1
fi

if [ -n "${DATABASE_URL:-}" ]; then
  pg_dump --no-owner --no-privileges --clean --if-exists --dbname="${DATABASE_URL}" --file="${OUTPUT_FILE}"
else
  SOURCE_DB="${PGDATABASE:-enterprise_pm}"
  pg_dump --no-owner --no-privileges --clean --if-exists --dbname="${SOURCE_DB}" --file="${OUTPUT_FILE}"
fi

echo "Backup completed: ${OUTPUT_FILE}"
ls -lh "${OUTPUT_FILE}"
