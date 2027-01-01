/**
 * 외식 메뉴의 등급과 우유 확인 여부. 점수가 낮아도 우유가 없다는 뜻은 아니므로 따로 판단한다.
 */

import { FRANCHISE_MENUS } from '../../shared/data/seedData.ts';
import { isMilkAbsent } from '../../shared/data/seedHelpers.ts';
import { gradeFromTotal } from '../../shared/engine/skinLoadEngine.ts';
import type { AxisScores, FranchiseMenu, SkinProfile, VerdictGrade } from '../../shared/types/domain.ts';

/**
 * 메뉴 목록을 내장 메뉴의 순서로 둔다. 서버는 이름순으로 돌려줘서, 서버 목록이 오면 보이던 줄의 순서가 바뀌었다(2027-01-01, QA-21).
 * 서버에만 있는 메뉴는 뒤에 붙인다(받은 순서 그대로).
 */
const BUNDLED_ORDER = new Map(FRANCHISE_MENUS.map((m, i) => [m.id, i]));
export const inBundledOrder = <T extends { id: string }>(menus: readonly T[]): T[] =>
  [...menus].sort((a, b) => (BUNDLED_ORDER.get(a.id) ?? Infinity) - (BUNDLED_ORDER.get(b.id) ?? Infinity));

export const menuAxes = (m: FranchiseMenu): AxisScores => ({ dairy: m.dairyScore, sugar: m.sugarScore, carb: m.carbScore, fat: m.fatScore });

export function menuGrade(m: FranchiseMenu, profile: SkinProfile): VerdictGrade {
  return profile.strictDairyFree && m.dairyStatus === 'contains' ? 'DAIRY_BLOCKED' : gradeFromTotal(m.totalScore);
}

/**
 * 등급 대신 "확인되지 않음"으로 보여야 하는지.
 * - 차단 모드: 외식 메뉴는 포장지로 확인할 수 없으므로, 우유가 있다고 알려진 것 말고는 모두 확인되지 않음이다.
 * - 일반 모드: 우유 여부를 모르는 메뉴가 "많이 든 것 없음"(2026-12-28 전에는 "부담 낮음")으로 보이면 안전하다고 읽힌다. 그 경우만 확인되지 않음으로 보인다.
 *   (우유를 빼고도 보통 이상이면 "당류 많음"처럼 그 항목은 그대로 의미가 있으므로 보여 준다. 표시는 ui/ScorePill.tsx의 MenuPill)
 *   브랜드의 알레르기 정보에 우유 표시가 없는 메뉴(isMilkAbsent)는 모르는 것이 아니므로 일반 모드에서는 많이 든 성분을 보인다. 차단 모드에서는 그대로 확인되지 않음이다.
 * 확인할 테스트: tests/client.test.tsx의 "우유 미확인 메뉴", tests/moreMenus.test.tsx
 */
export const needsDairyCheck = (m: FranchiseMenu, profile: SkinProfile) => profile.strictDairyFree
  ? m.dairyStatus !== 'contains'
  : m.dairyStatus === 'unverified' && !isMilkAbsent(m) && gradeFromTotal(m.totalScore) === 'CLEAN';
