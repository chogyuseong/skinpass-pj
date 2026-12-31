/**
 * 오늘 부하가 하루 한도의 어디쯤인지. 색과 함께 글로도 알린다(색만으로 구분하지 않는다).
 * 피부 로그의 물방울과 위쪽 제목줄이 같이 쓴다.
 * 화면에는 숫자 대신 이 이름을 보인다. 배점에 출처가 없어 숫자가 측정값처럼 읽히지 않게 하려는 것이다(docs/scoring-rationale.md).
 * 오늘 기록이 하나도 없으면(recorded=false) "여유"라고 하지 않는다. 초록 점과 "여유"가 먹어도 된다는 말로 읽힌다(2026-12-31 점검).
 */
export function loadStatus(load: number, budget: number, recorded = true) {
  if (!recorded) return { label: '아직 기록 없음', dot: 'border border-ink-muted' };
  const ratio = load / budget;
  if (ratio > 1) return { label: '한도를 넘음', dot: 'bg-high' };
  if (ratio > 0.8) return { label: '한도에 가까움', dot: 'bg-caution' };
  return { label: '한도까지 여유', dot: 'bg-clean' };
}
