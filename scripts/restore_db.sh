#!/usr/bin/env bash
set -euo pipefail

export PATH="/opt/homebrew/bin:/usr/local/bin:${PATH}"

if [ "$#" -lt 1 ]; then
  echo "Usage: $0 <backup_sql_file> [target_database_or_url]" >&2
  exit 1
fi

BACKUP_FILE="$1"
TARGET="${2:-${DATABASE_URL:-${PGDATABASE:-enterprise_pm}}}"

if [ ! -f "${BACKUP_FILE}" ]; then
  echo "Error: backup file not found: ${BACKUP_FILE}" >&2
  exit 1
fi

if ! command -v psql >/dev/null 2>&1; then
  echo "Error: psql not found on PATH." >&2
  exit 1
fi

psql "${TARGET}" -v ON_ERROR_STOP=1 -f "${BACKUP_FILE}" >/dev/null

echo "Restore completed into target: ${TARGET%%@*}"
psql "${TARGET}" -v ON_ERROR_STOP=1 -c "
SELECT 'users' AS table_name, COUNT(*) AS row_count FROM users
UNION ALL SELECT 'teams', COUNT(*) FROM teams
UNION ALL SELECT 'team_members', COUNT(*) FROM team_members
UNION ALL SELECT 'projects', COUNT(*) FROM projects
UNION ALL SELECT 'tasks', COUNT(*) FROM tasks
UNION ALL SELECT 'task_dependencies', COUNT(*) FROM task_dependencies
UNION ALL SELECT 'task_history', COUNT(*) FROM task_history
UNION ALL SELECT 'ai_recommendations', COUNT(*) FROM ai_recommendations
UNION ALL SELECT 'audit_logs', COUNT(*) FROM audit_logs
ORDER BY table_name;
"
