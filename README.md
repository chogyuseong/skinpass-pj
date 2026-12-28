# 스킨패스

먹기 전에 무엇이 들었는지 찾아보고 내 피부 기록과 함께 보는 모바일 PWA입니다. 식품 라벨, 카페·외식 메뉴, 음식 사진에서 유제품과 내가 피하는 것을 찾고 피부 부하를 어림합니다. 원하면 유제품을 8주 쉬며(평소대로 2주, 쉬기 6주) 전후 기록을 나란히 볼 수 있습니다. 비교와 점수는 `src/shared`의 순수 함수가 계산합니다. API 키 없이 동작하며, **음식 사진 읽기만 AI 모델을 고를 때까지 "준비 중"입니다**.

이어서 작업할 때는 [현재 상태](현재상태.md)(한 쪽 요약)를 먼저 읽고, 남은 일과 배포 절차는 [배포 이어하기](배포이어하기.md), 끝난 일과 배포·검증 기록은 [작업 기록](docs/작업기록.md)을 봅니다. 출시 준비는 [docs/launch](docs/launch), 설계 결정은 [docs/decisions](docs/decisions)에 있습니다.

## 주요 기능
- 음식 사진: 스캔 탭의 "음식 사진"에서 찍으면 음식 이름, 유제품과 내가 피하는 것, 칼로리·영양 범위를 보이고 한 번에 기록합니다. 모델은 이름·재료·영양 범위만 말하고, 판정과 점수는 앱 코드가 정합니다(`src/shared/photo`). 지금은 모델이 없어 예시 화면만 열립니다. 아래 "음식 사진"을 봅니다.
- 내가 피하는 것: 프로필에서 초콜릿, 견과류, 매운 양념 등을 고르거나 직접 쓰면 바코드·검색·사진 결과 위에 알립니다. 못 찾았을 때는 "없다는 뜻이 아닙니다"라고 적습니다(`src/shared/engine/avoids.ts`).
- 피부 사진: 피부 로그에서 하루 한 장씩 찍어 두 날을 나란히 봅니다. 이 기기(IndexedDB)에만 두고 서버로 보내지 않으며, 점수나 판정을 매기지 않습니다(`src/client/lib/skinPhotos.ts`).
- 유제품 쉬기 8주: 홈에서 하루 두 번 누릅니다(어제 유제품, 오늘 아침 피부). 끝나면 전후 트러블 횟수를 보여 주되 **유제품이 원인인지는 말하지 않습니다**([결정 0005](docs/decisions/0005-유제품쉬기-중심.md)). 날짜와 비교는 `src/shared/engine/dairyBreak.ts`, 화면은 `src/client/components/break`에 있습니다. 유제품 완전 차단을 켠 사람에게는 권하지 않습니다.
- 유제품이 든 카페·외식 메뉴는 펼치지 않아도 "우유 없이 주문"이나 "대신 고르기"가 보입니다. 차단 모드에서는 "대신 고르기"만 보입니다(`src/client/lib/dairyFreeOrder.ts`).
- 바코드 스캔. 카메라를 쓸 수 없으면 검색에 바코드 숫자를 입력합니다.
- 이름, 초성(`ㅅㄹㅁ`), 영문(`almond`) 검색. 초성과 영문은 내장 상품과 메뉴만 찾습니다. 상품이나 메뉴를 추가하면 `src/shared/data/searchAliases.ts`에도 한 줄 더합니다.
- 피부 부하 점수, 유제품 완전 차단, 카페·외식 메뉴, 식단 기록과 72시간 트리거 분석(체크인 14번부터, 우연히 나올 만한 차이는 걸러 냄). 점수의 뜻과 "확인되지 않음"의 이유를 화면에서 설명합니다.
- 목록과 결과 창은 "부담 낮음" 같은 등급 대신 많이 든 성분("유제품 있음", "당류 많음", "많이 든 것 없음")을 보입니다(`src/client/lib/findings.ts`). 오늘 합계는 "한도까지 여유/가까움/넘음"으로 보이고, 정확한 숫자는 결과 창의 "점수 자세히 보기"를 펼쳐야 보입니다(배점에 출처가 없어서. 하루 한도와 기록 버튼은 pt로 남김. `src/client/lib/loadStatus.ts`). 우유 여부를 모르는 메뉴는 "확인되지 않음"으로 보입니다.
- 홈의 물방울은 쉬기 56일 중 답한 날을, 피부 로그의 물방울은 오늘 부하가 하루 한도의 얼마인지를 차오른 높이로 보입니다. 기록하면 방울이 떨어지고 물이 오릅니다. 물빛은 등급에 따라 바뀌지 않고, 상태는 글자와 작은 점으로 알립니다(`src/client/components/ui/LoadDrop.tsx`). 아침 체크인은 홈에서 한 번 눌러 끝냅니다.
- 메뉴와 상품 옆의 그림은 음식 종류만 나타냅니다. 우유 여부를 말하지 않도록 커피와 라떼, 우유와 두유는 같은 그림을 씁니다(`src/client/lib/foodKind.ts`).
- 먹은 양(절반·1개·1.5개·2개)을 고르면 점수를 그만큼 곱해 기록합니다(`src/client/lib/portion.ts`).
- 등록되지 않은 음식은 이름과 들어 있던 것을 골라 어림 점수로 직접 기록합니다(`src/client/lib/manualLog.ts`).
- 등록되지 않은 바코드에서는 포장지의 알레르기 표시에 우유가 있는지 사용자가 직접 답해 이 기기에만 남기고, 그 자리에서 직접 기록할 수 있습니다("있음"이면 우유 항목을 미리 고름). 같은 바코드를 다시 비추면 "앱이 검수한 정보 아님"과 함께 그 답을 보여 주며, 점수·판정·대체품 추천에는 쓰지 않습니다(`src/client/components/scanner/UnknownProductSheet.tsx`).
- 지난 7일까지 기록 시각과 체크인을 고칠 수 있습니다.
- 등록 요청한 바코드를 기기에 남겨 두고, 하루 한 번 확인해 등록되면 알립니다(`src/client/lib/requestWatch.ts`).
- 아침 체크인 푸시 알림(7~10시 중 선택). 아래 "알림"을 봅니다.
- 처음 열면 소개를 보여 주고 우유를 꼭 피해야 하는지 하나만 묻습니다. 피부 타입은 프로필에서 고릅니다. 카메라는 "카메라 켜기" 버튼을 한 번 눌러야 켜집니다.
- 홈 화면 설치는 식단 기록과 유제품 답이 합쳐서 2번 쌓인 뒤 홈에서 한 번 권합니다(닫으면 다시 안 보임, 홈 화면 앱이면 안 보임). 프로필의 "내 데이터"에는 늘 있습니다(`src/client/lib/install.ts`).
- 기록은 기기에만 저장합니다. 서버에 남는 것은 등록 요청·신고한 바코드, 오류와 사용 종류의 날짜별 횟수([지표](docs/metrics.md)), 그리고 알림을 켠 경우의 알림 주소와 시각뿐입니다.
- 오프라인에서는 내장 정보로 동작합니다.
- 글꼴(Pretendard)은 앱에 들어 있어 외부로 연결하지 않습니다(`src/client/fonts/pretendard`). 프로필의 "오픈소스 라이선스"에서 쓰인 패키지와 글꼴의 라이선스를 볼 수 있습니다(`public/licenses.txt`).

## 실행
    npm install
    npm run build && npm run dev:worker     # http://localhost:8787

화면을 개발할 때는 `npm run dev:worker`와 `npm run dev`를 함께 실행합니다. D1이 없어도 음식 사진 읽기를 뺀 기능이 동작합니다.

## 검증
    npm run typecheck && npm test && npm run build

`main`에 푸시하거나 풀 리퀘스트를 열면 GitHub가 같은 검사와 `npm audit`를 돌립니다(`.github/workflows/ci.yml`). 배포는 자동으로 하지 않습니다.

상품이 많아졌을 때의 조회 수는 `tests/largeCatalog.test.ts`, 계산량은 `tests/catalogCost.test.ts`가 확인합니다. 내장 상품이 800개쯤 되면 검색 한 번의 D1 조회가 무료 요금제의 한도(50번)를 넘을 수 있습니다.

## 화면 색
색은 `src/client/index.css`의 토큰에만 적습니다. 바꾼 뒤에는 `node scripts/measure-palette.ts`로 등급 색과의 구분(색각 이상 포함), 글자 대비, 바탕의 채도를 다시 잽니다. 기준을 어기면 종료 코드 1이 나오고 `tests/theme.test.ts`도 실패합니다. 왜 이 색인지는 [설계](docs/superpowers/specs/2026-12-25-living-ui-design.md)의 "색을 정한 근거"에 있습니다.

## 음식 사진
화면, 판정, 동의, 하루 상한은 만들어져 있고 AI 모델 자리만 비어 있습니다(`src/worker/photo/registry.ts`의 `PROVIDERS`). 모델을 고르면 파일 하나와 설정(`PHOTO_PROVIDER`, `PHOTO_MODEL`, 비밀값 `PHOTO_API_KEY`)으로 켜지고, 앱은 다시 빌드하지 않아도 저절로 바뀝니다. 고르는 기준, 붙이는 법, 시험하는 법, 켜기 전에 끝낼 일은 [모델 붙이는 법](docs/photo-provider.md)에 있습니다. **법률 검토(미성년자 동의, 사진의 국외 이전) 전에는 켜지 않습니다**([결정 0006](docs/decisions/0006-사진-중심과-모델자리.md)).

## 알림
아침 체크인 알림은 내용 없는 웹 푸시입니다. 10분마다 도는 예약 실행(`wrangler.toml`의 `[triggers]`)이 고른 시각의 구독에 보냅니다(`src/worker/push/`). 한 시각에 240명까지 받습니다.

켜려면 VAPID 키 쌍이 필요합니다. 공개키와 `VAPID_SUBJECT`(https 주소나 mailto:)는 `wrangler.toml`의 vars에, 개인키(JWK)는 `npx wrangler secret put VAPID_PRIVATE_KEY`로 넣습니다. 키가 없으면 알림을 보내지 않고 나머지 기능은 그대로 동작합니다. 개인키를 잃으면 새 키로 바꾸고, 사용자가 앱을 열 때 구독이 새 키로 다시 만들어집니다. 자세한 절차는 [배포 이어하기](배포이어하기.md) "배포 순서"와 [운영 안내](docs/operations.md)의 "아침 체크인 알림"을 봅니다.

iPhone은 홈 화면에 추가한 앱에서만 알림을 받습니다. 실제 휴대폰에서 받아 보는 확인은 아직 하지 않았습니다.

## 사용 지표
앱을 그날 처음 연 것, 바코드 적중 여부, 검색·기록·체크인을 이름만 보내 날짜별 횟수로 모읍니다(`src/client/lib/usage.ts`, `src/worker/routes/usage.ts`). 바코드·검색어·기기 구분 값은 보내지 않습니다. 지표의 뜻과 보는 법은 [docs/metrics.md](docs/metrics.md)에 있습니다.

## 상품 데이터 채우기
1. `FOODSAFETY_API_KEY=... npm run data:collect -- 바코드목록.txt` 로 식품안전나라 정보를 `data/review/pending.json`에 모읍니다.
   키가 없으면 2번부터 시작합니다. `npm run data:review`의 화면에서 새 상품을 직접 추가할 수 있습니다. 베타 참가자에게 포장지 사진을 받아 입력할 때는 [사진 받기](docs/launch/사진제보받기.md)의 규칙을 따릅니다(같은 사진을 다른 날 다시 보는 것은 2차 검수가 아님).
2. `npm run data:review`를 열고 **포장지를 보고** 원재료, 알레르기 표시, `milkOnLabel`, `reviewedOn`을 채웁니다. 식품안전나라 정보에는 알레르기 표시가 없어 우유 없음을 판단할 수 없습니다.
3. `npm run data:apply` 로 SQL을 만들고, 내용을 확인한 뒤 출력된 명령을 순서대로 실행합니다. `…-1.sql`이 본문이고, `…-2-check.sql`은 "우유 있음" 검수가 있을 때만 생기는 확인 조회입니다. 확인 결과의 `"results"`가 `[]`여야 정상이며, 바코드가 나오면 [운영 안내](docs/operations.md)를 봅니다.

우유 없음은 **다른 날 두 번** 확인해야 앱에 "우유 표시 없음"으로 나옵니다. 두 번째에는 처음 적은 내용이 보이지 않습니다.

요청이 많은 상품은 D1의 `product_requests`에서 볼 수 있습니다.

## 운영
백업, 복원, 오류 확인은 [docs/operations.md](docs/operations.md)를 봅니다. 운영 점검(`scripts/ops-report.sh <DB> [환경]`)은 최근 7일 사용 횟수도 함께 보여 줍니다. 매일 자동 점검(`.github/workflows/ops.yml`)은 저장소 시크릿에 Cloudflare 토큰을 넣어야 동작하고, 지금은 건너뜁니다. 법률 문서는 [docs/legal](docs/legal)의 초안이며 검토 전입니다.

## 배포
스테이징은 커밋을 `main`에 푸시한 뒤 한 줄로 배포합니다.

    scripts/deploy-staging.sh --dry-run          # 확인·빌드·테스트만(원격은 건드리지 않음)
    scripts/deploy-staging.sh                    # 코드만 바뀐 경우
    scripts/deploy-staging.sh db/seed.sql        # 시드를 고친 경우
    scripts/deploy-staging.sh db/migrations/<파일>.sql   # 표 구조가 바뀐 경우(코드보다 먼저 적용됨)

푸시·GitHub 자동 검사 확인, 빌드와 테스트, D1 백업(바탕화면 복사), `db/schema.sql`과 인자로 준 SQL 적용, 배포, 배포 뒤 확인, `ops-report`까지 한 번에 하고, 끝에 [작업 기록](docs/작업기록.md)에 적을 값을 출력합니다. 자세한 순서와 운영 환경은 [배포 이어하기](배포이어하기.md) "배포 순서"를 봅니다.

`npm run seed:generate`로 `db/seed.sql`을 갱신합니다. 새 D1에는 `db/schema.sql`만 적용하면 되고, `db/migrations/`는 이미 있는 D1을 바꿀 때 씁니다. `schema.sql`은 여러 번 적용해도 안전하므로 배포할 때마다 먼저 적용합니다(새 표 `usage_events`도 이것으로 만들어집니다). 없는 주소에는 `public/404.html`이 404로 나갑니다.

## 주의
- 점수의 배점에는 아직 출처가 없습니다([점수 근거](docs/scoring-rationale.md)). 예방·치료 효과를 말하지 마세요.
- 앱은 내장 정보를 먼저 보여주고 D1 정보로 갱신합니다. `updated_at`이 앱보다 오래된 D1 정보는 무시하므로, D1을 고칠 때는 `updated_at`도 갱신하세요. 시드를 고치면 `UPDATED` 날짜를 올리고 D1에 다시 적용하세요.
- 시드 데이터는 상품마다 `sourceNote`에 근거를 적습니다. 추정 바코드는 넣지 않습니다.
- 우유가 없음을 보장하지 않습니다. "알레르기 안전"으로 안내하지 마세요.
- 일부 데이터는 [Open Food Facts](https://world.openfoodfacts.org)(ODbL)에서 가져왔습니다.
- 의존성을 더하거나 버전을 올리면 `npm run licenses`로 `public/licenses.txt`를 다시 만듭니다. 빠뜨리면 `tests/licenses.test.ts`가 실패합니다.
- 오프라인 동작은 로컬 `vite preview`가 아니라 스테이징에서 확인합니다. 미리보기 서버가 보내는 `Vary: Origin` 때문에 로컬에서는 오프라인 새로고침이 빈 화면이 됩니다.
