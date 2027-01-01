/**
 * 목록 줄 끝의 작은 표시. 색만으로 구분하지 않도록 글자를 함께 적는다.
 * 2026-12-28부터 일반 모드는 등급 이름(부담 낮음 등) 대신 많이 든 성분을 보인다: "유제품 있음", "당류 많음", "많이 든 것 없음"(lib/findings.ts).
 * 차단 모드의 "유제품 차단"과 "확인되지 않음", 일반 모드에서 우유를 모르는 메뉴의 "확인되지 않음"은 전과 같다.
 * 목록에서는 숫자를 보이지 않는다. 배점에 출처가 없어 숫자가 측정값처럼 읽히지 않게 하려는 것이다(docs/scoring-rationale.md).
 * 숫자는 결과 창의 "점수 자세히 보기"를 펼쳤을 때만 보인다.
 *
 * 모양은 결과 창의 판정 상자와 같다: 채운 바탕 없이 흰 바탕 + 1px 테두리 + 색 글자(식품 포장지의 알레르기 표시 상자).
 * 바탕을 칠하면 목록 전체가 알록달록해져 표시가 오히려 눈에 덜 띄었다(2026-12-17). 정할 수 없을 때와 많이 든 것이 없을 때는 회색 테두리다.
 */

import type { FranchiseMenu, Product, SkinLoadResult, SkinProfile } from '../../../shared/types/domain.ts';
import { DAIRY_BLOCKED_MARK, NEUTRAL_MARK } from '../../lib/format.ts';
import { FINDING_MARK, finding, menuHasDairy, productHasDairy } from '../../lib/findings.ts';
import { menuAxes, menuGrade, needsDairyCheck } from '../../lib/menu.ts';

// 표시 한 칸의 모양. 글자색과 테두리색만 바뀐다.
function Mark({ label, text, line }: { label: string; text: string; line: string }) {
  return <span className={`inline-flex shrink-0 items-center rounded-[var(--radius-chip)] border bg-surface px-2 py-1 text-xs font-semibold ${text} ${line}`}>{label}</span>;
}

// 목록에서는 바코드로 찾은 것이 아니므로, 차단 모드에서 차단 대상이 아닌 상품은 모두 확인되지 않음으로 보여준다.
// 원재료가 비어 채점할 수 없어도(result가 null) 사람이 확인한 우유 있음은 차단으로 보여준다. 확인할 테스트: tests/client.test.tsx의 "원재료가 빈 우유 있음".
export function ResultPill({ result, product, profile }: { result: SkinLoadResult | null; product: Product; profile: SkinProfile }) {
  if (!result && profile.strictDairyFree && product.milkOnLabel === true) return <Mark {...DAIRY_BLOCKED_MARK} />;
  if (!result) return <Mark label="정보 부족" {...NEUTRAL_MARK} />;
  if (profile.strictDairyFree) return result.grade === 'DAIRY_BLOCKED' ? <Mark {...DAIRY_BLOCKED_MARK} /> : <Unverified />;
  // 원재료 위치를 넘겨 뒤쪽 흰쌀·밀가루와 앞쪽 기름을 결과 창과 같은 말로 보인다(QA-18, QA-19).
  const f = finding(result.axes, productHasDairy(result.axes, product), result.matches);
  return <Mark label={f.label} {...FINDING_MARK[f.tone]} />;
}

/** 카페·외식 메뉴의 표시. 확인되지 않음을 먼저 정하고(lib/menu.ts), 나머지는 상품과 같은 성분 표시다. */
export function MenuPill({ menu, profile }: { menu: FranchiseMenu; profile: SkinProfile }) {
  if (needsDairyCheck(menu, profile)) return <Unverified />;
  if (menuGrade(menu, profile) === 'DAIRY_BLOCKED') return <Mark {...DAIRY_BLOCKED_MARK} />;
  const f = finding(menuAxes(menu), menuHasDairy(menu));
  return <Mark label={f.label} {...FINDING_MARK[f.tone]} />;
}

const Unverified = () => <Mark label="확인되지 않음" {...NEUTRAL_MARK} />;
