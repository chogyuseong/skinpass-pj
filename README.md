# 스킨패스

식품 라벨과 카페·외식 메뉴의 피부 부하를 계산하는 모바일 PWA입니다. 점수는 `src/shared/engine`의 순수 함수가 계산합니다. API 키 없이 동작합니다.

이어서 작업할 때는 [배포 이어하기](배포이어하기.md)를 먼저 읽습니다.

## 주요 기능
- 바코드 스캔. 카메라를 쓸 수 없으면 검색에 바코드 숫자를 입력합니다.
- 이름, 초성(`ㅅㄹㅁ`), 영문(`almond`) 검색. 초성과 영문은 내장 상품과 메뉴만 찾습니다. 상품이나 메뉴를 추가하면 `src/shared/data/searchAliases.ts`에도 한 줄 더합니다.
- 피부 부하 점수, 유제품 완전 차단, 카페·외식 메뉴, 식단 기록과 72시간 트리거 분석. 기록은 기기에만 저장합니다.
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

## 상품 데이터 채우기
1. `FOODSAFETY_API_KEY=... npm run data:collect -- 바코드목록.txt` 로 식품안전나라 정보를 `data/review/pending.json`에 모읍니다.
   키가 없으면 2번부터 시작합니다. `npm run data:review`의 화면에서 새 상품을 직접 추가할 수 있습니다.
2. `npm run data:review`를 열고 **포장지를 보고** 원재료, 알레르기 표시, `milkOnLabel`, `reviewedOn`을 채웁니다. 식품안전나라 정보에는 알레르기 표시가 없어 우유 없음을 판단할 수 없습니다.
3. `npm run data:apply` 로 SQL을 만들고, 내용을 확인한 뒤 출력된 명령을 순서대로 실행합니다. `…-1.sql`이 본문이고, `…-2-check.sql`은 "우유 있음" 검수가 있을 때만 생기는 확인 조회입니다. 확인 결과의 `"results"`가 `[]`여야 정상이며, 바코드가 나오면 [운영 안내](docs/operations.md)를 봅니다.

우유 없음은 **다른 날 두 번** 확인해야 앱에 "우유 표시 없음"으로 나옵니다. 두 번째에는 처음 적은 내용이 보이지 않습니다.

요청이 많은 상품은 D1의 `product_requests`에서 볼 수 있습니다.

## 운영
백업, 복원, 오류 확인은 [docs/operations.md](docs/operations.md)를 봅니다. 매일 자동 점검(`.github/workflows/ops.yml`)은 저장소 시크릿에 Cloudflare 토큰을 넣어야 동작하고, 지금은 건너뜁니다. 법률 문서는 [docs/legal](docs/legal)의 초안이며 검토 전입니다.

## 배포
`wrangler.toml`의 배포 순서를 따릅니다. `npm run seed:generate`로 `db/seed.sql`을 갱신합니다. 없는 주소에는 `public/404.html`이 404로 나갑니다.

## 주의
- 앱은 내장 정보를 먼저 보여주고 D1 정보로 갱신합니다. `updated_at`이 앱보다 오래된 D1 정보는 무시하므로, D1을 고칠 때는 `updated_at`도 갱신하세요. 시드를 고치면 `UPDATED` 날짜를 올리고 D1에 다시 적용하세요.
- 시드 데이터는 상품마다 `sourceNote`에 근거를 적습니다. 추정 바코드는 넣지 않습니다.
- 우유가 없음을 보장하지 않습니다. "알레르기 안전"으로 안내하지 마세요.
- 일부 데이터는 [Open Food Facts](https://world.openfoodfacts.org)(ODbL)에서 가져왔습니다.
