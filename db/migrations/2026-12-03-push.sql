-- 아침 체크인 알림의 구독 테이블(처음 모양). 그 뒤 2026-12-03-push-retry.sql로 열을 더했다. 새 D1은 db/schema.sql만 적용하면 되며, 이미 만든 D1에 이 테이블만 더할 때 쓴다(여러 번 실행해도 안전).
CREATE TABLE IF NOT EXISTS push_subscriptions (
  endpoint TEXT PRIMARY KEY,
  hour INTEGER NOT NULL CHECK (hour BETWEEN 5 AND 11),
  created_on TEXT NOT NULL,
  last_sent_on TEXT
);
CREATE INDEX IF NOT EXISTS idx_push_hour ON push_subscriptions (hour);
