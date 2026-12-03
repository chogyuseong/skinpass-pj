-- 사용 횟수 집계(src/worker/routes/usage.ts). 이미 있는 D1에 한 번 적용한다. 여러 번 실행해도 안전하다.
CREATE TABLE IF NOT EXISTS usage_events (
  day TEXT NOT NULL,
  name TEXT NOT NULL,
  event_count INTEGER NOT NULL,
  PRIMARY KEY (day, name)
);
