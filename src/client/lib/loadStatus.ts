/**
 * 오늘 부하가 하루 한도의 어디쯤인지. 색과 함께 글로도 알린다(색만으로 구분하지 않는다).
 * 피부 로그의 물방울과 위쪽 제목줄이 같이 쓴다.
 * 화면에는 숫자 대신 이 이름을 보인다. 배점에 출처가 없어 숫자가 측정값처럼 읽히지 않게 하려는 것이다(docs/scoring-rationale.md).
 * 오늘 기록이 하나도 없으면(recorded=false) "여유"라고 하지 않는다. 초록 점과 "여유"가 먹어도 된다는 말로 읽힌다(2026-12-31 점검).
 * 오늘 기록이 모두 "잘 모르겠음"이면(recorded='unknown') 합계 0은 모른다는 뜻이라 "여유" 대신 "점수를 모름"이라고 한다(QA-25, 2027-01-01).
 * 한도를 꼭 채운 때(100/100)는 "한도를 채움"이다(QA-27, 2027-01-01). 전에는 1보다 클 때만 "넘음"이라 꼭 채워도 "가까움"이라고 했다.
 * 소수 끝자리 차이(0.1 + 0.2 같은)로 "채움"과 "넘음"이 갈리지 않게 OVER_EPSILON만큼은 같은 것으로 본다.
 * 한도를 넘었는지는 overBudget 하나로 정한다. 물방울이 묵직해지는 것(LoadDrop의 data-heavy)도 이것을 쓴다.
 * 결과 창의 "하루 한도를 넘습니다"도 넘을 때(>)만 나와 같은 기준이다(result/ResultDrawer.tsx, photo/PhotoResultSheet.tsx).
 */
const OVER_EPSILON = 1e-9;

/** 오늘 부하가 하루 한도를 넘었는지. 꼭 채운 것은 넘은 것이 아니다. */
export const overBudget = (load: number, budget: number) => load - budget > OVER_EPSILON;

/** 오늘 기록이 있는지. unknown은 점수를 모르는 기록(ConsumptionLog.unknown)만 있을 때다. */
export type Recorded = boolean | 'unknown';
export const recordedOf = (today: readonly { unknown?: true | undefined }[]): Recorded => (today.length > 0 && today.every((l) => l.unknown) ? 'unknown' : today.length > 0);

export function loadStatus(load: number, budget: number, recorded: Recorded = true) {
  if (recorded === 'unknown') return { label: '점수를 모름', dot: 'border border-ink-muted' };
  if (!recorded) return { label: '아직 기록 없음', dot: 'border border-ink-muted' };
  if (overBudget(load, budget)) return { label: '한도를 넘음', dot: 'bg-high' };
  if (load - budget >= -OVER_EPSILON) return { label: '한도를 채움', dot: 'bg-caution' };
  if (load / budget > 0.8) return { label: '한도에 가까움', dot: 'bg-caution' };
  return { label: '한도까지 여유', dot: 'bg-clean' };
}
