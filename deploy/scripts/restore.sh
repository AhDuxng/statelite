#!/usr/bin/env bash
# Khôi phục bản sao lưu vào DB tạm để kiểm tra: ./restore.sh /var/backups/statelite/statelite-XXXX.dump
set -euo pipefail
dump="${1:?cần đường dẫn file .dump}"
cd "$(dirname "$0")/../central"
set -a; source .env; set +a
docker compose exec -T postgres psql -U "$POSTGRES_USER" -d postgres -c "DROP DATABASE IF EXISTS statelite_restore_check;"
docker compose exec -T postgres psql -U "$POSTGRES_USER" -d postgres -c "CREATE DATABASE statelite_restore_check;"
docker compose exec -T postgres pg_restore -U "$POSTGRES_USER" -d statelite_restore_check < "$dump"
docker compose exec -T postgres psql -U "$POSTGRES_USER" -d statelite_restore_check -c "SELECT count(*) AS sessions FROM session;"
