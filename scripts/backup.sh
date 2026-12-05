#!/bin/sh
# D1 백업: scripts/backup.sh <데이터베이스> [환경]   예) scripts/backup.sh skinpass-staging staging
# 원격 데이터를 읽기만 하며, 만든 파일을 SQLite로 열어 복원할 수 있는지 확인한다.
set -eu
db=${1:?데이터베이스 이름이 필요합니다}
env=${2:-}
mkdir -p backups
file="backups/$db-$(date +%Y%m%d-%H%M%S).sql"
if [ -n "$env" ]; then npx wrangler d1 export "$db" --env "$env" --remote --output "$file"; else npx wrangler d1 export "$db" --remote --output "$file"; fi
check=$(mktemp -d)
trap 'rm -rf "$check"' EXIT
sqlite3 -bail "$check/restore.db" < "$file"
for table in products franchise_menus; do
  count=$(sqlite3 "$check/restore.db" "SELECT count(*) FROM $table")
  echo "$table: $count"
  [ "$count" -gt 0 ] || { echo "$table 이 비어 있습니다. 백업을 믿지 마세요." >&2; exit 1; }
done
[ "$(sqlite3 "$check/restore.db" 'PRAGMA integrity_check')" = ok ]
echo "백업 확인 완료: $file"
# BACKUP_COPY_DIR을 주면 확인을 마친 백업을 그 폴더에도 복사한다(저장소 밖 보관용). docs/operations.md "백업"
# 예) BACKUP_COPY_DIR="$HOME/Desktop/skinpass-backups" scripts/backup.sh skinpass-staging staging
if [ -n "${BACKUP_COPY_DIR:-}" ]; then
  mkdir -p "$BACKUP_COPY_DIR"
  cp "$file" "$BACKUP_COPY_DIR/"
  echo "복사함: $BACKUP_COPY_DIR/$(basename "$file")"
fi
