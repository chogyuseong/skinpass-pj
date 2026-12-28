// 결과 창 판정 상자의 이유 한 줄(2026-12-25 살아 움직이는 화면). 등급 바로 아래에 왜 그 등급인지 한 줄로 보인다.
// 함께 볼 코드: src/client/lib/reason.ts, src/client/components/result/ResultDrawer.tsx(차단 모드에서는 보이지 않는다)
import { describe, expect, it } from 'vitest';
import { otherAxesLine, reasonLine } from '../src/client/lib/reason.ts';
import type { AxisScores, SkinLoadResult } from '../src/shared/types/domain.ts';

// 상한(AXIS_LIMITS): 유제품 35, 당류 35, 흰쌀·밀가루 20, 기름·지방 20
const result = (axes: AxisScores): SkinLoadResult => ({
  totalScore: 0, grade: 'CLEAN', axes, synergyPenalty: 0, synergyLabel: null, hasCrossContaminationDairy: false,
  dairySuspected: false, matches: [], mitigationTips: [], personalWarning: null,
});

describe('이유 한 줄', () => {
  it('상한의 0.7 이상인 항목이 있으면 그 항목들이 많다고 말한다(조사는 마지막 이름을 따른다)', () => {
    expect(reasonLine(result({ dairy: 29, sugar: 28, carb: 0, fat: 0 }))).toBe('유제품, 당류가 많습니다');
  });
  it('받침이 있는 이름으로 끝나면 "이"를 쓴다', () => {
    expect(reasonLine(result({ dairy: 0, sugar: 0, carb: 0, fat: 14 }))).toBe('기름·지방이 많습니다');
    expect(reasonLine(result({ dairy: 35, sugar: 0, carb: 0, fat: 0 }))).toBe('유제품이 많습니다');
  });
  it('많은 항목이 없고 0.4 이상인 항목이 있으면 보통으로 들어 있다고 말한다', () => {
    expect(reasonLine(result({ dairy: 0, sugar: 14, carb: 0, fat: 0 }))).toBe('당류가 보통으로 들어 있습니다');
    expect(reasonLine(result({ dairy: 0, sugar: 14, carb: 13, fat: 2 }))).toBe('당류, 흰쌀·밀가루가 보통으로 들어 있습니다');
  });
  it('많은 항목이 있으면 보통인 항목은 말하지 않는다', () => {
    expect(reasonLine(result({ dairy: 0, sugar: 30, carb: 10, fat: 0 }))).toBe('당류가 많습니다');
  });
  it('모두 0.4 아래면 많이 든 항목을 찾지 못했다고 말한다', () => {
    expect(reasonLine(result({ dairy: 0, sugar: 13, carb: 7, fat: 7 }))).toBe('많이 든 항목을 찾지 못했습니다');
    expect(reasonLine(result({ dairy: 0, sugar: 0, carb: 0, fat: 0 }))).toBe('많이 든 항목을 찾지 못했습니다');
  });
});

// 차단 모드의 판정 상자 아래 한 줄. 우유 판정과 겹치지 않게 유제품을 뺀 세 항목만 말한다(2026-12-28).
describe('유제품을 뺀 세 항목', () => {
  it('당류가 많으면 당류가 많다고 말한다', () => {
    expect(otherAxesLine(result({ dairy: 0, sugar: 30, carb: 0, fat: 0 }))).toBe('당류가 많습니다');
    expect(otherAxesLine(result({ dairy: 29, sugar: 28, carb: 0, fat: 0 }))).toBe('당류가 많습니다');
  });
  it('보통이면 보통으로 들어 있다고 말한다', () =>
    expect(otherAxesLine(result({ dairy: 0, sugar: 14, carb: 13, fat: 0 }))).toBe('당류, 흰쌀·밀가루가 보통으로 들어 있습니다'));
  it('없으면 세 항목이 많지 않다고 말한다', () =>
    expect(otherAxesLine(result({ dairy: 0, sugar: 0, carb: 0, fat: 0 }))).toBe('당류, 흰쌀·밀가루, 기름·지방은 많지 않습니다'));
  it('유제품만 많은 상품에서도 "유제품"이라는 말이 없다', () => {
    const line = otherAxesLine(result({ dairy: 35, sugar: 0, carb: 0, fat: 0 }));
    expect(line).toBe('당류, 흰쌀·밀가루, 기름·지방은 많지 않습니다');
    expect(line).not.toContain('유제품');
  });
});
