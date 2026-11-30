# 스킨패스

식품 라벨과 카페·외식 메뉴의 피부 부하를 계산하는 모바일 PWA입니다. 점수는 `src/shared/engine`의 순수 함수가 계산하며, Gemini는 라벨의 글자만 추출합니다.

## 실행
    npm install
    npm run build && npm run dev:worker     # http://localhost:8787

화면을 개발할 때는 `npm run dev:worker`와 `npm run dev`를 함께 실행합니다. D1과 Gemini 키가 없어도 사진 판독을 뺀 기능이 동작합니다.

## 검증
    npm run typecheck && npm test && npm run build

## 배포
`wrangler.toml`의 배포 순서를 따릅니다. `npm run seed:generate`로 `db/seed.sql`을 갱신합니다.

## 주의
- 앱은 내장 정보를 먼저 보여주고 D1 정보로 갱신합니다. `updated_at`이 앱보다 오래된 D1 정보는 무시하므로, D1을 고칠 때는 `updated_at`도 갱신하세요. 시드를 고치면 `UPDATED` 날짜를 올리고 D1에 다시 적용하세요.
- 시드 데이터는 상품마다 `sourceNote`에 근거를 적습니다. 추정 바코드는 넣지 않습니다.
- 우유가 없음을 보장하지 않습니다. "알레르기 안전"으로 안내하지 마세요.
- 일부 데이터는 [Open Food Facts](https://world.openfoodfacts.org)(ODbL)에서 가져왔습니다.
