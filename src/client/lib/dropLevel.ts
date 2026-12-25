/**
 * 홈 물방울(ui/LoadDrop.tsx)이 차오른 높이(0~1). 오늘 부하가 하루 한도의 얼마인지를 그대로 쓰되,
 * - 0이면 비어 있다(0).
 * - 조금이라도 먹었으면 0.08 아래로 내려가지 않는다. 한 입 기록했는데 물이 안 보이면 기록이 안 된 것처럼 읽힌다.
 * - 한도를 넘어도 1에서 자른다. 넘쳤다는 것은 물이 아니라 무게(LoadDrop의 data-heavy)와 글자로 알린다.
 * 확인할 테스트: tests/loadDrop.test.tsx
 */

/** 0보다 클 때의 가장 낮은 높이 */
export const MIN_VISIBLE_LEVEL = 0.08;

export function dropLevel(load: number, budget: number): number {
  if (!(load > 0)) return 0;
  const ratio = budget > 0 ? load / budget : 1;
  return Math.min(1, Math.max(MIN_VISIBLE_LEVEL, ratio));
}
