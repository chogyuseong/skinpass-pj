-- D1 테이블 정의. 여러 번 실행해도 안전하도록 IF NOT EXISTS를 쓴다.
-- 이미 있는 테이블의 열을 바꾸려면 이 파일만 고쳐서는 안 되고 ALTER TABLE을 따로 적용해야 한다.
-- 열을 더하면 src/shared/types/domain.ts와 seedData.ts도 함께 고친다(열 이름은 snake_case).

-- 포장 상품. barcode는 확인된 것만 넣고 모르면 NULL로 둔다. updated_at이 앱보다 오래되면 앱이 무시한다.
CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  barcode TEXT UNIQUE,
  name TEXT NOT NULL,
  brand TEXT NOT NULL,
  category TEXT NOT NULL,
  raw_ingredients TEXT NOT NULL,
  allergy_statement TEXT NOT NULL DEFAULT '',
  cross_contamination_text TEXT NOT NULL DEFAULT '',
  sugar_g REAL,
  trans_fat_g REAL,
  carbs_g REAL,
  fiber_g REAL,
  clean_alternative_ids TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(clean_alternative_ids)),
  affiliate_url TEXT,
  milk_on_label INTEGER CHECK (milk_on_label IN (0, 1)),
  verified_on TEXT,
  source_note TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
-- barcode 조회 인덱스는 UNIQUE 제약이 자동으로 만든다.
CREATE INDEX IF NOT EXISTS idx_products_name ON products (name);

-- 카페·외식 메뉴. dairy_status가 unverified면 점수가 낮아도 우유가 없다는 뜻이 아니다.
CREATE TABLE IF NOT EXISTS franchise_menus (
  id TEXT PRIMARY KEY,
  brand_name TEXT NOT NULL,
  menu_name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('cafe', 'chicken', 'bunsik', 'bakery', 'burger', 'pizza', 'meal')),
  dairy_score INTEGER NOT NULL CHECK (dairy_score BETWEEN 0 AND 35),
  sugar_score INTEGER NOT NULL CHECK (sugar_score BETWEEN 0 AND 35),
  carb_score INTEGER NOT NULL CHECK (carb_score BETWEEN 0 AND 20),
  fat_score INTEGER NOT NULL CHECK (fat_score BETWEEN 0 AND 20),
  total_score INTEGER NOT NULL CHECK (total_score BETWEEN 0 AND 100),
  dairy_status TEXT NOT NULL CHECK (dairy_status IN ('contains', 'unverified', 'none')),
  hidden_trap_note TEXT,
  safe_custom_tip TEXT,
  clean_swap_menu TEXT,
  official_source_note TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_menus_category ON franchise_menus (category);

-- 사용자가 요청한 미등록 바코드. 개인을 알아볼 수 있는 정보는 저장하지 않는다.
CREATE TABLE IF NOT EXISTS product_requests (
  barcode TEXT PRIMARY KEY,
  request_count INTEGER NOT NULL,
  first_requested_on TEXT NOT NULL,
  last_requested_on TEXT NOT NULL
);

-- 아침 체크인 알림의 구독. 푸시 주소와 받을 시각(한국 시각)만 저장한다(src/worker/routes/push.ts).
-- 알림을 끄거나 받는 서비스가 구독이 없어졌다고 답하면 지운다.
CREATE TABLE IF NOT EXISTS push_subscriptions (
  endpoint TEXT PRIMARY KEY,
  hour INTEGER NOT NULL CHECK (hour BETWEEN 5 AND 11),
  created_on TEXT NOT NULL,
  last_sent_on TEXT,
  -- 마지막으로 보내 본 날(한국 날짜). 실패해도 적어 같은 날 다시 뽑지 않는다. 연속 실패가 3번이면 지운다(독립 리뷰 21-1).
  last_attempt_on TEXT,
  fail_count INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_push_hour ON push_subscriptions (hour);

-- 화면 오류의 날짜별 횟수. 메시지와 사용자 정보는 저장하지 않는다.
-- via(잡힌 곳)·kind(던져진 값의 모양)·tab·version(앱 파일 이름)은 2026-12-10에 더함(db/migrations/2026-12-10-error-context.sql).
CREATE TABLE IF NOT EXISTS error_events (
  day TEXT NOT NULL,
  name TEXT NOT NULL,
  source TEXT NOT NULL,
  via TEXT NOT NULL DEFAULT 'unknown',
  kind TEXT NOT NULL DEFAULT 'unknown',
  tab TEXT NOT NULL DEFAULT 'unknown',
  version TEXT NOT NULL DEFAULT 'unknown',
  event_count INTEGER NOT NULL,
  PRIMARY KEY (day, name, source, via, kind, tab, version)
);

-- 사용 횟수의 날짜별 합계(src/worker/routes/usage.ts). 이름은 정해진 목록만 받고, 누가 보냈는지는 저장하지 않는다.
CREATE TABLE IF NOT EXISTS usage_events (
  day TEXT NOT NULL,
  name TEXT NOT NULL,
  event_count INTEGER NOT NULL,
  PRIMARY KEY (day, name)
);

-- "포장지와 달라요" 신고. 검수 날짜와 같거나 나중이면 '우유 표시 없음'을 거둔다.
CREATE TABLE IF NOT EXISTS label_reports (
  barcode TEXT PRIMARY KEY,
  report_count INTEGER NOT NULL,
  first_reported_on TEXT NOT NULL,
  last_reported_on TEXT NOT NULL
);
