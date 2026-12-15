# Backup and Disaster Recovery Guide

This repository provides portable PostgreSQL backup and restore scripts using `pg_dump` and `psql` (compatible with local PostgreSQL 15–18 and managed Neon Postgres).

## 1. Automated Backup & Restore Scripts

- **Backup script:** [backup_db.sh](../scripts/backup_db.sh)
  - Uses `pg_dump --no-owner --no-privileges --clean --if-exists` so dumps restore cleanly across local roles and managed Postgres hosts.
  - Writes timestamped `.sql` backups into `/backups/` (excluded from Git via [.gitignore](../.gitignore)).
- **Restore script:** [restore_db.sh](../scripts/restore_db.sh)
  - Runs `psql -v ON_ERROR_STOP=1` to abort immediately on any SQL error and outputs a 9-table row count verification table.

### Usage

```bash
# Local backup (defaults to PGDATABASE=enterprise_pm)
./scripts/backup_db.sh

# Backup from a remote Neon / cloud DATABASE_URL
DATABASE_URL="postgresql://user:pass@host/db?sslmode=require" ./scripts/backup_db.sh backups/neon_snapshot.sql

# Restore into a target database
./scripts/restore_db.sh backups/enterprise_pm_YYYYMMDD_HHMMSS.sql enterprise_pm
```

---

## 2. Verified Backup & Restore Proof (Local PostgreSQL 18.4)

Executed on **2026-12-15** against local PostgreSQL `18.4`:

1. **Create backup from `enterprise_pm`:**
   ```text
   $ ./scripts/backup_db.sh backups/verify_backup.sql
   Backup completed: backups/verify_backup.sql
   -rw-r--r--@ 1 yash  staff    29K Dec 15 13:07 backups/verify_backup.sql
   ```

2. **Source `enterprise_pm` row counts:**
   ```text
        table_name     | row_count 
   --------------------+-----------
    ai_recommendations |         0
    audit_logs         |         0
    projects           |         3
    task_dependencies  |         6
    task_history       |         9
    tasks              |        15
    team_members       |         6
    teams              |         2
    users              |         9
   (9 rows)
   ```

3. **Create temporary database, restore, and verify matching row counts:**
   ```text
   $ createdb enterprise_pm_restore_test
   $ ./scripts/restore_db.sh backups/verify_backup.sql enterprise_pm_restore_test
   Restore completed into target: enterprise_pm_restore_test
        table_name     | row_count 
   --------------------+-----------
    ai_recommendations |         0
    audit_logs         |         0
    projects           |         3
    task_dependencies  |         6
    task_history       |         9
    tasks              |        15
    team_members       |         6
    teams              |         2
    users              |         9
   (9 rows)
   ```

4. **Drop temporary test database:**
   ```text
   $ dropdb enterprise_pm_restore_test
   ```
   All 9 tables matched identically across source and restored databases, and `enterprise_pm_restore_test` was dropped cleanly.

---

## 3. Recommended Production Schedule

- **Pre-release / pre-migration:** Run `./scripts/backup_db.sh` before applying any schema changes.
- **Automated nightly snapshots:** Enable managed Neon point-in-time recovery (PITR) alongside daily off-cluster `pg_dump` exports encrypted at rest.
- **Quarterly restore drills:** Restore the latest snapshot into an isolated staging database and verify row counts and application health endpoints.
