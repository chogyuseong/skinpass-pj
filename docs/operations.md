# 운영 안내

## 한 번에 점검하기
    scripts/ops-report.sh <DB> [환경]

최근 오류, 요청이 많은 상품, 값이 이상한 상품, 검수 뒤의 신고, 다시 검수할 상품을 보여줍니다. 원격 D1을 읽기만 하며, 요청이 많은 상품을 뺀 나머지 중 하나라도 있으면 종료 코드 2로 끝납니다.
정기 실행은 설정하지 않았습니다. cron 등에 등록하려면 Cloudflare 로그인이 유지되는 컴퓨터가 필요합니다.

## 오류 확인
    npx wrangler d1 execute <DB> --remote --command "SELECT * FROM error_events ORDER BY day DESC, event_count DESC LIMIT 20"

메시지와 사용자 정보는 저장하지 않습니다. `source`의 파일 이름과 줄 번호를 같은 커밋으로 빌드한 파일과 대조합니다. 자동 알림은 없으므로 배포 뒤에는 직접 확인합니다.

## 요청이 많은 상품
    npx wrangler d1 execute <DB> --remote --command "SELECT * FROM product_requests ORDER BY request_count DESC LIMIT 20"

## 검수 유지
- `scripts/ops-report.sh`가 "포장지와 다르다는 신고"와 "다시 검수할 상품"(유효기간 30일 전)을 보여줍니다.
- 다시 검수할 때도 다른 날 두 번 확인합니다. 첫 번째만 마치고 적용하면 "확인되지 않음"이 되므로 두 번째까지 마친 뒤 적용합니다.
- 신고된 상품은 포장지를 다시 확인하고 **신고 다음 날 이후 날짜로** 검수해야 "우유 표시 없음"으로 돌아옵니다.

- 검수 화면에서 임시 저장이나 처음부터 다시 확인으로 되돌린 상품은, 다음 `npm run data:apply`의 SQL을 적용할 때 "확인되지 않음"으로 돌아갑니다.
- "우유 있음"으로 확인했던 상품을 "우유 없음"으로 바꾸려면 검수 화면의 확인란을 체크해야 합니다.
- 시드의 `UPDATED`를 올려 다시 적용하면 "우유 있음" 검수는 남고 "우유 없음" 검수는 비워집니다. 다시 두 번 확인하세요.

## 백업
    scripts/backup.sh <DB> [환경]

데이터를 바꾸기 전마다 실행합니다. `backups/`는 저장소에 올리지 않으므로 다른 곳에도 보관하세요.

## 복원
1. 새 D1을 만들고 백업 파일을 적용합니다. 운영 중인 DB에 바로 덮어쓰지 않습니다.
2. 상품 수와 알레르기 표시를 확인합니다.
3. `wrangler.toml`의 `database_id`를 바꿔 배포합니다.

최근 실수는 Cloudflare D1 Time Travel로도 되돌릴 수 있습니다(`npx wrangler d1 time-travel info <DB>`).

## 잘못된 알레르기 정보를 발견했을 때
1. 백업한 뒤 D1에서 해당 상품의 `allergy_statement`를 고치고 `updated_at`을 오늘로 바꿉니다.
2. 앱에 내장된 시드도 고치고 `UPDATED`를 올려 배포합니다. 오프라인 사용자는 내장 정보를 봅니다.
