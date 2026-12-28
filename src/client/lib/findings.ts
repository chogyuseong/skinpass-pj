/**
 * 목록에 보이는 짧은 표시. 2026-12-28부터 등급(부담 낮음·보통·부담 높음) 대신 많이 든 성분을 먼저 보인다.
 * "부담 낮음"이 건강한 식품이라는 말로 읽히고, 유제품을 쉬는 사람에게는 유제품이 들었는지가 먼저이기 때문이다.
 *
 * 순서: 유제품 있음 → 상한(AXIS_LIMITS)의 0.7 이상인 항목 중 가장 큰 것 "당류 많음" → 0.4 이상인 것 "당류 보통" → "많이 든 것 없음"
 * - 기준은 결과 창의 항목 막대(lib/format.ts의 axisLevel)와 이유 한 줄(lib/reason.ts)과 같다.
 * - 유제품은 hasDairy로만 본다. 유제품을 못 찾은 것을 "유제품 없음"이라고 적지 않는다. "많이 든 것 없음"도 성분이 없다는 말이 아니다.
 *   그래서 우유 여부를 모르는 메뉴의 "확인되지 않음"(lib/menu.ts의 needsDairyCheck)과 차단 모드의 표시는 이 함수보다 먼저 정한다(ui/ScorePill.tsx).
 * - 많이 든 것이 없어도 초록(검수 색)을 쓰지 않는다. 초록은 포장지로 확인한 "우유 표시 없음"에만 쓴다.
 * 확인할 테스트: tests/findings.test.ts
 */

import { AXIS_LIMITS } from '../../shared/engine/skinLoadEngine.ts';
import { AXIS_LABEL, type AxisScores, type FranchiseMenu, type Product } from '../../shared/types/domain.ts';

export interface Finding { label: string; tone: 'high' | 'moderate' | 'neutral' }

// 유제품을 뺀 세 항목. 같은 비율이면 이 순서가 먼저다.
const OTHERS = ['sugar', 'carb', 'fat'] as const;

export function finding(axes: AxisScores, hasDairy: boolean): Finding {
  if (hasDairy) return { label: '유제품 있음', tone: 'high' };
  const ratio = (k: (typeof OTHERS)[number]) => axes[k] / AXIS_LIMITS[k];
  const top = OTHERS.reduce((best, k) => (ratio(k) > ratio(best) ? k : best));
  if (ratio(top) >= 0.7) return { label: `${AXIS_LABEL[top]} 많음`, tone: 'high' };
  if (ratio(top) >= 0.4) return { label: `${AXIS_LABEL[top]} 보통`, tone: 'moderate' };
  return { label: '많이 든 것 없음', tone: 'neutral' };
}

/** 상품: 유제품 점수가 있거나 사람이 포장지에서 우유를 확인했으면 유제품이 있다. */
export const productHasDairy = (axes: AxisScores, product: Pick<Product, 'milkOnLabel'> | null | undefined) => axes.dairy > 0 || product?.milkOnLabel === true;
/** 메뉴: 우유가 들었다고 알려진 것만. 우유 여부를 모르는 메뉴의 유제품 점수는 추정이라 "있음"으로 단정하지 않는다. */
export const menuHasDairy = (m: Pick<FranchiseMenu, 'dairyStatus'>) => m.dairyStatus === 'contains';

// 표시의 글자색과 테두리. Tailwind가 찾을 수 있게 완성된 클래스로 적는다(lib/format.ts와 같은 규칙).
export const FINDING_MARK: Record<Finding['tone'], { text: string; line: string }> = {
  high: { text: 'text-high', line: 'border-high-line' },
  moderate: { text: 'text-moderate', line: 'border-moderate-line' },
  neutral: { text: 'text-ink-secondary', line: 'border-hairline' },
};
