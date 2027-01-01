import { describe, expect, it, test } from 'vitest';
import { maskSafeTokens, normalizeText } from '../src/shared/engine/dairyTaxonomy.ts';
import {
  InsufficientLabelDataError, SYNERGY_LABEL, analyzeFoodSkinLoad, gradeFromTotal, isFrontFat, isolateCrossContamination, splitIngredients,
} from '../src/shared/engine/skinLoadEngine.ts';
import { DEFAULT_PROFILE, type ExtractedFoodPayload, type NutritionInfo, type SkinProfile } from '../src/shared/types/domain.ts';

type Input = Partial<Omit<ExtractedFoodPayload, 'nutrition'>> & { nutrition?: Partial<NutritionInfo> };
const food = ({ nutrition, ...rest }: Input): ExtractedFoodPayload => ({
  isFoodLabel: true, productName: '상품', rawIngredientsText: '', ingredients: [], allergyStatement: '', crossContaminationText: '',
  ...rest,
  nutrition: { sugarGrams: null, transFatGrams: null, carbsGrams: null, fiberGrams: null, ...nutrition },
});
const run = (input: Input, profile: Partial<SkinProfile> = {}) =>
  analyzeFoodSkinLoad(food(input), { ...DEFAULT_PROFILE, ...profile });
const list = (...ingredients: string[]) => run({ ingredients });
const FILLER = ['정제수', '소금', '감자', '양파', '마늘'];

describe('정규화', () => {
  test.each([
    ['탈 지 분 유', '탈지분유'], ['카제인 나트륨', '카제인나트륨'], ['액상 과당', '액상과당'], ['코코넛 밀크', '코코넛밀크'],
  ])('%s -> %s', (input, expected) => expect(normalizeText(input)).toBe(expected));
  it('OCR 공백이 있어도 유제품을 잡는다', () => expect(list('탈 지 분 유').axes.dairy).toBe(29));
  it('두 글자 단어는 단어 경계를 넘어 붙이지 않는다', () => {
    expect(list('강원 유자').axes.dairy).toBe(0);
    expect(list('우 유').axes.dairy).toBe(29);
  });
  it('NFD로 분해된 한글도 인식한다', () => expect(list('탈지분유'.normalize('NFD')).axes.dairy).toBe(29));
});

describe('화이트리스트', () => {
  test.each([
    '코코넛밀크', '코코넛크림', '코코넛오일', '카카오버터', '코코아버터', '시어버터', '땅콩버터', '피넛버터', '아몬드버터', '아몬드밀크',
    '아몬드브리즈', '오트밀크', '귀리우유', '두유', '콩유', '젖산', '젖산칼슘', '젖산나트륨', '스테아로일젖산나트륨', '유산균',
    '카카오 버터', 'Cocoa Butter', 'almond milk', '식물성크림분말',
  ])('%s는 유제품이 아니다', (name) => expect(list(name).axes.dairy).toBe(0));
  it('[SAFE_TOKEN]으로 가린다', () => expect(maskSafeTokens('카카오버터')).toBe('[SAFE_TOKEN]'));
  it('같은 항목의 진짜 유제품은 놓치지 않는다', () => expect(list('코코넛밀크(탈지분유)').axes.dairy).toBe(29));
  it('두유와 겹친 유청분말을 지우지 않는다', () => {
    expect(list('대두유청분말').axes.dairy).toBe(29);
    expect(list('대두 유청분말').axes.dairy).toBe(29);
  });
  it('발효유와 함께 쓰인 유산균은 유제품이다', () => expect(list('유산균발효유').axes.dairy).toBe(29));
});

describe('교차오염 분리', () => {
  const notice = '이 제품은 우유, 땅콩을 사용한 제품과 같은 제조시설에서 제조하고 있습니다';
  const base = '감자, 소금';
  test.each([
    ['원문', { rawIngredientsText: `${base}. ${notice}` }],
    ['마침표 없는 원문', { rawIngredientsText: `${base} ${notice}` }],
    ['전용 필드', { ingredients: ['감자'], crossContaminationText: notice }],
    ['알레르기 필드', { ingredients: ['감자'], allergyStatement: notice }],
    ['쉼표로 쪼개진 배열', { ingredients: ['감자', '소금', ...notice.split(', ')] }],
  ])('%s의 안내문은 점수를 올리지 않는다', (_, input) => {
    const result = run(input);
    expect(result.axes.dairy).toBe(0);
    expect(result.hasCrossContaminationDairy).toBe(true);
  });
  test.each(['우유 혼입 가능', '우유와 동일 제조 라인에서 생산', '우유를 사용한 제품과 같은 시설에서 제조'])('%s', (text) => {
    const result = run({ ingredients: ['감자'], allergyStatement: text });
    expect([result.axes.dairy, result.hasCrossContaminationDairy]).toEqual([0, true]);
  });
  it('안내문과 붙은 원재료는 지우지 않는다', () => {
    expect(run({ rawIngredientsText: `감자, 탈지분유 ${notice}` }).axes.dairy).toBe(29);
  });
  it('쪼개진 배열에서 안내문 앞의 원재료를 지킨다', () => {
    expect(list('감자', '탈지분유 이 제품은 계란', '땅콩을 사용한 제품과 같은 시설에서 제조').axes.dairy).toBe(29);
  });
  it('안내문과 붙은 함유 표시를 지킨다', () => {
    const result = run({ ingredients: ['감자'], allergyStatement: '밀, 우유 함유 계란을 사용한 제품과 같은 제조시설에서 제조' });
    expect([result.axes.dairy, result.hasCrossContaminationDairy]).toEqual([15, false]);
  });
  it('두유만 언급하면 유제품 교차오염이 아니다', () =>
    expect(run({ ingredients: ['감자'], crossContaminationText: '두유와 같은 제조시설' }).hasCrossContaminationDairy).toBe(false));
  it('소수점에서 문장을 나누지 않는다', () => expect(isolateCrossContamination('감자 1.5%, 소금').clean).toBe('감자 1.5%, 소금'));
});

describe('유제품 축', () => {
  test.each([['탈지분유', 22, 29], ['카제인나트륨', 18, 23], ['모짜렐라', 10, 13], ['wpi', 18, 23], ['Milk Powder', 22, 29]])(
    '%s: 기본 %i, 상위 5개 %i', (name, plain, weighted) => {
      expect(list(...FILLER, name).axes.dairy).toBe(plain);
      expect(list(...FILLER.slice(1), name).axes.dairy).toBe(weighted);
    });
  it('낮은 등급이 상위에 있어도 최고 등급이 뒤에 있으면 가중하지 않는다', () =>
    expect(list('버터', ...FILLER, '탈지분유').axes.dairy).toBe(22));
  it('여러 유제품은 합산하지 않고 최고 등급을 쓴다', () => expect(list('우유', '버터', '카제인').axes.dairy).toBe(29));
  it('버터밀크는 버터가 아니라 HIGH다', () =>
    expect(list('버터밀크').matches.map((m) => [m.term, m.tier])).toEqual([['버터밀크', 'HIGH']]));
  it('연유시럽은 유제품과 당에 모두 반영된다', () => expect(list('연유시럽').axes).toMatchObject({ dairy: 29, sugar: 15 }));
  it('배열에서 빠진 유제품을 원문에서 찾는다', () =>
    expect(run({ ingredients: ['감자'], rawIngredientsText: '감자, 탈지분유' }).axes.dairy).toBe(22));
});

describe('알레르기 표시', () => {
  it('원재료에 유제품이 없으면 15점', () => {
    const result = run({ ingredients: ['감자'], allergyStatement: '우유, 대두, 밀 함유' });
    expect(result.axes.dairy).toBe(15);
    expect(result.matches).toContainEqual(expect.objectContaining({ term: '알레르기 표시: 우유 함유', positionIndex: -1 }));
  });
  it('이미 유제품을 찾았으면 더하지 않는다', () =>
    expect(run({ ingredients: ['버터'], allergyStatement: '우유 함유' }).axes.dairy).toBe(13));
  it('원문 안의 함유 표시는 원재료로 세지 않는다', () =>
    expect(run({ rawIngredientsText: '감자, 소금, 밀, 우유 함유' }).axes.dairy).toBe(15));
  test.each(['두유 함유', '우유 미함유', '대두 함유'])('%s는 우유 표시가 아니다', (allergyStatement) =>
    expect(run({ ingredients: ['감자'], allergyStatement }).axes.dairy).toBe(0));
});

describe('당 축', () => {
  test.each([[0, 0], [4, 0], [4.9, 0], [5, 10], [10, 10], [10.5, 10], [11, 20], [18, 20], [19, 28], [28, 28], [28.9, 28], [29, 35]])(
    '%fg -> %i', (sugarGrams, expected) => expect(run({ ingredients: ['감자'], nutrition: { sugarGrams } }).axes.sugar).toBe(expected));
  it('당류를 알면 설탕 이름으로 다시 더하지 않는다', () =>
    expect(run({ ingredients: ['설탕'], nutrition: { sugarGrams: 5 } }).axes.sugar).toBe(10));
  it('액상과당은 당류를 알아도 더한다', () =>
    expect(run({ ingredients: ['액상과당'], nutrition: { sugarGrams: 5 } }).axes.sugar).toBe(24));
  it('35점에서 자른다', () => expect(run({ ingredients: ['액상과당'], nutrition: { sugarGrams: 40 } }).axes.sugar).toBe(35));
  it('당류를 모르면 위치에 따라 15 또는 10', () => {
    expect(list('감자', '소금', '설탕').axes.sugar).toBe(15);
    expect(list('감자', '소금', '양파', '설탕').axes.sugar).toBe(10);
  });
  it('무설탕은 설탕이 아니다', () => expect(list('무설탕 코코아').axes.sugar).toBe(0));
  it('음수·NaN은 모르는 값으로 본다', () => {
    expect(run({ ingredients: ['설탕'], nutrition: { sugarGrams: -1 } }).axes.sugar).toBe(15);
    expect(run({ ingredients: ['설탕'], nutrition: { sugarGrams: NaN } }).axes.sugar).toBe(15);
  });
});

describe('탄수화물 축', () => {
  it('상위 3개면 20, 아니면 14', () => {
    expect(list('소맥분').axes.carb).toBe(20);
    expect(list('감자', '소금', '양파', '소맥분').axes.carb).toBe(14);
  });
  test.each([[4.9, 20], [5, 14], [null, 20]])('식이섬유 %s -> %i', (fiberGrams, expected) =>
    expect(run({ ingredients: ['밀가루'], nutrition: { fiberGrams } }).axes.carb).toBe(expected));
  it('식이섬유 차감은 0 아래로 내려가지 않는다', () =>
    expect(run({ ingredients: ['감자'], nutrition: { fiberGrams: 9 } }).axes.carb).toBe(0));
  it('과당포도당액당은 포도당으로 중복 계산하지 않는다', () =>
    expect(list('과당포도당액당').axes).toMatchObject({ sugar: 14, carb: 0 }));
  test.each(['쌀', '쌀(국산) 100%', '멥쌀', '쌀가루', '쌀 가루', '멥쌀가루', '찹쌀가루', '백미', '쌀과자', '쌀국수'])('%s은(는) 흰쌀로 본다', (name) =>
    expect(list(name).axes.carb).toBe(20));
  it('흰쌀이 앞 3개 밖이면 14점이다', () => expect(list('감자', '소금', '양파', '쌀가루').axes.carb).toBe(14));
  it('쌀밥과 쌀과자가 0점이 아니다', () => {
    expect(list('쌀').totalScore).toBe(20);
    expect(run({ rawIngredientsText: '쌀(국산), 정제수' }).totalScore).toBe(20);
  });
  it('현미쌀과 흰쌀이 함께 있으면 흰쌀은 센다', () => expect(list('현미쌀, 쌀').axes.carb).toBe(20));
  test.each(['현미', '현미쌀', '현미쌀가루', '현미찹쌀', '현미찹쌀가루', '찹쌀현미', '보리쌀', '보리 쌀', '찰보리쌀', '쌀보리', '쌀귀리', '좁쌀', '쌀겨', '쌀겨추출물', '쌀눈', '쌀눈유', '쌀배아', '쌀단백', '쌀식초',
    // QA-19(2027-01-01): 베지밀 검은콩 두유의 "검은쌀농축액"이 흰쌀로 잡혔다.
    '검은쌀', '검은쌀농축액', '검은 쌀', '검은쌀가루', '검정쌀', '흑미쌀', '흑미쌀가루', '붉은쌀', '붉은쌀가루', '검은찹쌀'])(
    '%s은(는) 정제 탄수화물이 아니다', (name) => expect(list(name).axes.carb).toBe(0));
  test.each(['통밀가루', '호밀가루', '메밀가루', '난소화성말토덱스트린'])('%s는 정제 탄수화물이 아니다', (name) =>
    expect(list(name).axes.carb).toBe(0));
});

describe('지방 축', () => {
  test.each([[0, 0], [0.1, 15], [0.49, 15], [0.5, 20]])('트랜스지방 %fg -> %i', (transFatGrams, expected) =>
    expect(run({ ingredients: ['감자'], nutrition: { transFatGrams } }).axes.fat).toBe(expected));
  test.each([['쇼트닝', 15], ['부분경화유', 15], ['팜유', 10], ['식물성크림', 10]])('%s -> %i', (name, expected) =>
    expect(list(name).axes.fat).toBe(expected));
  it('20점에서 자른다', () => expect(list('쇼트닝', '팜유').axes.fat).toBe(20));
  test.each(['유탕면', '유탕처리제품', '유탕 처리', '감자튀김', '튀김', '튀긴마늘', '튀긴 양파'])('튀긴 식품 표시 %s은(는) 10점', (name) =>
    expect(list('소금', name).axes.fat).toBe(10));
  test.each(['튀김가루', '튀김믹스', '튀김용 빵가루', '새우튀김맛시즈닝', '비유탕면', '비유탕처리', '우유탕종'])('%s은(는) 튀긴 식품 표시가 아니다', (name) =>
    expect(list('소금', name).axes.fat).toBe(0));
  it('같은 튀김 기름을 두 번 세지 않고, 트랜스지방 원료와는 더한다', () => {
    expect(list('유탕면', '팜유').axes.fat).toBe(10);
    expect(list('유탕면', '쇼트닝').axes.fat).toBe(20);
  });
});

describe('감자칩류 추정', () => {
  const estimated = (...ingredients: string[]) => list(...ingredients).matches.some((m) => m.term === '감자칩류로 추정');
  it('감자, 해바라기유, 정제소금은 0점이 아니고 추정이라고 밝힌다', () => {
    const result = list('감자', '해바라기유', '정제소금');
    expect([result.axes.fat, result.totalScore]).toEqual([10, 10]);
    expect(result.matches).toContainEqual(expect.objectContaining({ axis: 'fat', positionIndex: -1, explanation: expect.stringContaining('추정') }));
  });
  test.each([
    '감자(국산) 90%, 카놀라유, 소금', '감자 70%, 정제소금, 채종유', '생감자, 옥수수유(외국산), 소금', '생 감자[미국산], 대두유', '국산 감자, 미강유', '감자, 식용유', '감자, 대두유(외국산), 정제소금', '감자, 콩기름', '감자, 혼합식용유(해바라기유, 카놀라유), 소금',
    '감자, 식물성유지(해바라기유), 소금', '원재료명: 감자, 고올레산해바라기유, 소금',
  ])('%s', (rawIngredientsText) => expect(run({ rawIngredientsText }).axes.fat).toBe(10));
  test.each([
    '감자전분, 해바라기유', '감자분말, 해바라기유', '감자플레이크, 대두유', '돼지감자, 해바라기유', '고구마, 해바라기유', '감자, 소금', '감자, 소금, 양파, 해바라기유', '해바라기유, 감자', '감자, 대두, 시즈닝(대두유)', '감자, 대두유청분말',
  ])('%s은(는) 추정하지 않는다', (rawIngredientsText) => expect(run({ rawIngredientsText }).axes.fat).toBe(0));
  it('팜유나 튀김 표시로 이미 점수가 붙었으면 더하지 않는다', () => {
    for (const items of [['감자', '팜유', '해바라기유'], ['감자', '해바라기유', '소금', '팜올레인유'], ['감자', '해바라기유', '유탕처리']]) {
      expect([list(...items).axes.fat, estimated(...items)]).toEqual([10, false]);
    }
  });
});

describe('시너지와 등급', () => {
  it('유제품 15 이상 + 당 15 이상이면 15점', () => {
    const result = list('우유', '설탕');
    expect([result.synergyPenalty, result.synergyLabel, result.totalScore]).toEqual([15, SYNERGY_LABEL, 59]);
  });
  it('유제품이 정확히 15점이어도 적용된다', () =>
    expect(run({ ingredients: ['설탕'], allergyStatement: '우유 함유' })).toMatchObject({ axes: { dairy: 15, sugar: 15 }, synergyPenalty: 15 }));
  it('한쪽이 15 미만이면 없다', () => {
    expect(list('버터', '설탕').synergyPenalty).toBe(0);
    expect(list('우유', '감자', '소금', '설탕')).toMatchObject({ synergyPenalty: 0, synergyLabel: null });
  });
  it('총점은 100을 넘지 않는다', () =>
    expect(run({ ingredients: ['우유', '액상과당', '밀가루', '쇼트닝', '팜유'], nutrition: { sugarGrams: 40, transFatGrams: 1 } }))
      .toMatchObject({ totalScore: 100, grade: 'HIGH_LOAD' }));
  test.each([[0, 'CLEAN'], [25, 'CLEAN'], [26, 'MODERATE'], [55, 'MODERATE'], [56, 'CAUTION'], [79, 'CAUTION'], [80, 'HIGH_LOAD'], [100, 'HIGH_LOAD']])(
    '%i -> %s', (total, grade) => expect(gradeFromTotal(total)).toBe(grade));
});

describe('유제품 완전 차단', () => {
  const cross: Input = { ingredients: ['감자'], crossContaminationText: '우유 혼입 가능' };
  it('소량이라도 차단한다', () => expect(run({ ingredients: ['버터'] }, { strictDairyFree: true }).grade).toBe('DAIRY_BLOCKED'));
  it('알레르기 표시만 있어도 차단한다', () =>
    expect(run({ ingredients: ['감자'], allergyStatement: '우유 함유' }, { strictDairyFree: true }).grade).toBe('DAIRY_BLOCKED'));
  it('교차오염은 하위 설정까지 켜야 차단한다', () => {
    expect(run(cross, { strictDairyFree: true }).grade).toBe('CLEAN');
    expect(run(cross, { strictDairyFree: true, strictCrossContamination: true }).grade).toBe('DAIRY_BLOCKED');
    expect(run(cross, { strictCrossContamination: true }).grade).toBe('CLEAN');
  });
  it('다크초콜릿의 카카오버터는 차단하지 않는다', () =>
    expect(run({ ingredients: ['카카오매스', '카카오버터', '설탕'] }, { strictDairyFree: true }).grade).toBe('CLEAN'));
});

describe('판정 근거 부족', () => {
  it('빈 라벨을 CLEAN으로 판정하지 않는다', () => expect(() => run({})).toThrow(InsufficientLabelDataError));
  it('식품 라벨이 아니면 거부한다', () => expect(() => run({ isFoodLabel: false, ingredients: ['감자'] })).toThrow(InsufficientLabelDataError));
  it('차단 모드는 영양성분표만으로 안전 판정하지 않는다', () => {
    const input: Input = { nutrition: { sugarGrams: 3 } };
    expect(run(input).grade).toBe('CLEAN');
    expect(() => run(input, { strictDairyFree: true })).toThrow(InsufficientLabelDataError);
  });
  it('교차오염 안내만 있으면 거부한다', () =>
    expect(() => run({ rawIngredientsText: '우유를 사용한 제품과 같은 제조시설에서 제조' })).toThrow(InsufficientLabelDataError));
});

describe('결과 부가 정보', () => {
  it('팁은 2~3개다', () => {
    for (const r of [list('감자'), list('우유'), list('우유', '설탕', '밀가루', '쇼트닝')]) {
      expect(r.mitigationTips.length).toBeGreaterThanOrEqual(2);
      expect(r.mitigationTips.length).toBeLessThanOrEqual(3);
    }
  });
  it('개인 경고는 해당 축이 높을 때만 나온다', () => {
    const trigger = { axis: 'dairy', message: '주의' } as const;
    expect(analyzeFoodSkinLoad(food({ ingredients: ['우유'] }), DEFAULT_PROFILE, trigger).personalWarning).toBe('주의');
    expect(analyzeFoodSkinLoad(food({ ingredients: ['감자'] }), DEFAULT_PROFILE, trigger).personalWarning).toBeNull();
  });
  it('피부 타입은 팁만 바꾸고 점수와 판정은 바꾸지 않는다', () => {
    const types = ['OILY_ACNE', 'COMBINATION', 'DRY_SENSITIVE', 'NORMAL'] as const;
    for (const ingredients of [['감자'], ['우유'], ['우유', '설탕', '밀가루', '쇼트닝']]) {
      const results = types.map((skinType) => run({ ingredients }, { skinType }));
      for (const { mitigationTips, ...rest } of results) {
        const { mitigationTips: _, ...first } = results[0]!;
        expect(rest).toEqual(first);
        expect([2, 3]).toContain(mitigationTips.length);
      }
      expect(new Set(results.map((r) => r.mitigationTips.join())).size).toBe(4);
    }
  });
  it('괄호 안 쉼표는 나누지 않는다', () => expect(splitIngredients('초콜릿(설탕, 분유), 소금')).toEqual(['초콜릿(설탕, 분유)', '소금']));
  it('같은 입력은 항상 같은 결과다', () => expect(list('우유', '설탕')).toEqual(list('우유', '설탕')));
});

// QA-18(2027-01-01): 마요네즈(대두유가 첫 원재료)에 "기름·지방은 많지 않습니다"라고 했다.
// 기름에는 점수를 주지 않고(배점은 그대로), 앞 3개 원재료의 기름을 점수 없는 표시로만 남긴다.
describe('앞쪽 기름 표시', () => {
  const fronts = (r: ReturnType<typeof list>) => r.matches.filter(isFrontFat).map((m) => m.term);
  it('마요네즈와 다크초콜릿은 기름 이름을 남기고 점수는 0이다', () => {
    const mayo = list('대두유', '난황', '정제수', '설탕', '양조식초', '정제소금');
    expect([mayo.axes.fat, fronts(mayo)]).toEqual([0, ['대두유']]);
    expect(mayo.totalScore).toBe(list('정제수', '난황', '정제수', '설탕', '양조식초', '정제소금').totalScore);
    expect(fronts(list('카카오매스', '카카오버터', '설탕'))).toEqual(['카카오버터']);
    expect(fronts(run({ rawIngredientsText: '밀가루, 버터, 설탕' }))).toEqual(['버터']);
    expect(fronts(run({ rawIngredientsText: '대두유(외국산), 올리브유, 소금' }))).toEqual(['대두유', '올리브유']);
  });
  it('네 번째부터의 기름과 기름이 아닌 말은 남기지 않는다', () => {
    expect(fronts(list('정제수', '설탕', '소금', '대두유'))).toEqual([]);
    expect(fronts(list('대두유청분말', '땅콩', '기름종이'))).toEqual([]);
    expect(fronts(list('대두', '간장', '소금'))).toEqual([]);
  });
  it('기름·지방에 점수가 있으면 따로 남기지 않는다', () => {
    expect(fronts(list('감자', '해바라기유', '정제소금'))).toEqual([]);
    expect(fronts(list('팜유', '대두유'))).toEqual([]);
  });
});

describe('팁', () => {
  it('기름·지방 팁은 견과류를 권하지 않는다(견과류를 피하는 사람에게도 나온다. QA-17)', () => {
    expect(list('쇼트닝').mitigationTips.join(' ')).not.toContain('견과');
  });
});
