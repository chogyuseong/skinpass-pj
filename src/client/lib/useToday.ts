/**
 * 오늘 날짜 키(dayKey 형식)를 돌려주는 훅. 날짜가 바뀌면 이 훅을 쓰는 화면을 다시 그린다.
 *
 * 앱을 켜 둔 채 자정이 지나면 화면이 어제에 머물러, 피부 로그가 어제 체크인을 "오늘 저장됨"으로 보이고
 * 다시 누른 탭이 어제 체크인을 덮어썼다(QA-01). 그래서 오늘을 쓰는 화면은 new Date()를 그릴 때 한 번 읽지 말고 이 훅을 거친다.
 *
 * - 자정 타이머: 켜 둔 화면이 자정을 넘길 때.
 * - visibilitychange, focus, pageshow: 백그라운드에서는 타이머가 멈추거나 늦어지므로 화면으로 돌아올 때 다시 확인한다.
 *   기기 시계를 바꾼 경우도 여기서 잡힌다.
 * - 그리는 때마다 지금 날짜를 다시 읽는다(useSyncExternalStore). 신호가 오기 전이라도 저장 같은 다른 이유로 다시 그리면 새 오늘이 보인다.
 * 듣는 화면이 하나도 없으면 타이머와 이벤트를 모두 걷는다. 확인할 테스트: tests/dayRollover.test.tsx
 */

import { useSyncExternalStore } from 'react';
import { dayKey } from './format.ts';

const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | undefined;

// 다음 자정 1초 뒤에 알린다. 타이머가 조금 일찍 깨어나도 아직 어제로 읽히지 않게 1초를 둔다.
function schedule() {
  clearTimeout(timer);
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
  timer = setTimeout(notify, next.getTime() - now.getTime());
}

// 날짜가 바뀌었는지는 React가 getSnapshot으로 비교하므로, 같은 날이면 다시 그리지 않는다.
function notify() {
  for (const listener of [...listeners]) listener();
  // 돌아온 때마다 타이머를 다시 맞춘다. 멈춰 있던 타이머나 바뀐 기기 시계를 믿지 않기 위해서다.
  if (listeners.size > 0) schedule();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    schedule();
    document.addEventListener('visibilitychange', notify);
    window.addEventListener('focus', notify);
    window.addEventListener('pageshow', notify);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    clearTimeout(timer);
    timer = undefined;
    document.removeEventListener('visibilitychange', notify);
    window.removeEventListener('focus', notify);
    window.removeEventListener('pageshow', notify);
  };
}

const today = () => dayKey(new Date());

export function useToday(): string {
  return useSyncExternalStore(subscribe, today, today);
}

/** 날짜 키를 그날 정오의 Date로. todayLoad처럼 Date를 받는 함수에 훅의 오늘을 넘길 때 쓴다(정오라서 시간대 경계에 걸리지 않는다). */
export function keyDate(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y!, m! - 1, d!, 12);
}
