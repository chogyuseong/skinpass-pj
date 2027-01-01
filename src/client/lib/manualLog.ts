/**
 * 등록되지 않은 음식(집밥, 외식 등)을 직접 기록할 때의 어림 점수.
 *
 * 원재료를 모르므로 사용자가 고른 "들어 있던 것"마다 정해진 점수를 넣는다. 각 축 상한(AXIS_LIMITS)의 6할쯤이다.
 * 정확한 값이 아니라 기록을 이어가게 하려는 것이므로 화면에 "어림잡은 점수"라고 알린다.
 * 합계와 시너지는 엔진과 같은 규칙(shared/engine/skinLoadEngine.ts의 synergyFor, 100점 상한)을 쓴다.
 * 네 항목과 따로 "해당 없음"(네 가지가 들어 있지 않음, 0점)과 "잘 모르겠음"(점수 없이 남기고 트리거 분석에서 뺌)을 고를 수 있다(QA-25, 2027-01-01).
 * 둘은 네 항목과 함께 고를 수 없다. 아무것도 고르지 않으면 기록하지 않고 묻는다. 전에는 묻지 않고 0점으로 남겨 분석에서 적게 먹은 기록으로 셈이 될 수 있었다.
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

/** 네 항목 대신 고르는 답. none은 0점 기록, unknown은 모르는 기록(ConsumptionLog.unknown)이다. */
export type ManualSpecial = 'none' | 'unknown';
export const MANUAL_SPECIALS: readonly [ManualSpecial, string][] = [
  ['none', '해당 없음(위 네 가지가 들어 있지 않음)'],
  ['unknown', '잘 모르겠음'],
];

export function estimateManual(selected: readonly AxisKey[]): { axes: AxisScores; totalScore: number } {
  const pick = (axis: AxisKey) => (selected.includes(axis) ? MANUAL_AXIS_POINTS[axis] : 0);
  const axes = { dairy: pick('dairy'), sugar: pick('sugar'), carb: pick('carb'), fat: pick('fat') };
  return { axes, totalScore: Math.min(100, axes.dairy + axes.sugar + axes.carb + axes.fat + synergyFor(axes)) };
}
