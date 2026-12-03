/**
 * 사용 횟수를 서버에 알린다(서버는 worker/routes/usage.ts). 정해진 이름 하나만 보내고, 바코드·검색어·점수·기기 구분 값은 보내지 않는다.
 * 실패해도 화면에는 아무 영향이 없다. 개발 중(PROD가 아님)에는 보내지 않는다.
 */

import type { UsageEvent } from '../../shared/usage/events.ts';

// 한 번 연 동안 이름마다 보낼 최대 횟수. 오래 켜 둔 화면이 요청을 쌓지 않게 한다.
// 이름마다 따로 세어, 검색을 많이 한 날에도 기록·체크인이 빠지지 않게 한다(독립 리뷰 22-1).
const SESSION_LIMIT = 20;
// 이 기기에서 마지막으로 연 날(기기 시각 기준 YYYY-MM-DD). 서버에는 보내지 않는다.
export const OPEN_KEY = 'skinpass-last-open';

export function createTracker(send: (name: UsageEvent) => void, limit = SESSION_LIMIT) {
  const sent = new Map<UsageEvent, number>();
  return (name: UsageEvent) => {
    const count = sent.get(name) ?? 0;
    if (count >= limit) return;
    sent.set(name, count + 1);
    try { send(name); } catch { /* 집계가 다른 동작을 막지 않게 한다. */ }
  };
}

export const track = createTracker((name) => {
  if (!import.meta.env.PROD) return;
  void fetch('/api/usage', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name }) }).catch(() => undefined);
});

const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * 하루에 한 번만 "열었음"을 센다. 처음 여는 기기는 open_new, 전에 연 적이 있으면 open_return.
 * 저장소를 쓸 수 없으면(사생활 보호 모드 등) 세지 않는다. 매번 open_new로 부풀리지 않기 위해서다.
 */
export function trackOpen(storage: Pick<Storage, 'getItem' | 'setItem'> | undefined = globalThis.localStorage, send = track, now = new Date()) {
  try {
    if (!storage) return;
    const today = localDay(now);
    const last = storage.getItem(OPEN_KEY);
    if (last === today) return;
    storage.setItem(OPEN_KEY, today);
    if (storage.getItem(OPEN_KEY) !== today) return;
    send(last ? 'open_return' : 'open_new');
  } catch {
    // 저장소를 쓸 수 없는 브라우저
  }
}
