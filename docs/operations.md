# 운영 안내

## 한 번에 점검하기
    scripts/ops-report.sh <DB> [환경]

최근 오류, 요청이 많은 상품, 값이 이상한 상품, 검수 뒤의 신고, 다시 검수할 상품을 보여줍니다. 원격 D1을 읽기만 하며, 요청이 많은 상품을 뺀 나머지 중 하나라도 있으면 종료 코드 2로 끝납니다. 응답은 `node`로 읽으므로 `jq`는 필요 없습니다.

**"값이 이상한 상품"에 우유 있음 행(`milk_on_label = 1`)의 검수일(형식이 틀리거나 미래인 `verified_on`)이 나오면, 검수 SQL을 적용하기 전에 포장지로 확인한 실제 날짜로 고칩니다.** 시드는 그런 검수일을 날짜 비교에 쓰지 않으므로, 그대로 두면 그 뒤의 "유제품이 빠졌다" 검수가 이 우유 있음을 덮을 수 있습니다(독립 리뷰 20-1). 그런 날짜는 `data:apply`가 만들지 않고 손으로 쓴 SQL에서만 생깁니다.

### 매일 자동으로 점검하기

`.github/workflows/ops.yml`이 매일 08:00(한국 시간)에 위 점검을 돌립니다. 확인할 것이 있으면 실행이 실패로 끝나고 GitHub가 메일로 알립니다.

- 켜려면 저장소 Settings > Secrets and variables > Actions에 `CLOUDFLARE_API_TOKEN`(D1 권한만)과 `CLOUDFLARE_ACCOUNT_ID`를 넣습니다. 토큰은 "D1 읽기"로 먼저 만들어 보고, 실행이 "점검을 실행하지 못했습니다"로 실패하면 "D1 편집"으로 바꿉니다(조회 명령도 편집 권한을 요구할 수 있는데, 실제 토큰으로 확인하지 못했습니다). 넣기 전에는 아무 일도 하지 않고 통과합니다.
- 저장소가 공개라 실행 기록도 공개됩니다. 그래서 점검 내용은 기록에 남기지 않고 결과만 알립니다. 내용은 로컬에서 위 명령으로 확인합니다.
- 같은 이유로 D1 백업은 자동화하지 않았습니다. `scripts/backup.sh`를 로컬에서 돌립니다.
- 운영 환경이 생기면 파일의 `OPS_DATABASE`, `OPS_ENV`를 바꿉니다.

## 아침 체크인 알림
    npx wrangler d1 execute <DB> --remote --command "SELECT hour, count(*) AS n, sum(last_sent_on = date('now', '+9 hours')) AS sent_today, sum(fail_count > 0) AS failing FROM push_subscriptions GROUP BY hour"

시각별 구독 수, 오늘 보낸 수, 실패 중인 구독 수를 봅니다. 10분마다 도는 예약 실행(Cron Trigger)이 한 번에 40개씩 보내며, 한 시각에 240개(`src/worker/routes/push.ts`의 `MAX_PER_HOUR`)까지만 구독을 받습니다. 차면 앱이 다른 시각을 고르라고 안내합니다. 연속 3일 실패한 구독은 지웁니다. 보내기 오류는 Worker 로그(observability)에 남습니다.

`failing`이 갑자기 늘면 키가 맞지 않거나(403) 비밀값이 깨진 것일 수 있습니다. 3일 안에 고치지 않으면 구독이 지워지지만, 사용자가 앱을 열면 다시 저장됩니다(`syncReminder`).

- 키가 없으면(`VAPID_PUBLIC_KEY`, `VAPID_SUBJECT`, 비밀값 `VAPID_PRIVATE_KEY`) 아무것도 보내지 않습니다.
- 키를 바꾸면 모든 구독이 쓸 수 없게 됩니다. 테이블을 비우고(`DELETE FROM push_subscriptions`) 사용자에게 다시 켜 달라고 알립니다.
- 개인키가 새었다면 바로 새 키로 바꿉니다. 알림에는 내용이 없지만, 키가 있으면 남이 이 앱의 이름으로 알림을 보낼 수 있습니다.

## 오류 확인
    npx wrangler d1 execute <DB> --remote --command "SELECT * FROM error_events ORDER BY day DESC, event_count DESC LIMIT 20"

메시지와 사용자 정보는 저장하지 않습니다. `source`의 파일 이름과 줄 번호를 같은 커밋으로 빌드한 파일과 대조합니다. 자동 알림은 없으므로 배포 뒤에는 직접 확인합니다.

## 요청이 많은 상품
    npx wrangler d1 execute <DB> --remote --command "SELECT * FROM product_requests ORDER BY request_count DESC LIMIT 20"

## 검수 유지
- `scripts/ops-report.sh`가 "포장지와 다르다는 신고"와 "다시 검수할 상품"(유효기간 30일 전)을 보여줍니다.
- 다시 검수할 때도 다른 날 두 번 확인합니다. 첫 번째만 마치고 적용하면 "확인되지 않음"이 되므로 두 번째까지 마친 뒤 적용합니다.
- 신고는 "우유 없음" 검수만 거둡니다. "우유 있음" 상품은 신고가 와도 계속 차단됩니다.
- 신고된 상품은 포장지를 다시 확인하고 **신고 다음 날 이후 날짜로** 검수해야 "우유 표시 없음"으로 돌아옵니다.

- 검수 화면에서 임시 저장이나 처음부터 다시 확인으로 되돌린 상품은, 다음 `npm run data:apply`의 SQL을 적용할 때 "확인되지 않음"으로 돌아갑니다.
- "우유 있음"으로 확인했던 상품을 "우유 없음"으로 바꾸려면 검수 화면의 확인란을 체크하고 **다른 날 두 번** 확인해야 합니다. 그 전까지는 "유제품 차단"이 유지됩니다.
- 검수 SQL은 날짜순으로 적용합니다. 예전 파일의 임시 저장이 더 새로운 "우유 없음"을 거둘 수 있습니다(다시 확인하면 됩니다).
- 시드의 `UPDATED`를 올려 다시 적용하면 "우유 있음" 검수는 남고 "우유 없음" 검수는 비워집니다. 다시 두 번 확인하세요.

## 시드나 검수 SQL이 UNIQUE 오류로 멈출 때

같은 상품이 두 행으로 나뉘어 있으면(한 행은 ID만, 다른 행은 바코드만 맞음) SQL이 스스로 한 행으로 정리합니다. 단, 같은 ID가 **다른 바코드**로 등록돼 있으면 자동으로 정리하지 않고 `UNIQUE constraint failed`로 멈춥니다. 그 행의 검수는 그 바코드의 포장지를 본 것이라 옮기거나 지우면 안 되기 때문입니다.

1. 두 행을 확인합니다: `SELECT id, barcode, milk_on_label, verified_on, updated_at FROM products WHERE id = '<ID>' OR barcode = '<바코드>'`
2. 포장지로 어느 바코드가 맞는지 확인합니다.
3. 백업한 뒤 맞는 경우를 따릅니다. 어느 경우든 `milk_on_label = 1`과 `verified_on`을 잃지 않게 합니다. 우유 있음을 옮길 때는 **`updated_at`도 두 행 중 더 새로운 날짜로** 맞춥니다. 맞추지 않으면 그보다 오래된 "우유 없음" 검수가 우유 있음을 덮습니다.
   - **시드의 바코드가 맞고 D1의 시드 ID 행이 틀린 경우**: 시드 ID 행의 `milk_on_label`이 `1`이면 바코드의 행에 `milk_on_label = 1`과 `verified_on`, 더 새로운 `updated_at`을 먼저 옮기고, 시드 ID 행을 지웁니다. 그 뒤 SQL을 다시 적용합니다.
   - **D1의 시드 ID 행이 맞고 바코드의 행이 틀린 경우**: 바코드의 행이 우유 있음이면 시드 ID 행에 `milk_on_label = 1`과 `verified_on`, 더 새로운 `updated_at`을 옮기고, 바코드의 행을 지웁니다. 그다음 **시드의 바코드도 고쳐야 합니다**(`src/shared/data/seedData.ts`, `npm run seed:generate`). 고치지 않으면 시드와 D1의 바코드가 계속 다릅니다(시드의 날짜가 그 행보다 새로우면 NOT NULL로 멈춥니다).
   - **둘 다 실제로 있는 바코드인 경우(리뉴얼 등)**: 시드 ID 행의 ID를 `b-<그 행의 바코드>`로 바꿉니다. 두 행이 모두 남고 우유 있음도 그대로입니다. 그 행의 `milk_on_label`이 `1`이 아니면 `milk_on_label`과 `verified_on`을 `NULL`로 비웁니다. 그 행의 바코드가 다른 내장 상품의 것이면 그 검수가 어느 포장지를 본 것인지 알 수 없는데, ID를 바꾸고 나면 서버가 그 사실을 알아낼 수 없어 "우유 표시 없음"이 나옵니다(독립 리뷰 17-1). 다시 검수하면 됩니다. 반대로 그 행이 우유 있음이고 바코드가 다른 내장 상품의 것이면, 어느 포장지를 본 것인지 모르는 한 시드 바코드의 행에도 `milk_on_label = 1`과 `verified_on`, 더 새로운 `updated_at`을 옮겨 둡니다. ID를 바꾸면 서버가 그 우유 있음을 시드 ID의 상품에 더는 전하지 않습니다.

해결할 때까지 `db/seed.sql`은 적용할 때마다 멈추고, 파일 전체가 되돌려져 다른 상품과 메뉴도 적용되지 않습니다.

## 시드나 검수 SQL이 NOT NULL 오류로 멈출 때

`NOT NULL constraint failed: products.name`은 일부러 내는 오류입니다. "우유 있음"으로 확인한 행의 **바코드를 다른 값으로 바꾸려 했다**는 뜻입니다. 그대로 두면 원래 바코드를 비췄을 때 우유 있음을 찾지 못합니다.

1. 행을 확인합니다: `SELECT id, barcode, milk_on_label, verified_on, updated_at FROM products WHERE milk_on_label = 1`
2. 시드(`src/shared/data/seedData.ts`)나 검수한 바코드와 다른 행을 찾고, 포장지로 어느 바코드가 맞는지 확인합니다.
3. D1 쪽이 맞으면 시드의 바코드를 고치고 `npm run seed:generate`로 다시 만듭니다. 시드에 바코드가 없는 상품이면 D1의 바코드를 시드에 적습니다. 검수 SQL이 멈췄던 것이면 **예전 파일을 다시 적용하지 말고** `npm run data:apply`로 다시 만듭니다(예전 파일에는 바꾸기 전의 ID가 적혀 있어 또 멈춥니다).
4. 둘 다 실제로 있는 바코드라면 백업한 뒤 그 행의 ID를 `b-<그 행의 바코드>`로 바꿉니다. 우유 있음이 그 바코드에 그대로 남고, SQL은 시드 ID의 행을 새로 만듭니다. 시드에 바코드가 없는 상품에는 쓰지 않습니다(새 시드 ID 행이 우유 있음을 잇지 못합니다). 3을 따릅니다. **그 행의 ID가 시드의 한 상품 것이고 바코드는 시드의 다른 상품 것이면 이 단계를 쓰지 말고 아래 "다른 내장 상품의 ID를 가진 행인 경우"를 따릅니다.** ID를 `b-바코드`로 바꾸면 원래 ID의 상품이 우유 있음을 잃습니다(독립 리뷰 18-3).
5. D1의 바코드가 틀렸다면 백업한 뒤 그 행의 바코드를 고칩니다. `milk_on_label`은 지우지 않습니다. `data/review/pending.json`에 틀린 바코드의 항목이 남아 있으면 다음 `data:apply`에서 다시 멈추므로 그 항목의 바코드도 고칩니다.

해결하기 전에도 앱에서는 원래 바코드와 시드의 바코드 모두 "유제품 차단"으로 나옵니다.

### 다른 내장 상품의 ID를 가진 행인 경우

1의 결과에서 **ID는 시드의 한 상품(A)의 것인데 바코드는 시드의 다른 상품(B)의 것인** 우유 있음 행이 있으면, SQL이 그 행의 ID를 B로 바꾸려다 멈춘 것입니다. 서버는 이 우유 있음을 A와 B 모두에 전하고 있는데, ID를 B로 바꾸면 A가 우유 있음을 잃기 때문입니다(독립 리뷰 17-2). 백업한 뒤 포장지로 확인해 맞는 경우를 따릅니다.

**"B의 포장지"나 "어느 쪽인지 모르는 경우"를 따를 때만**, 먼저 **B의 ID로 바코드가 빈 행**이 따로 있는지 봅니다: `SELECT id, barcode, milk_on_label, verified_on, updated_at FROM products WHERE id = '<B의 ID>'`. 있으면 아래 두 문장을 한 파일로 실행해 그 행을 A의 행에 합칩니다. 그대로 두면 두 경우의 복구문이 ID 중복으로 실패합니다(독립 리뷰 18-2). 그 행의 우유 있음 검수일과 더 새로운 날짜를 A의 행으로 옮깁니다(A의 행은 이미 우유 있음입니다). **"A의 포장지"를 따를 때는 이 단계를 하지 않습니다.** 그 행은 B 자신의 우유 있음이라, 지우면 B가 "유제품 차단"에서 "확인되지 않음"으로 약해집니다(독립 리뷰 19-1).

    UPDATE products SET verified_on = nullif(max(coalesce(verified_on, ''), coalesce((SELECT verified_on FROM products WHERE id = '<B의 ID>' AND barcode IS NULL AND milk_on_label = 1), '')), ''), updated_at = max(updated_at, coalesce((SELECT updated_at FROM products WHERE id = '<B의 ID>' AND barcode IS NULL), '')) WHERE id = '<A의 ID>';
    DELETE FROM products WHERE id = '<B의 ID>' AND barcode IS NULL;


- **B의 포장지를 본 것(바코드가 맞음)**: `UPDATE products SET id = '<B의 ID>' WHERE id = '<A의 ID>'`. A는 시드가 새로 만듭니다.
- **A의 포장지를 본 것(바코드가 틀림)**: 위의 앞 단계(B의 ID 행 합치기)는 **하지 않습니다**. 위의 5와 같이 그 행의 바코드를 A의 실제 바코드로 고칩니다(시드에 A의 바코드가 없으면 `NULL`).
- **어느 쪽인지 모르는 경우**: 두 상품 모두에 우유 있음을 남깁니다. 아래 두 문장을 한 파일로 실행합니다. 새 A 행의 날짜를 `2000-01-01`로 두어 시드가 A의 이름과 원재료를 채우게 합니다(우유 있음과 `verified_on`은 시드가 지우지 못하고, 날짜는 시드가 `verified_on`보다 낮지 않게 올립니다. 독립 리뷰 18-1). 시드를 적용하기 전에는 A의 날짜가 낮은 상태이므로 **검수 SQL보다 시드를 먼저** 적용합니다.

      UPDATE products SET id = '<B의 ID>' WHERE id = '<A의 ID>';
      INSERT INTO products (id, barcode, name, brand, category, raw_ingredients, source_note, milk_on_label, verified_on, updated_at) SELECT '<A의 ID>', NULL, name, brand, category, raw_ingredients, source_note, 1, verified_on, '2000-01-01' FROM products WHERE id = '<B의 ID>';

그 뒤 시드나 검수 SQL을 다시 적용합니다.

## 검수 SQL을 적용한 뒤 확인하기

`npm run data:apply`는 파일 두 개와 실행할 명령 두 줄을 출력합니다. 이름의 번호가 실행 순서입니다.

1. `…-1.sql`: 본문. `--file`로 적용합니다.
2. `…-2-check.sql`: 확인 조회. 본문을 적용한 **뒤에** `--json --command "$(cat 파일)"`로 실행합니다. "우유 있음" 검수가 있을 때만 만들어집니다.

확인 조회의 `"results"`가 `[]`(비어 있음)이면 모두 반영된 것입니다. 바코드가 나오면 그 상품의 "우유 있음" 검수가 그 바코드의 행에 남지 않은 것입니다(D1의 행이 더 새로운 날짜라 밀린 경우). 조회일 뿐이라 여러 번 실행해도 되고, 아무것도 바꾸지 않습니다. 나온 바코드마다 아래에서 맞는 경우를 찾아 처리합니다.

먼저 관련된 행을 봅니다: `SELECT id, barcode, milk_on_label, verified_on, updated_at FROM products WHERE barcode = '<바코드>' OR id = '<그 상품의 ID>'`

- **그 바코드의 행이 있고, 나중에 두 번 확인한 "우유 없음"(유제품이 빠졌다고 확인한 검수)인 경우**: 적용하려던 검수가 오래된 것입니다. 아무것도 하지 않습니다. `1`을 넣지 않습니다.
- **그 바코드의 행이 있고, 그 밖의 이유로 더 새로운 경우**: 포장지에 우유가 있다면 그 행에 `milk_on_label = 1`, `verified_on = '<검수일>'`을 직접 넣거나, 다시 검수해 적용합니다.
- **그 바코드의 행이 없고, 같은 상품의 행에 바코드가 비어 있는 경우**: 그 행에 바코드를 넣습니다. 그 행의 `milk_on_label`이 `1`이 아니면 `1`도 함께 넣습니다.
- **그 바코드의 행이 없고, 같은 상품의 행이 다른 바코드를 갖고 있는 경우**: 포장지로 어느 바코드가 맞는지 확인합니다. 등록된 바코드가 틀렸다면 그 행의 바코드를 고칩니다. 그 행이 더 새로운 날짜라 다시 적용해도 검수는 밀리므로, 고친 뒤 위의 "그 바코드의 행이 있고" 경우대로 마저 처리합니다. 둘 다 실제로 있는 바코드라면(리뉴얼 등) 새 바코드의 행을 따로 만들어야 하므로 `src/shared/data/seedData.ts`에 상품을 나눠 적습니다.
- **그 바코드의 행도, 같은 상품의 행도 없는 경우**: 본문 파일이 적용되지 않았거나 오류로 되돌려진 것입니다. 본문을 먼저 적용합니다.

원격 D1(`--remote --file`)은 파일을 실행하다 오류가 나면 **그 파일 전체를 되돌립니다.** 앞부분만 적용되는 일은 없습니다. 원인을 고친 뒤 같은 파일을 다시 적용하면 됩니다(단, 시드의 바코드를 고쳤다면 검수 SQL은 `npm run data:apply`로 다시 만듭니다). `UNIQUE` 오류로 멈춘 본문 파일은 그 파일의 다른 검수와 철회까지 적용되지 않은 상태이니 미루지 말고 해결합니다.

`npm run data:apply`가 "확인 필요"를 출력하면, 그 상품은 등록된 날짜와 같은 날 검수해서 적용해도 값이 바뀌지 않을 수 있습니다. 적용 뒤 값을 확인하고, 그대로면 다른 날 다시 확인합니다.

## 백업
    scripts/backup.sh <DB> [환경]

데이터를 바꾸기 전마다 실행합니다. `backups/`는 저장소에 올리지 않으므로 다른 곳에도 보관하세요.

받은 파일을 빈 SQLite에 복원해 `products`·`franchise_menus` 행 수와 `PRAGMA integrity_check`를 확인합니다. `sqlite3` 명령이 있으면 그것을, 없으면 Python의 `sqlite3` 모듈(`python3`, `python` 순)을 쓰고, 어느 것으로 확인했는지 "확인 수단:" 줄에 나옵니다. 둘 다 없으면 실패합니다. 이미 받은 파일만 다시 확인하려면 `scripts/verify-backup.sh <SQL 파일>`을 씁니다.

확인을 마친 백업은 바탕화면의 `skinpass-backups`(`$HOME/Desktop/skinpass-backups`)에도 복사합니다. 2026-12-17부터 따로 돌릴 때도 기본으로 복사합니다(배포 스크립트와 같음). 다른 폴더에 두려면 `BACKUP_COPY_DIR="경로"`, 복사하지 않으려면 `BACKUP_COPY_DIR=""`를 명령 앞에 붙입니다. **바탕화면은 클라우드로 동기화되지 않아 같은 컴퓨터 안에 있습니다.** 컴퓨터를 잃어도 남게 하려면 이 폴더를 외장 디스크나 클라우드에도 주 1회 복사합니다. 백업에는 알림 구독 주소가 들어 있으므로 클라우드에 올릴 때는 암호를 걸어 압축합니다.

## 복원
1. 새 D1을 만들고 백업 파일을 적용합니다. 운영 중인 DB에 바로 덮어쓰지 않습니다.
2. 상품 수와 알레르기 표시를 확인합니다.
3. `wrangler.toml`의 `database_id`를 바꿔 배포합니다.

최근 실수는 Cloudflare D1 Time Travel로도 되돌릴 수 있습니다(`npx wrangler d1 time-travel info <DB>`).

## 잘못된 알레르기 정보를 발견했을 때
1. 백업한 뒤 D1에서 해당 상품의 `allergy_statement`를 고치고 `updated_at`을 오늘로 바꿉니다.
2. 앱에 내장된 시드도 고치고 `UPDATED`를 올려 배포합니다. 오프라인 사용자는 내장 정보를 봅니다.
