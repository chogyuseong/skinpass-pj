#!/bin/sh
# 운영 점검: scripts/ops-report.sh <데이터베이스> [환경]   예) scripts/ops-report.sh skinpass-staging staging
# 원격 D1을 읽기만 한다. 종료 코드: 0 이상 없음, 2 확인할 것이 있음, 그 밖의 값은 점검 자체가 실패한 것이다.
# 2가 되는 경우: 최근 화면 오류, 값이 이상한 상품, 검수 뒤에 들어온 신고, 유효기간이 끝났거나 30일 안에 끝나는 검수, 빈 표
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
errors=$(query "SELECT day, name, source, via, kind, tab, version, event_count FROM error_events WHERE day >= date('now', '-1 day') ORDER BY event_count DESC LIMIT 20")
echo "최근 이틀의 화면 오류: $errors"
[ "$errors" = '[]' ] || status=2

# 사용 횟수(정보만 보여 주고 종료 코드에는 반영하지 않는다). 지표의 뜻은 docs/metrics.md에 있다.
# 표가 아직 없어도(마이그레이션 전) 점검 전체를 실패로 만들지 않는다.
usage=$(query "SELECT day, name, event_count FROM usage_events WHERE day >= date('now', '+9 hours', '-7 days') ORDER BY day DESC, name" 2>/dev/null) || usage='(조회하지 못함: usage_events 표가 있는지 확인)'
echo "최근 7일 사용 횟수: $usage"

requests=$(query "SELECT barcode, request_count, last_requested_on FROM product_requests ORDER BY request_count DESC LIMIT 20")
echo "요청이 많은 미등록 상품: $requests"

# 근거가 전혀 없는 상품은 판정할 수 없다. 날짜가 미래이거나 형식이 다르면 앱이 그 정보를 받지 않는다.
broken=$(query "SELECT id FROM products WHERE (trim(raw_ingredients) = '' AND trim(allergy_statement) = '') OR updated_at > date('now', '+1 day') OR updated_at NOT GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' OR verified_on > date('now', '+1 day') OR verified_on NOT GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'")
echo "확인이 필요한 상품: $broken"
[ "$broken" = '[]' ] || status=2

# 포장지와 다르다는 신고가 '우유 없음' 검수 뒤에 들어온 상품. 다시 검수하기 전까지 앱에서 '확인되지 않음'이다.
# '우유 있음' 상품은 신고가 와도 계속 차단되므로 넣지 않는다.
# 검수한 적 없는 상품의 신고는 달라질 것이 없으므로 여기에 넣지 않는다.
reported=$(query "SELECT r.barcode, p.name, r.report_count, r.last_reported_on FROM label_reports r JOIN products p ON p.barcode = r.barcode WHERE p.milk_on_label = 0 AND p.verified_on IS NOT NULL AND r.last_reported_on >= p.verified_on")
echo "포장지와 다르다는 신고: $reported"
[ "$reported" = '[]' ] || status=2

# 유효기간(183일, src/shared/engine/dairyVerdict.ts의 VALID_DAYS)이 30일 안에 끝나거나 이미 끝난 검수
expiring=$(query "SELECT barcode, name, verified_on FROM products WHERE milk_on_label = 0 AND verified_on < date('now', '-153 days') ORDER BY verified_on LIMIT 50")
echo "다시 검수할 상품: $expiring"
[ "$expiring" = '[]' ] || status=2

counts=$(query "SELECT (SELECT count(*) FROM products) AS products, (SELECT count(*) FROM franchise_menus) AS menus")
echo "전체: $counts"
printf '%s' "$counts" | jq -e '.[0].products > 0 and .[0].menus > 0' >/dev/null || status=2
exit "$status"
