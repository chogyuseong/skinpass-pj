#!/bin/sh
# D1 백업: scripts/backup.sh <데이터베이스> [환경]   예) scripts/backup.sh skinpass-staging staging
# 원격 데이터를 읽기만 하며, 만든 파일을 SQLite로 열어 복원할 수 있는지 확인한다.
set -eu
db=${1:?데이터베이스 이름이 필요합니다}
env=${2:-}
mkdir -p backups
file="backups/$db-$(date +%Y%m%d-%H%M%S).sql"
if [ -n "$env" ]; then npx wrangler d1 export "$db" --env "$env" --remote --output "$file"; else npx wrangler d1 export "$db" --remote --output "$file"; fi
# 복원·행 수·integrity_check 확인. sqlite3 명령이 없으면 Python의 sqlite3 모듈로 한다(scripts/verify-backup.sh).
sh "$(dirname "$0")/verify-backup.sh" "$file"
echo "백업 확인 완료: $file"
# 확인을 마친 백업을 BACKUP_COPY_DIR에도 복사한다(저장소 밖 보관용). docs/operations.md "백업"
# 기본은 바탕화면의 skinpass-backups(deploy-staging.sh와 같음). 따로 돌릴 때 복사를 빠뜨리지 않게 기본으로 켠다(2026-12-17).
# 다른 곳에 두려면 BACKUP_COPY_DIR="경로", 복사하지 않으려면 BACKUP_COPY_DIR="" 를 앞에 붙인다.
BACKUP_COPY_DIR="${BACKUP_COPY_DIR-$HOME/Desktop/skinpass-backups}"
if [ -n "$BACKUP_COPY_DIR" ]; then
  mkdir -p "$BACKUP_COPY_DIR"
  cp "$file" "$BACKUP_COPY_DIR/"
  echo "복사함: $BACKUP_COPY_DIR/$(basename "$file")"
fi
