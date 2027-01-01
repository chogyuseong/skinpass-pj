/**
 * 목록에 보이는 짧은 표시. 2026-12-28부터 등급(부담 낮음·보통·부담 높음) 대신 많이 든 성분을 먼저 보인다.
 * "부담 낮음"이 건강한 식품이라는 말로 읽히고, 유제품을 쉬는 사람에게는 유제품이 들었는지가 먼저이기 때문이다.
 *
 * 순서: 유제품 있음 → 상한(AXIS_LIMITS)의 0.7 이상인 항목 중 가장 큰 것 "당류 많음" → 0.4 이상인 것 "당류 보통" → "많이 든 것 없음"
 * - 기준은 결과 창의 항목 막대(lib/format.ts의 axisLevel)와 이유 한 줄(lib/reason.ts)과 같다.
 * - 유제품은 hasDairy로만 본다. 유제품을 못 찾은 것을 "유제품 없음"이라고 적지 않는다. "많이 든 것 없음"도 성분이 없다는 말이 아니다.
 *   그래서 우유 여부를 모르는 메뉴의 "확인되지 않음"(lib/menu.ts의 needsDairyCheck)과 차단 모드의 표시는 이 함수보다 먼저 정한다(ui/ScorePill.tsx).
 * - 많이 든 것이 없어도 초록(검수 색)을 쓰지 않는다. 초록은 포장지로 확인한 "우유 표시 없음"에만 쓴다.
 * - 원재료 위치(matches)를 받으면 두 가지를 더 가린다(QA-18, QA-19, 2027-01-01. 점수와 0.7·0.4 기준은 그대로):
 *   · 흰쌀·밀가루가 앞 3개 밖의 원재료에만 있으면 양을 모르니 "많음/보통"이 아니라 "흰쌀·밀가루 들어 있음"(회색). 배점상 늘 14/20 = 0.7이라 "많음"이 되었다.
 *   · 기름·지방이 0점이고 앞 3개 안에 기름이 있으면(엔진의 isFrontFat) "많이 든 것 없음" 대신 "기름이 앞쪽에 있음"(회색).
 *   메뉴는 원재료 위치가 없어 전과 같다. 결과 창의 문장(lib/reason.ts)과 막대(lib/format.ts의 axisLevel)도 같은 함수(carbOnlyLater, frontFatNames)로 정한다.
 * 확인할 테스트: tests/findings.test.ts
 */

import { AXIS_LIMITS, isFrontFat } from '../../shared/engine/skinLoadEngine.ts';
import { AXIS_LABEL, type AxisScores, type FranchiseMenu, type Product, type TriggerMatch } from '../../shared/types/domain.ts';

export interface Finding { label: string; tone: 'high' | 'moderate' | 'neutral' }
export type Matches = readonly Pick<TriggerMatch, 'axis' | 'term' | 'positionIndex' | 'explanation'>[];

// 유제품을 뺀 세 항목. 같은 비율이면 이 순서가 먼저다.
const OTHERS = ['sugar', 'carb', 'fat'] as const;

/** 흰쌀·밀가루의 점수가 앞 3개 밖(네 번째부터)의 원재료에서만 나왔는지. 위치를 모르면(matches 없음, 위치 -1) false. */
export function carbOnlyLater(axes: AxisScores, matches?: Matches): boolean {
  const carb = (matches ?? []).filter((m) => m.axis === 'carb');
  return axes.carb > 0 && carb.length > 0 && carb.every((m) => m.positionIndex > 2);
}

/** 기름·지방이 0점일 때 앞 3개 원재료에 있던 기름 이름. 점수에는 넣지 않은 사실이다. */
export const frontFatNames = (axes: AxisScores, matches?: Matches): string[] => (axes.fat > 0 ? [] : (matches ?? []).filter(isFrontFat).map((m) => m.term));

export function finding(axes: AxisScores, hasDairy: boolean, matches?: Matches): Finding {
  if (hasDairy) return { label: '유제품 있음', tone: 'high' };
  const later = carbOnlyLater(axes, matches);
  const scored = OTHERS.filter((k) => !(later && k === 'carb'));
  const ratio = (k: (typeof OTHERS)[number]) => axes[k] / AXIS_LIMITS[k];
  const top = scored.reduce((best, k) => (ratio(k) > ratio(best) ? k : best));
  if (ratio(top) >= 0.7) return { label: `${AXIS_LABEL[top]} 많음`, tone: 'high' };
  if (ratio(top) >= 0.4) return { label: `${AXIS_LABEL[top]} 보통`, tone: 'moderate' };
  if (later) return { label: `${AXIS_LABEL.carb} 들어 있음`, tone: 'neutral' };
  if (frontFatNames(axes, matches).length > 0) return { label: '기름이 앞쪽에 있음', tone: 'neutral' };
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
