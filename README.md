# 스킨패스

식품 라벨과 카페·외식 메뉴의 피부 부하를 계산하는 모바일 PWA입니다. 점수는 `src/shared/engine`의 순수 함수가 계산합니다. API 키 없이 동작합니다.

이어서 작업할 때는 [현재 상태](현재상태.md)(한 쪽 요약)를 먼저 읽고, 자세한 기록과 절차는 [배포 이어하기](배포이어하기.md)를 봅니다. 출시 준비는 [docs/launch](docs/launch), 설계 결정은 [docs/decisions](docs/decisions)에 있습니다.

## 주요 기능
- 바코드 스캔. 카메라를 쓸 수 없으면 검색에 바코드 숫자를 입력합니다.
- 이름, 초성(`ㅅㄹㅁ`), 영문(`almond`) 검색. 초성과 영문은 내장 상품과 메뉴만 찾습니다. 상품이나 메뉴를 추가하면 `src/shared/data/searchAliases.ts`에도 한 줄 더합니다.
- 피부 부하 점수, 유제품 완전 차단, 카페·외식 메뉴, 식단 기록과 72시간 트리거 분석. 점수의 뜻과 "확인되지 않음"의 이유를 화면에서 설명합니다.
- 먹은 양(절반·1개·1.5개·2개)을 고르면 점수를 그만큼 곱해 기록합니다(`src/client/lib/portion.ts`).
- 등록되지 않은 음식은 이름과 들어 있던 것을 골라 어림 점수로 직접 기록합니다(`src/client/lib/manualLog.ts`).
- 지난 7일까지 기록 시각과 체크인을 고칠 수 있습니다.
- 등록 요청한 바코드를 기기에 남겨 두고, 하루 한 번 확인해 등록되면 알립니다(`src/client/lib/requestWatch.ts`).
- 아침 체크인 푸시 알림(7~10시 중 선택). 아래 "알림"을 봅니다.
- 처음 열면 소개를 보여 주고 예시 상품으로 체험하게 한 뒤 우유·피부 타입을 묻고 홈 화면 설치를 알립니다. 카메라는 "카메라 켜기" 버튼을 한 번 눌러야 켜집니다.
- 기록은 기기에만 저장합니다. 서버에 남는 것은 등록 요청·신고한 바코드, 오류와 사용 종류의 날짜별 횟수([지표](docs/metrics.md)), 그리고 알림을 켠 경우의 알림 주소와 시각뿐입니다.
- 오프라인에서는 내장 정보로 동작합니다.

## 실행
    npm install
    npm run build && npm run dev:worker     # http://localhost:8787

화면을 개발할 때는 `npm run dev:worker`와 `npm run dev`를 함께 실행합니다. D1과 Gemini 키가 없어도 사진 판독을 뺀 기능이 동작합니다.

## 검증
    npm run typecheck && npm test && npm run build

`main`에 푸시하거나 풀 리퀘스트를 열면 GitHub가 같은 검사와 `npm audit`를 돌립니다(`.github/workflows/ci.yml`). 배포는 자동으로 하지 않습니다.

상품이 많아졌을 때의 조회 수는 `tests/largeCatalog.test.ts`, 계산량은 `tests/catalogCost.test.ts`가 확인합니다. 내장 상품이 800개쯤 되면 검색 한 번의 D1 조회가 무료 요금제의 한도(50번)를 넘을 수 있습니다.

## 사진 판독
기본으로 꺼져 있습니다. Gemini API 약관이 18세 미만이 이용할 가능성이 큰 서비스를 제한합니다. 켜려면 빌드할 때 `VITE_PHOTO_SCAN=on`, Worker에 `PHOTO_SCAN=on`을 모두 설정합니다.

## 알림
아침 체크인 알림은 내용 없는 웹 푸시입니다. 10분마다 도는 예약 실행(`wrangler.toml`의 `[triggers]`)이 고른 시각의 구독에 보냅니다(`src/worker/push/`). 한 시각에 240명까지 받습니다.

켜려면 VAPID 키 쌍이 필요합니다. 공개키와 `VAPID_SUBJECT`(https 주소나 mailto:)는 `wrangler.toml`의 vars에, 개인키(JWK)는 `npx wrangler secret put VAPID_PRIVATE_KEY`로 넣습니다. 키가 없으면 알림을 보내지 않고 나머지 기능은 그대로 동작합니다. 개인키를 잃으면 새 키로 바꾸고, 사용자가 앱을 열 때 구독이 새 키로 다시 만들어집니다. 자세한 절차는 [배포 이어하기](배포이어하기.md) "배포 순서"와 [운영 안내](docs/operations.md)의 "아침 체크인 알림"을 봅니다.

iPhone은 홈 화면에 추가한 앱에서만 알림을 받습니다. 실제 휴대폰에서 받아 보는 확인은 아직 하지 않았습니다.

## 사용 지표
앱을 그날 처음 연 것, 바코드 적중 여부, 검색·기록·체크인을 이름만 보내 날짜별 횟수로 모읍니다(`src/client/lib/usage.ts`, `src/worker/routes/usage.ts`). 바코드·검색어·기기 구분 값은 보내지 않습니다. 지표의 뜻과 보는 법은 [docs/metrics.md](docs/metrics.md)에 있습니다.

## 상품 데이터 채우기
1. `FOODSAFETY_API_KEY=... npm run data:collect -- 바코드목록.txt` 로 식품안전나라 정보를 `data/review/pending.json`에 모읍니다.
   키가 없으면 2번부터 시작합니다. `npm run data:review`의 화면에서 새 상품을 직접 추가할 수 있습니다.
2. `npm run data:review`를 열고 **포장지를 보고** 원재료, 알레르기 표시, `milkOnLabel`, `reviewedOn`을 채웁니다. 식품안전나라 정보에는 알레르기 표시가 없어 우유 없음을 판단할 수 없습니다.
3. `npm run data:apply` 로 SQL을 만들고, 내용을 확인한 뒤 출력된 명령을 순서대로 실행합니다. `…-1.sql`이 본문이고, `…-2-check.sql`은 "우유 있음" 검수가 있을 때만 생기는 확인 조회입니다. 확인 결과의 `"results"`가 `[]`여야 정상이며, 바코드가 나오면 [운영 안내](docs/operations.md)를 봅니다.

우유 없음은 **다른 날 두 번** 확인해야 앱에 "우유 표시 없음"으로 나옵니다. 두 번째에는 처음 적은 내용이 보이지 않습니다.

요청이 많은 상품은 D1의 `product_requests`에서 볼 수 있습니다.

## 운영
백업, 복원, 오류 확인은 [docs/operations.md](docs/operations.md)를 봅니다. 운영 점검(`scripts/ops-report.sh <DB> [환경]`)은 최근 7일 사용 횟수도 함께 보여 줍니다. 매일 자동 점검(`.github/workflows/ops.yml`)은 저장소 시크릿에 Cloudflare 토큰을 넣어야 동작하고, 지금은 건너뜁니다. 법률 문서는 [docs/legal](docs/legal)의 초안이며 검토 전입니다.

## 배포
`wrangler.toml`의 배포 순서를 따릅니다. `npm run seed:generate`로 `db/seed.sql`을 갱신합니다. 새 D1에는 `db/schema.sql`만 적용하면 되고, `db/migrations/`는 이미 있는 D1을 바꿀 때 씁니다. `schema.sql`은 여러 번 적용해도 안전하므로 배포할 때마다 먼저 적용합니다(새 표 `usage_events`도 이것으로 만들어집니다). 없는 주소에는 `public/404.html`이 404로 나갑니다.

## 주의
- 점수의 배점에는 아직 출처가 없습니다([점수 근거](docs/scoring-rationale.md)). 예방·치료 효과를 말하지 마세요.
- 앱은 내장 정보를 먼저 보여주고 D1 정보로 갱신합니다. `updated_at`이 앱보다 오래된 D1 정보는 무시하므로, D1을 고칠 때는 `updated_at`도 갱신하세요. 시드를 고치면 `UPDATED` 날짜를 올리고 D1에 다시 적용하세요.
- 시드 데이터는 상품마다 `sourceNote`에 근거를 적습니다. 추정 바코드는 넣지 않습니다.
- 우유가 없음을 보장하지 않습니다. "알레르기 안전"으로 안내하지 마세요.
- 일부 데이터는 [Open Food Facts](https://world.openfoodfacts.org)(ODbL)에서 가져왔습니다.
