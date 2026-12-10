-- 화면 오류에 via·kind·tab·version 칸을 더한다(src/worker/routes/errors.ts).
-- 기본 키가 바뀌어 표를 새로 만들고 옮긴다. 옛 행은 새 칸이 unknown이 된다.
-- 코드보다 먼저 적용한다. 적용 전 새 코드는 INSERT가 실패해 500을 낸다(화면에는 영향 없음, 보고만 빠짐).
-- 두 번 실행해도 같은 결과다(새 구조에도 옮기는 네 칸이 있다). 다만 두 번째에는 새 칸 값이 unknown으로 바뀐다.
CREATE TABLE error_events_new (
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
INSERT INTO error_events_new (day, name, source, event_count) SELECT day, name, source, event_count FROM error_events;
DROP TABLE error_events;
ALTER TABLE error_events_new RENAME TO error_events;
