#!/bin/bash
# 스테이징 배포를 한 번에: scripts/deploy-staging.sh [--dry-run] [--yes] [SQL 파일 ...]
#   예) scripts/deploy-staging.sh                                     코드만 바뀐 경우
#       scripts/deploy-staging.sh db/seed.sql                         시드를 고친 경우
#       scripts/deploy-staging.sh db/migrations/2026-12-10-error-context.sql   표 구조가 바뀐 경우
#
# 순서(배포이어하기.md "배포 순서"과 같음)
#   1 확인: main 브랜치, 커밋하지 않은 변경 없음, origin/main에 푸시됨, 이 커밋의 GitHub 자동 검사 통과(진행 중이면 기다림)
#   2 npm ci, 타입 검사, 테스트, 빌드
#   3 D1 백업(BACKUP_COPY_DIR, 기본 ~/Desktop/skinpass-backups 에도 복사). 2026-12-07에 복사를 빠뜨린 일이 있어 기본으로 켠다
#   4 db/schema.sql, 그다음 인자로 준 SQL 파일을 준 순서대로 적용. 코드보다 먼저 적용해야 하는 마이그레이션을 여기서 넣는다
#   5 wrangler deploy
#   6 배포 뒤 확인: 화면 파일이 이번 빌드와 같은지(최대 60초 기다림), /·상태·상품 200, 없는 API 404
#   7 ops-report. 종료 코드 2(확인할 것 있음)는 배포 실패가 아니므로 알리기만 한다
# 끝나면 docs/작업기록.md에 적을 값(커밋, 버전, 백업 파일)을 출력한다.
#
# --dry-run: 1·2만 하고, 원격(D1·Worker)에는 아무것도 하지 않은 채 할 일을 보여 준다
# --yes: 원격을 바꾸기 전에 묻지 않는다
# 운영 환경에는 쓰지 않는다(운영은 아직 없음. 배포이어하기.md "배포 순서" "운영").
set -euo pipefail

DB=skinpass-staging
ENV=staging
BASE=https://skinpass-staging.guseong-family.workers.dev
PRODUCT_ID=p-type-banana-milk
export BACKUP_COPY_DIR="${BACKUP_COPY_DIR:-$HOME/Desktop/skinpass-backups}"

dry=0; yes=0; sql=()
# macOS 기본 bash(3.2)는 set -u에서 빈 배열을 펼치면 멈추므로 아래처럼 펼친다.
sql_list() { [ ${#sql[@]} -eq 0 ] || printf ' %s' "${sql[@]}"; }
for arg in "$@"; do
  case "$arg" in
    --dry-run) dry=1 ;;
    --yes) yes=1 ;;
    -h|--help) sed -n '2,21p' "$0"; exit 0 ;;
    -*) echo "모르는 옵션: $arg" >&2; exit 64 ;;
    *) [ -f "$arg" ] || { echo "SQL 파일이 없습니다: $arg" >&2; exit 64; }; sql+=("$arg") ;;
  esac
done

step() { printf '\n== %s\n' "$1"; }
fail() { echo "멈춤: $1" >&2; exit 1; }
cd "$(dirname "$0")/.."

step "1 확인"
[ "$(git rev-parse --abbrev-ref HEAD)" = main ] || fail "main 브랜치가 아닙니다"
[ -z "$(git status --porcelain)" ] || fail "커밋하지 않은 변경이 있습니다(git status)"
git fetch -q origin main
head=$(git rev-parse HEAD)
[ "$head" = "$(git rev-parse origin/main)" ] || fail "origin/main과 다릅니다. 푸시했는지 확인하세요"
short=$(git rev-parse --short HEAD)
run=$(gh run list --commit "$head" --limit 1 --json databaseId --jq '.[0].databaseId // empty')
[ -n "$run" ] || fail "커밋 $short 의 GitHub 자동 검사를 찾지 못했습니다(푸시 직후면 잠시 뒤 다시)"
gh run watch "$run" --exit-status >/dev/null 2>&1 || true
conclusion=$(gh run view "$run" --json conclusion --jq .conclusion)
[ "$conclusion" = success ] || fail "GitHub 자동 검사 결과: $conclusion (gh run view $run)"
echo "커밋 $short, GitHub 자동 검사 통과"

step "2 빌드와 테스트"
npm ci --silent
npm run -s typecheck
npx vitest run --reporter=dot 2>&1 | tail -4
npm run -s build >/dev/null
js=$(cd dist/assets && ls index-*.js)
echo "빌드: $js"

step "할 일"
echo "  D1 백업 → db/schema.sql$(sql_list) → Worker 배포($ENV)"
if [ "$dry" = 1 ]; then echo "--dry-run: 원격에는 아무것도 하지 않았습니다"; exit 0; fi
if [ "$yes" = 0 ]; then
  read -r -p "스테이징 D1과 Worker를 바꿉니다. 계속할까요? [y/N] " answer
  [ "$answer" = y ] || [ "$answer" = Y ] || fail "취소함"
fi

step "3 D1 백업"
backup_out=$(scripts/backup.sh "$DB" "$ENV" 2>&1) || { echo "$backup_out" >&2; fail "백업 실패. 아무것도 바꾸지 않았습니다"; }
echo "$backup_out" | grep -E '^(확인 수단|products|franchise_menus):|백업 확인 완료|복사함'
backup=$(echo "$backup_out" | sed -n 's/^백업 확인 완료: //p')

step "4 D1 적용"
for file in db/schema.sql ${sql[@]+"${sql[@]}"}; do
  npx wrangler d1 execute "$DB" --env "$ENV" --remote --file="$file" >/dev/null || fail "$file 적용 실패. 백업: $backup"
  echo "적용: $file"
done

step "5 배포"
deploy_out=$(npx wrangler deploy --env "$ENV" 2>&1) || { echo "$deploy_out" >&2; fail "배포 실패. D1은 이미 바뀌었습니다. 백업: $backup"; }
version=$(echo "$deploy_out" | sed -n 's/.*Version ID: *//p' | head -1)
echo "버전 $version"

step "6 배포 뒤 확인"
live=''
for _ in $(seq 1 12); do
  live=$(curl -fsS "$BASE/" | grep -o 'assets/index-[^"]*\.js' | head -1 | sed 's#assets/##') || true
  [ "$live" = "$js" ] && break
  sleep 5
done
[ "$live" = "$js" ] || fail "화면 파일이 이번 빌드와 다릅니다(스테이징 $live, 빌드 $js)"
echo "화면 파일 일치: $js"
check() {
  code=$(curl -s -o /dev/null -w '%{http_code}' "$BASE$1")
  [ "$code" = "$2" ] || fail "$1 이 $code 입니다($2 이어야 함)"
  echo "$code $1"
}
check / 200
check /api/health 200
check "/api/products/id/$PRODUCT_ID" 200
check /api/nope-404-check 404

step "7 운영 점검"
set +e
scripts/ops-report.sh "$DB" "$ENV"
ops=$?
set -e
case "$ops" in
  0) echo "ops-report 이상 없음(종료 코드 0)" ;;
  2) echo "ops-report 확인할 것 있음(종료 코드 2). 위 내용이 이번 배포와 관계있는지 보세요" ;;
  *) echo "ops-report 실행 실패(종료 코드 $ops)" ;;
esac

step "docs/작업기록.md에 적을 값"
echo "커밋 $short, 버전 ${version:0:8}, 백업 $backup, D1 적용: db/schema.sql$(sql_list), 화면 파일 $js, ops-report 종료 코드 $ops"
