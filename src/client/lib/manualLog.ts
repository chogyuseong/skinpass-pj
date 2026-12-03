/**
 * 등록되지 않은 음식(집밥, 외식 등)을 직접 기록할 때의 어림 점수.
 *
 * 원재료를 모르므로 사용자가 고른 "들어 있던 것"마다 정해진 점수를 넣는다. 각 축 상한(AXIS_LIMITS)의 6할쯤이다.
 * 정확한 값이 아니라 기록을 이어가게 하려는 것이므로 화면에 "어림잡은 점수"라고 알린다.
 * 합계와 시너지는 엔진과 같은 규칙(shared/engine/skinLoadEngine.ts의 synergyFor, 100점 상한)을 쓴다.
 * 쓰는 곳: components/log/ManualLogSheet.tsx. 확인할 테스트: tests/manualLog.test.tsx
 */

import { synergyFor } from '../../shared/engine/skinLoadEngine.ts';
import type { AxisKey, AxisScores } from '../../shared/types/domain.ts';

export const MANUAL_AXIS_POINTS: AxisScores = { dairy: 20, sugar: 20, carb: 12, fat: 12 };

/** 고르는 항목. 사용자가 알아보기 쉬운 말로 적는다. */
export const MANUAL_CHOICES: readonly [AxisKey, string][] = [
  ['dairy', '우유·치즈·크림·버터'],
  ['sugar', '설탕·시럽·단 음료·디저트'],
  ['carb', '밀가루·흰쌀·면이 주재료'],
  ['fat', '튀김·가공육·패스트푸드'],
];

export function estimateManual(selected: readonly AxisKey[]): { axes: AxisScores; totalScore: number } {
  const pick = (axis: AxisKey) => (selected.includes(axis) ? MANUAL_AXIS_POINTS[axis] : 0);
  const axes = { dairy: pick('dairy'), sugar: pick('sugar'), carb: pick('carb'), fat: pick('fat') };
  return { axes, totalScore: Math.min(100, axes.dairy + axes.sugar + axes.carb + axes.fat + synergyFor(axes)) };
}
