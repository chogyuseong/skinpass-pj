import { describe, expect, it, test } from 'vitest';
import { analyzeFoodSkinLoad } from '../src/shared/engine/skinLoadEngine.ts';
import { DEFAULT_PROFILE, type ExtractedFoodPayload } from '../src/shared/types/domain.ts';

const run = (input: Partial<ExtractedFoodPayload>) =>
  analyzeFoodSkinLoad({
    isFoodLabel: true, productName: '', rawIngredientsText: '', ingredients: ['감자'], allergyStatement: '', crossContaminationText: '',
    nutrition: { sugarGrams: null, transFatGrams: null, carbsGrams: null, fiberGrams: null }, ...input,
  }, { ...DEFAULT_PROFILE, strictDairyFree: true });
const N = '땅콩을 사용한 제품과 같은 제조시설에서 제조하고 있습니다';

describe('유제품을 놓치지 않는다', () => {
  test.each([
    '유청', '유청칼슘', '유단백', '농축유단백', '탈지유', '전지유', '탈지농축유', '유고형분', '휘핑크림', '사워크림', '요구르트', '요거트분말',
    '밀크파우더', '밀크초콜릿', '산양유', '카세인나트륨', '모차렐라', '고다', '리코타', 'cream', 'yogurt', 'ghee', 'ＷＰＩ', '천연유청분말',
  ])('원재료 %s', (name) => expect(run({ ingredients: [name] }).grade).toBe('DAIRY_BLOCKED'));

  test.each([
    `이 제품은 우유를 함유하고 있으며, ${N}`, `우유, 밀, 아몬드 함유 ${N}`, `우유 포함 ${N}`, `알레르기 유발물질: 우유, 대두 (${N})`,
    `이 제품은 ${N} 알레르기 유발물질: 우유`, `알레르기 유발물질: 우유 (${N})`, '탈지분유 함유', '유청 함유', '유단백 함유', '밀, 귀리 우유 함유',
  ])('알레르기 표시: %s', (allergyStatement) => expect(run({ allergyStatement }).grade).toBe('DAIRY_BLOCKED'));

  test.each([
    `감자, 탈지분유, 소금, ${N}`, `이 제품은 ${N} 원재료명: 감자, 탈지분유`, '감자, 유청\n분말, 소금', '감자, 우\n유, 소금', '땅콩\n버터',
  ])('원문: %s', (rawIngredientsText) => {
    expect(run({ rawIngredientsText }).grade).toBe('DAIRY_BLOCKED');
    expect(run({ rawIngredientsText, ingredients: [] }).grade).toBe('DAIRY_BLOCKED');
  });

  test.each([[['감자', `${N} 탈지분유`]], [['감자', '이 제품은 국산 감자를 사용', '탈지분유', '소금', N]], [['감자', '우유', '소금', N]]])(
    '배열: %j', (ingredients) => expect(run({ ingredients }).grade).toBe('DAIRY_BLOCKED'));

  it('교차오염 칸에 섞인 함유 표시', () =>
    expect(run({ crossContaminationText: `우유, 대두 함유. 이 제품은 ${N}` }).axes.dairy).toBe(15));
});

describe('교차오염 안내는 점수를 올리지 않는다', () => {
  const notices = [
    '우유를 사용한 제품과 같은 공장에서 제조', '우유를 사용한 제품과 같은 생산시설에서 제조', '우유를 사용한 제품과 동일한 제조시설에서 제조',
    '우유를 사용한 제품과 제조시설을 공유', '우유가 혼입되었을 가능성이 있습니다', '우유 혼입이 가능합니다', '우유 혼입 가능성 있음',
    '이 제품은 우유를 사용한 제품과 같 은 제 조 시 설 에서 제조', '이 제품은 우유,\n땅콩을 사용한 제품과 같은 제조시설에서 제조',
    '이 제품은 우유를 사용한 제품과 같은 제조시설에서 제조 밀, 대두 함유', '우유, 땅콩을 사용한 제품과 같은 제조시설에서 제조',
    '우유 함유 제품과 같은 제조시설에서 제조',
    '우유 0.1%를 사용한 제품과 같은 시설에서 제조',
    '이 제품은 계란, 우유, 조개류(굴, 전복, 홍합 포함)를 사용한 제품과 같은 시설에서 제조하고 있습니다',
  ];
  test.each(notices)('%s', (notice) => {
    for (const result of [run({ allergyStatement: notice }), run({ rawIngredientsText: notice }), run({ crossContaminationText: notice }), run({ ingredients: ['감자', notice] })]) {
      expect([result.axes.dairy, result.hasCrossContaminationDairy]).toEqual([0, true]);
    }
  });
});

it('문법에 맞지 않는 글은 안내문으로 지우지 않는다', () =>
  expect(run({ rawIngredientsText: '감자, 탈지분유 위생적인 같은 제조시설에서 제조' }).grade).toBe('DAIRY_BLOCKED'));

test.each(['우유, ', '우유,', '우유', '탈 ', '(', '같은 제조시설 ', '이 제품은 우유, ', '우\n', '\n', '우유와 ', '우유\n', '알레르기 ', '알레르기: 우유, ', '크림', '아몬드밀크'])(
  '악성 반복 입력 %j도 1초 안에 끝난다', (unit) => {
    const started = performance.now();
    try {
      run({ rawIngredientsText: unit.repeat(Math.floor(6000 / unit.length)), ingredients: Array<string>(200).fill(unit.repeat(Math.floor(1000 / unit.length))) });
    } catch { /* 근거 부족 오류는 여기서 관심사가 아니다 */ }
    expect(performance.now() - started).toBeLessThan(1000);
  }, 60_000);

describe('유제품이 아닌 단어', () => {
  test.each(['천연유래향료', '자연유래색소', '천연유화제', '코코넛크림분말', '두유크림', '팜유 지방산에스테르', '우유 무첨가', '밀크씨슬'])('%s', (name) =>
    expect(run({ ingredients: ['감자', name] }).axes.dairy).toBe(0));
  it('귀리우유 함유', () => expect(run({ allergyStatement: '귀리우유 함유' }).axes.dairy).toBe(0));
});

describe('두 번째 리뷰에서 찾은 미탐', () => {
  test.each([
    '아몬드 밀크초콜릿', '코코넛 밀크초콜릿', '아몬드밀크초콜릿', '땅콩 버터쿠키', '아몬드 버터', '땅콩 버터', 'almond milk chocolate',
    '크림', '동물성크림', '아이스크림', '저지방유', '무지방유', '유제품', '유가공품', '유장분말', '카제이네이트', '카세이네이트', '락토오스', '락트알부민',
    '초유', '마스카포네', '고르곤졸라', '까망베르', '파르메산', '요쿠르트', 'mozzarella', 'parmesan', 'cheddar', 'kefir',
    '저지방우\n유', '발효버\n터', '크림치\n즈', '국산원\n유',
  ])('%j', (name) => {
    expect(run({ ingredients: ['감자', name] }).grade).toBe('DAIRY_BLOCKED');
    expect(run({ ingredients: [], rawIngredientsText: `감자, ${name}` }).grade).toBe('DAIRY_BLOCKED');
  });
  test.each([
    `밀, 대두, 우유 ${N}`, `알레르기 유발물질: 밀, 우유 ${N}`, `이 제품은 우유를 함유한 제품으로 ${N}`, `우유, 대두 함유 제품입니다 ${N}`,
    `이 제품은 우유가 들어 있으며 ${N}`, `본 제품은 우유를 원료로 사용하였으며 ${N}`, `우유, 대두,\n${N}`, `감자, 소금, 우유 ${N}`, 'Contains dairy',
  ])('%j', (text) => {
    expect(run({ allergyStatement: text }).grade).toBe('DAIRY_BLOCKED');
    expect(run({ rawIngredientsText: text }).grade).toBe('DAIRY_BLOCKED');
  });
  test.each(['탈지분유 함유', '유청 함유'])('교차오염 칸: %s', (crossContaminationText) =>
    expect(run({ crossContaminationText }).axes.dairy).toBeGreaterThan(0));
  test.each(['분유를 사용한 제품과 같은 시설에서 제조', '치즈, 버터를 사용한 제품과 같은 시설에서 제조'])('교차오염 칸의 유제품: %s', (crossContaminationText) =>
    expect(run({ crossContaminationText })).toMatchObject({ hasCrossContaminationDairy: true, axes: { dairy: 0 } }));
  test.each(['이 제품은 알류(가금류), 우유, 대두를 사용한 제품과 같은 제조시설에서 제조', '우유를 사용한 제품과 같은 작업장에서 제조', '본 제품은 우유 및 땅콩을 취급하는 제품과 같은 설비에서 제조'])(
    '안내문: %s', (text) => expect(run({ allergyStatement: text })).toMatchObject({ hasCrossContaminationDairy: true, axes: { dairy: 0 } }));
});
