/**
 * 외식 메뉴의 등급과 우유 확인 여부. 점수가 낮아도 우유가 없다는 뜻은 아니므로 따로 판단한다.
 */

import { gradeFromTotal } from '../../shared/engine/skinLoadEngine.ts';
import type { AxisScores, FranchiseMenu, SkinProfile, VerdictGrade } from '../../shared/types/domain.ts';

export const menuAxes = (m: FranchiseMenu): AxisScores => ({ dairy: m.dairyScore, sugar: m.sugarScore, carb: m.carbScore, fat: m.fatScore });

export function menuGrade(m: FranchiseMenu, profile: SkinProfile): VerdictGrade {
  return profile.strictDairyFree && m.dairyStatus === 'contains' ? 'DAIRY_BLOCKED' : gradeFromTotal(m.totalScore);
}

/** 우유 여부가 확인되지 않은 메뉴는 점수가 낮아도 차단 모드에서 안전하다고 표시하지 않는다. */
export const needsDairyCheck = (m: FranchiseMenu, profile: SkinProfile) => profile.strictDairyFree && m.dairyStatus === 'unverified';
