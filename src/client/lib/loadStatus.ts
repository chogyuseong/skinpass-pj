/**
 * 오늘 부하가 하루 한도의 어디쯤인지. 색과 함께 글로도 알린다(색만으로 구분하지 않는다).
 * 홈의 원 그래프, 위쪽 제목줄, 스캔 화면 위 막대가 같이 쓴다.
 * 화면에는 숫자 대신 이 이름을 보인다. 배점에 출처가 없어 숫자가 측정값처럼 읽히지 않게 하려는 것이다(docs/scoring-rationale.md).
 */
export function loadStatus(load: number, budget: number) {
  const ratio = load / budget;
  if (ratio > 1) return { label: '한도를 넘음', short: '넘음', stroke: 'var(--color-high)', chip: 'border-high-line bg-high-tint', dot: 'bg-high', bar: 'bg-high' };
  if (ratio > 0.8) return { label: '한도에 가까움', short: '가까움', stroke: 'var(--color-caution)', chip: 'border-caution-line bg-caution-tint', dot: 'bg-caution', bar: 'bg-caution' };
  return { label: '한도까지 여유', short: '여유', stroke: 'var(--color-clean)', chip: 'border-clean-line bg-clean-tint', dot: 'bg-clean', bar: 'bg-clean' };
}
