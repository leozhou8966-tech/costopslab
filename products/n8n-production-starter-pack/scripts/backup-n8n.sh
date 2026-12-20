#!/usr/bin/env bash
set -euo pipefail

# Automated daily PostgreSQL backup with retention pruning.
# Add to crontab: 0 3 * * * /opt/n8n-starter/scripts/backup-n8n.sh >> /var/log/n8n-backup.log 2>&1

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
BACKUP_DIR="${BACKUP_DIR:-$PROJECT_DIR/backups}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"

if [ -f "$PROJECT_DIR/.env" ]; then
  set -a
  # shellcheck disable=SC1091
  source "$PROJECT_DIR/.env"
  set +a
fi

mkdir -p "$BACKUP_DIR"
OUT_FILE="$BACKUP_DIR/n8n-db-${TIMESTAMP}.sql.gz"

echo "[backup] Starting PostgreSQL dump -> $OUT_FILE"
docker compose -f "$PROJECT_DIR/docker-compose.yml" exec -T postgres \
  pg_dump -U "${POSTGRES_USER:-n8n}" "${POSTGRES_DB:-n8n}" | gzip -9 > "$OUT_FILE"

if [ ! -s "$OUT_FILE" ]; then
  echo "[backup] ERROR: Backup file is empty!" >&2
  exit 1
fi

# Prune backups older than RETENTION_DAYS
find "$BACKUP_DIR" -type f -name "n8n-db-*.sql.gz" -mtime +"$RETENTION_DAYS" -delete
echo "[backup] Completed successfully. Size: $(du -h "$OUT_FILE" | cut -f1)"
