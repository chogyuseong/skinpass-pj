// 결과 창 판정 상자의 이유 한 줄(2026-12-25 살아 움직이는 화면). 등급 바로 아래에 왜 그 등급인지 한 줄로 보인다.
// 함께 볼 코드: src/client/lib/reason.ts, src/client/components/result/ResultDrawer.tsx(차단 모드에서는 보이지 않는다)
import { describe, expect, it } from 'vitest';
import { evidenceLine, otherAxesLine, reasonLine } from '../src/client/lib/reason.ts';
import { FRONT_FAT_NOTE } from '../src/shared/engine/skinLoadEngine.ts';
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

describe('찾은 원재료', () => {
  const match = (axis: 'dairy' | 'sugar' | 'carb' | 'fat', term: string) => ({ axis, term, explanation: '' }) as SkinLoadResult['matches'][number];
  const line = (axes: AxisScores, matches: SkinLoadResult['matches']) => evidenceLine({ axes, matches });
  it('큰 문장이 말한 항목의 원재료만 적고, 많으면 셋까지 적는다', () => {
    expect(line({ dairy: 29, sugar: 10, carb: 0, fat: 0 }, [match('dairy', '버터'), match('dairy', '탈지분유'), match('sugar', '설탕')])).toBe('버터, 탈지분유');
    expect(line({ dairy: 35, sugar: 0, carb: 0, fat: 0 }, ['버터', '치즈', '유청', '크림'].map((t) => match('dairy', t)))).toBe('버터, 치즈, 유청 외 1개');
  });
  it('유제품이 조금 들었으면 다른 항목이 많아도 유제품을 먼저 적는다', () => {
    expect(line({ dairy: 10, sugar: 0, carb: 20, fat: 0 }, [match('carb', '소맥분'), match('dairy', '유당')])).toBe('유당, 소맥분');
  });
  it('알레르기 표시가 근거이면 콜론이 겹치지 않게 뒤에 적는다', () => {
    expect(line({ dairy: 15, sugar: 0, carb: 0, fat: 0 }, [match('dairy', '알레르기 표시: 우유 함유')])).toBe('우유 함유(알레르기 표시)');
  });
  it('원재료 근거가 없으면(영양성분표만 있을 때) 보이지 않는다', () => {
    expect(line({ dairy: 0, sugar: 35, carb: 0, fat: 0 }, [])).toBeNull();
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
  // QA-18(2027-01-01): 0점은 모른다는 뜻일 수 있어 "많지 않습니다"라고 단정하지 않는다.
  it('없으면 세 항목에서 많이 든 것을 찾지 못했다고 말한다', () =>
    expect(otherAxesLine(result({ dairy: 0, sugar: 0, carb: 0, fat: 0 }))).toBe('당류, 흰쌀·밀가루, 기름·지방에서 많이 든 것을 찾지 못했습니다'));
  it('유제품만 많은 상품에서도 "유제품"이라는 말이 없다', () => {
    const line = otherAxesLine(result({ dairy: 35, sugar: 0, carb: 0, fat: 0 }));
    expect(line).toBe('당류, 흰쌀·밀가루, 기름·지방에서 많이 든 것을 찾지 못했습니다');
    expect(line).not.toContain('유제품');
  });
});

// QA-18, QA-19(2027-01-01): 앞 세 원재료에 없는 흰쌀·밀가루는 "많습니다"가 아니라 "들어 있습니다"이고,
// 점수가 없는 앞쪽 기름은 사실만 말한다. 점수와 0.7·0.4 기준은 그대로다.
describe('뒤쪽 흰쌀·밀가루와 앞쪽 기름', () => {
  const at = (axis: 'sugar' | 'carb' | 'fat', term: string, positionIndex: number, explanation = '') =>
    ({ axis, term, positionIndex, tier: 'MEDIUM', explanation }) as SkinLoadResult['matches'][number];
  const oil = (term: string, i = 0) => ({ ...at('fat', term, i, FRONT_FAT_NOTE), tier: 'LOW' as const });
  const r = (axes: AxisScores, matches: SkinLoadResult['matches']) => ({ ...result(axes), matches });
  it('흰쌀·밀가루가 네 번째부터만 있으면 들어 있다고 말한다', () => {
    const crab = r({ dairy: 0, sugar: 10, carb: 14, fat: 0 }, [at('sugar', '설탕', 4), at('carb', '밀가루', 3)]);
    expect(reasonLine(crab)).toBe('흰쌀·밀가루가 들어 있습니다');
    expect(evidenceLine(crab)).toBe('밀가루');
    expect(otherAxesLine(crab)).toBe('당류, 기름·지방에서 많이 든 것을 찾지 못했습니다. 흰쌀·밀가루가 들어 있습니다');
  });
  it('앞 세 원재료에 있으면 전처럼 많다고 말한다', () =>
    expect(reasonLine(r({ dairy: 0, sugar: 0, carb: 20, fat: 0 }, [at('carb', '밀가루', 0)]))).toBe('흰쌀·밀가루가 많습니다'));
  it('다른 항목이 보통이면 그것을 말하고, 뒤쪽 흰쌀·밀가루는 막대에 맡긴다', () => {
    const soy = r({ dairy: 0, sugar: 15, carb: 14, fat: 0 }, [at('sugar', '설탕', 2), at('carb', '옥수수전분', 11)]);
    expect(reasonLine(soy)).toBe('당류가 보통으로 들어 있습니다');
    expect(otherAxesLine(soy)).toBe('당류가 보통으로 들어 있습니다');
    expect(evidenceLine(soy)).toBe('설탕');
  });
  it('점수 없는 앞쪽 기름은 사실만 말한다', () => {
    const mayo = r({ dairy: 0, sugar: 10, carb: 0, fat: 0 }, [at('sugar', '설탕', 3), oil('대두유')]);
    expect(reasonLine(mayo)).toBe('기름이 앞쪽에 있습니다(대두유)');
    const line = otherAxesLine(mayo);
    expect(line).toBe('당류, 흰쌀·밀가루에서 많이 든 것을 찾지 못했습니다. 기름이 앞쪽에 있습니다(대두유)');
    expect(line).not.toMatch(/유제품|많지 않/);
  });
  it('사진 결과처럼 원재료 위치가 없으면 전과 같다', () =>
    expect(otherAxesLine({ axes: { dairy: 0, sugar: 0, carb: 0, fat: 0 } }, '없음 문장')).toBe('없음 문장'));
});
