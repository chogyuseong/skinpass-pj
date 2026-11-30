#!/bin/sh
# 운영 점검: scripts/ops-report.sh <데이터베이스> [환경]   예) scripts/ops-report.sh skinpass-staging staging
# 원격 D1을 읽기만 한다. 종료 코드: 0 이상 없음, 2 확인할 것이 있음, 그 밖의 값은 점검 자체가 실패한 것이다.
# 예약 실행에 쓰려면 종료 코드가 0이 아닐 때 알림을 보내게 한다.
set -eu
db=${1:?데이터베이스 이름이 필요합니다}
env=${2:-}

# SQL 하나를 실행해 결과 행만 JSON으로 출력한다. 응답을 읽지 못하면 '이상 없음'으로 넘어가지 않고 멈춘다.
query() {
  if [ -n "$env" ]; then out=$(npx wrangler d1 execute "$db" --env "$env" --remote --json --command "$1"); else out=$(npx wrangler d1 execute "$db" --remote --json --command "$1"); fi
  printf '%s' "$out" | jq -ec 'if .[0].success then .[0].results else error("조회 실패") end'
}

status=0
errors=$(query "SELECT day, name, source, event_count FROM error_events WHERE day >= date('now', '-1 day') ORDER BY event_count DESC LIMIT 20")
echo "최근 이틀의 화면 오류: $errors"
[ "$errors" = '[]' ] || status=2

requests=$(query "SELECT barcode, request_count, last_requested_on FROM product_requests ORDER BY request_count DESC LIMIT 20")
echo "요청이 많은 미등록 상품: $requests"

# 근거가 전혀 없는 상품은 판정할 수 없고, 중복되거나 깨진 값은 화면 오류로 이어진다.
broken=$(query "SELECT id FROM products WHERE (trim(raw_ingredients) = '' AND trim(allergy_statement) = '') OR updated_at > date('now', '+1 day') OR updated_at NOT GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'")
echo "확인이 필요한 상품: $broken"
[ "$broken" = '[]' ] || status=2

counts=$(query "SELECT (SELECT count(*) FROM products) AS products, (SELECT count(*) FROM franchise_menus) AS menus")
echo "전체: $counts"
printf '%s' "$counts" | jq -e '.[0].products > 0 and .[0].menus > 0' >/dev/null || status=2
exit "$status"
