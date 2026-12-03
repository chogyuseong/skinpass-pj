-- 알림 구독에 시도한 날과 연속 실패 횟수를 더한다(독립 리뷰 21-1). 2026-12-03-push.sql을 이미 적용한 D1에 한 번만 적용한다.
-- ALTER TABLE ADD COLUMN은 두 번 실행하면 "duplicate column" 오류로 멈추며, 그때는 이미 적용된 것이다.
ALTER TABLE push_subscriptions ADD COLUMN last_attempt_on TEXT;
ALTER TABLE push_subscriptions ADD COLUMN fail_count INTEGER NOT NULL DEFAULT 0;
