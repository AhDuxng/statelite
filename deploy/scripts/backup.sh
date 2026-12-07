#!/usr/bin/env bash
# Sao lưu DB hằng đêm. Cron gợi ý: 30 2 * * * /opt/statelite/deploy/scripts/backup.sh
# Bố cục một máy: STATELITE_LAYOUT=single-host
set -euo pipefail
umask 077
cd "$(dirname "$0")/../${STATELITE_LAYOUT:-central}"
set -a; source .env; set +a

BACKUP_DIR="${BACKUP_DIR:-/var/backups/statelite}"
BACKUP_KEEP="${BACKUP_KEEP:-14}"
mkdir -p -m 700 "$BACKUP_DIR"
file="$BACKUP_DIR/statelite-$(date -u +%Y%m%dT%H%M%SZ).dump"

docker compose exec -T postgres pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc > "$file.tmp"
mv "$file.tmp" "$file"

ls -1t "$BACKUP_DIR"/statelite-*.dump | tail -n +"$((BACKUP_KEEP + 1))" | xargs -r rm --

if [[ -n "${BACKUP_TARGET:-}" ]]; then
  rsync -a --delete "$BACKUP_DIR"/ "$BACKUP_TARGET"/
fi
