-- 검수 기반 판정에 필요한 열과 신고 표를 추가한다. 이미 만든 D1에 한 번만 실행한다(두 번 실행하면 열 중복 오류가 난다).
-- 새로 만드는 D1은 schema.sql에 이미 들어 있으므로 실행하지 않는다.
-- 코드 배포보다 먼저 실행한다. 순서가 바뀌어도 앱은 '확인되지 않음'으로 동작한다.
ALTER TABLE products ADD COLUMN milk_on_label INTEGER CHECK (milk_on_label IN (0, 1));
ALTER TABLE products ADD COLUMN verified_on TEXT;
CREATE TABLE IF NOT EXISTS label_reports (
  barcode TEXT PRIMARY KEY,
  report_count INTEGER NOT NULL,
  first_reported_on TEXT NOT NULL,
  last_reported_on TEXT NOT NULL
);
