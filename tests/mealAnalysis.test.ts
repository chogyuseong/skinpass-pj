// 사진에서 읽은 음식 하나의 점수와 유제품 판정(2026-12-28 음식 사진). 모델은 이름과 재료만 말하고 판정은 이 함수가 한다.
// 함께 볼 코드: src/shared/photo/mealAnalysis.ts
import { describe, expect, it } from 'vitest';
import { InsufficientLabelDataError, analyzeFoodSkinLoad } from '../src/shared/engine/skinLoadEngine.ts';
import { FAT_FLOORS, analyzeMealItem, defaultOn, forEngine, ingredientsOf, scaleRange, sumRanges } from '../src/shared/photo/mealAnalysis.ts';
import { kitchenTerms } from '../src/shared/photo/kitchenWords.ts';
import { DEFAULT_PROFILE } from '../src/shared/types/domain.ts';
import type { Likelihood, MealItem } from '../src/shared/photo/reading.ts';

const none = { kcal: null, carbs: null, protein: null, fat: null, sugar: null };
const meal = (name: string, ings: [string, Likelihood][], sugar: { min: number; max: number } | null = null): MealItem => ({
  name, confidence: 'high', portion: null, nutrition: { ...none, sugar }, ingredients: ings.map(([n, likelihood]) => ({ name: n, likelihood })),
});
const on = (item: MealItem) => new Set(defaultOn(item));
/** 부엌 말 없이 포장지 채점기에 그대로 넣었을 때의 유제품 점수 */
const analyzeFoodSkinLoadDairy = (word: string) => {
  try {
    return analyzeFoodSkinLoad({ isFoodLabel: true, productName: 'x', rawIngredientsText: '', ingredients: [word], allergyStatement: '', crossContaminationText: '', nutrition: { sugarGrams: null, transFatGrams: null, carbsGrams: null, fiberGrams: null } }, DEFAULT_PROFILE).axes.dairy;
  } catch (error) {
    if (error instanceof InsufficientLabelDataError) return 0;
    throw error;
  }
};

describe('ingredientsOf / defaultOn', () => {
  it('이름에만 있는 유제품 말을 likely로 더하고, 같은 이름은 확신이 높은 것 하나만 남긴다', () => {
    const item = meal('크림 파스타', [['밀가루', 'certain'], ['마늘', 'possible'], ['마늘', 'likely']]);
    expect(ingredientsOf(item)).toEqual([{ name: '밀가루', likelihood: 'certain' }, { name: '마늘', likelihood: 'likely' }, { name: '크림', likelihood: 'likely' }]);
    expect(defaultOn(item)).toEqual(['밀가루', '마늘', '크림']);
  });

  it('재료에 유제품이 이미 있으면 이름의 말을 더하지 않는다', () => {
    expect(ingredientsOf(meal('치즈버거', [['체다치즈', 'certain']])).map((i) => i.name)).toEqual(['체다치즈']);
    expect(ingredientsOf(meal('카페라떼', [['우유', 'likely'], ['에스프레소', 'certain']])).map((i) => i.name)).toEqual(['우유', '에스프레소']);
    // 유제품이 possible뿐이면 이름의 말을 likely로 더한다. 이름이 라떼인데 "있을 수도"로만 두지 않는다.
    const latte = meal('카페라떼', [['우유', 'possible'], ['에스프레소', 'certain']]);
    expect(ingredientsOf(latte).map((i) => i.name)).toEqual(['우유', '에스프레소', '라떼']);
    expect(analyzeMealItem(latte, on(latte)).dairy).toBe('seen');
    expect(ingredientsOf(meal('카페라떼', [['에스프레소', 'certain']])).map((i) => i.name)).toEqual(['에스프레소', '라떼']);
  });

  it('possible은 처음에 켜지 않는다', () => {
    expect(defaultOn(meal('빵', [['밀가루', 'certain'], ['버터', 'possible']]))).toEqual(['밀가루']);
  });
});

describe('analyzeMealItem', () => {
  it('우유 certain이면 seen이고 유제품 점수가 있다', () => {
    const item = meal('라떼', [['우유', 'certain'], ['에스프레소', 'certain']]);
    const a = analyzeMealItem(item, on(item));
    expect(a.dairy).toBe('seen');
    expect(a.axes.dairy).toBeGreaterThan(0);
    expect(a.dairyNames).toEqual(['우유']);
  });

  it('치즈가 possible뿐이면 maybe이고 유제품 점수는 0, 켜면 seen', () => {
    const item = meal('샐러드', [['양상추', 'certain'], ['치즈', 'possible']]);
    const off = analyzeMealItem(item, on(item));
    expect(off.dairy).toBe('maybe');
    expect(off.axes.dairy).toBe(0);
    expect(off.dairyNames).toEqual(['치즈']);
    const turnedOn = analyzeMealItem(item, new Set(['양상추', '치즈']));
    expect(turnedOn.dairy).toBe('seen');
    expect(turnedOn.axes.dairy).toBeGreaterThan(0);
  });

  // 사진에 보인 우유를 사용자가 껐다고 "보이지 않음"이 되면 안 된다.
  it('우유 certain을 끄면 maybe로 남는다', () => {
    const item = meal('라떼', [['우유', 'certain'], ['에스프레소', 'certain']]);
    const a = analyzeMealItem(item, new Set(['에스프레소']));
    expect(a.dairy).toBe('maybe');
    expect(a.axes.dairy).toBe(0);
    expect(a.dairyNames).toEqual(['우유']);
  });

  it('이름이 크림 파스타이고 재료가 밀가루뿐이어도 seen', () => {
    const item = meal('크림 파스타', [['밀가루', 'certain']]);
    expect(analyzeMealItem(item, on(item)).dairy).toBe('seen');
  });

  // 이름의 "라떼"만으로 우유가 보인다고 하면 두유라떼가 늘 유제품이 된다. 그래도 놓치지 않게 "있을 수도"로 알린다.
  it.each([['두유라떼', '두유'], ['오트밀크 라떼', '오트밀크'], ['아몬드밀크 라떼', '에스프레소']])('%s는 seen이 아니라 maybe', (name, ing) => {
    const item = meal(name, [[ing, 'certain']]);
    expect(analyzeMealItem(item, on(item)).dairy).toBe('maybe');
  });

  it('식물성 음료가 있어도 우유나 치즈가 보이면 seen', () => {
    const milk = meal('두유라떼', [['두유', 'certain'], ['우유', 'likely']]);
    expect(analyzeMealItem(milk, on(milk)).dairy).toBe('seen');
    const cheese = meal('두유 크림치즈 파스타', [['두유', 'certain']]);
    expect(analyzeMealItem(cheese, on(cheese)).dairy).toBe('seen');
  });

  it('코코넛밀크는 유제품이 아니다', () => {
    const item = meal('커리', [['코코넛밀크', 'certain']]);
    const a = analyzeMealItem(item, on(item));
    expect(a.dairy).toBe('not_seen');
    expect(a.dairyNames).toEqual([]);
  });

  it('당류는 범위의 가운데 값을 쓴다', () => {
    const ranged = meal('쿠키', [['밀가루', 'certain']], { min: 10, max: 30 });
    const fixed = meal('쿠키', [['밀가루', 'certain']], { min: 20, max: 20 });
    expect(analyzeMealItem(ranged, on(ranged)).axes.sugar).toBeGreaterThan(0);
    expect(analyzeMealItem(ranged, on(ranged))).toEqual(analyzeMealItem(fixed, on(fixed)));
  });

  it('아무것도 켜지 않고 당류도 없으면 0점', () => {
    const item = meal('라떼', [['우유', 'certain']]);
    const a = analyzeMealItem(item, new Set());
    expect(a.totalScore).toBe(0);
    expect(a.axes).toEqual({ dairy: 0, sugar: 0, carb: 0, fat: 0 });
  });
});

describe('scaleRange / sumRanges', () => {
  it('양을 곱한다', () => {
    expect(scaleRange({ min: 100, max: 200 }, 1.5)).toEqual({ min: 150, max: 300 });
    expect(scaleRange(null, 2)).toBeNull();
  });

  it('null은 빼고 더하며 몇 개가 빠졌는지 센다', () => {
    expect(sumRanges([{ min: 100, max: 200 }, null, { min: 50, max: 80 }])).toEqual({ total: { min: 150, max: 280 }, missing: 1 });
    expect(sumRanges([null, null])).toEqual({ total: null, missing: 2 });
    expect(sumRanges([])).toEqual({ total: null, missing: 0 });
  });
});

// 2026-12-28 검토: 채점기는 포장지 용어만 알아 사진 재료(밥, 라면 면, 도우, 콜라)에 흰쌀·밀가루, 당류, 기름이 0이었다.
// 채점할 때만 부엌 말을 옮긴다(src/shared/photo/kitchenWords.ts). 유제품 판정은 그대로여야 한다.
describe('부엌 말', () => {
  type Axis = 'carb' | 'sugar' | 'fat';
  const c = (...names: string[]): [string, Likelihood][] => names.map((n) => [n, 'certain']);
  const rows: [string, [string, Likelihood][], Axis[], Axis[], 'seen' | 'not_seen'][] = [
    // 이름, 재료, 0보다 커야 하는 항목, 0이어야 하는 항목, 유제품 판정
    ['김밥', c('밥', '김', '단무지', '햄'), ['carb'], ['sugar'], 'not_seen'],
    ['공기밥', c('공기밥'), ['carb'], ['sugar', 'fat'], 'not_seen'],
    ['라면', c('라면 면', '라면 스프', '파'), ['carb'], [], 'not_seen'],
    ['짜장면', c('면', '춘장', '돼지고기'), ['carb'], [], 'not_seen'],
    ['크림 파스타', c('파스타면', '생크림', '베이컨'), ['carb'], [], 'seen'],
    ['마늘빵', c('바게트', '버터', '마늘'), ['carb'], [], 'seen'],
    ['피자', c('도우', '모차렐라', '토마토소스'), ['carb'], [], 'seen'],
    ['떡볶이', c('떡볶이 떡', '고추장', '어묵'), ['carb'], [], 'not_seen'],
    ['만두', c('만두피', '돼지고기', '부추'), ['carb'], [], 'not_seen'],
    ['돈가스', c('돼지고기', '튀김옷', '식용유'), ['carb', 'fat'], [], 'not_seen'],
    ['후라이드 치킨', c('후라이드 치킨', '닭고기'), ['fat'], [], 'not_seen'],
    ['콜라', c('콜라'), ['sugar'], ['carb', 'fat'], 'not_seen'],
    ['버블티', c('홍차', '우유', '흑당 시럽', '타피오카펄'), ['sugar'], [], 'seen'],
    ['현미밥', c('현미밥'), [], ['carb'], 'not_seen'],
    ['메밀국수', c('메밀국수', '쯔유'), [], ['carb'], 'not_seen'],
    ['통밀빵', c('통밀빵'), [], ['carb'], 'not_seen'],
    ['제로콜라', c('제로콜라'), [], ['sugar'], 'not_seen'],
    ['콜라겐 젤리', c('저분자콜라겐'), [], ['sugar'], 'not_seen'],
    ['삼겹살', c('삼겹살', '쌈장'), [], ['carb', 'fat'], 'not_seen'],
    // 앞이나 가운데에만 든 말은 바탕 재료가 아니다. 뜻은 끝의 말(김, 육수, 스프)이 정한다.
    ['김', c('김밥용 김'), [], ['carb'], 'not_seen'],
    ['육수', c('냉면 육수'), [], ['carb'], 'not_seen'],
    ['스프', c('라면 스프'), [], ['carb'], 'not_seen'],
  ];
  it.each(rows)('%s', (name, ings, positive, zero, dairy) => {
    const item = meal(name, ings);
    const a = analyzeMealItem(item, on(item));
    for (const axis of positive) expect(a.axes[axis], axis).toBeGreaterThan(0);
    for (const axis of zero) expect(a.axes[axis], axis).toBe(0);
    expect(a.dairy).toBe(dairy);
    expect(a.totalScore).toBe(Math.min(100, a.axes.dairy + a.axes.sugar + a.axes.carb + a.axes.fat + (a.axes.dairy >= 15 && a.axes.sugar >= 15 ? 15 : 0)));
  });

  it.each([
    ['밥', ['쌀']], ['볶음밥', ['쌀']], ['떡볶이', ['쌀']], ['떡갈비', []], ['쌀국수', ['쌀']], ['당면', ['쌀']], ['곤약밥', []],
    ['튀김옷', ['밀가루', '튀김']], ['빵가루', ['밀가루']], ['파스타 소스', []], ['두부면', []], ['쌀 면', []],
    ['딸기잼', ['설탕']], ['무가당 시럽', []], ['돈까스', ['튀김']], ['치킨 너겟', ['튀김']],
    ['햄버거 번', ['밀가루']], ['번', ['밀가루']], ['토스트', ['밀가루']], ['수제비', ['밀가루']], ['김치 부침개', ['밀가루']], ['초코 머핀', ['밀가루', '설탕']], ['도넛', ['밀가루', '설탕']], ['마카롱', ['설탕']], ['초코 케이크', ['밀가루', '설탕']],
  ] as const)('kitchenTerms(%s)', (word, expected) => {
    expect(kitchenTerms(word)).toEqual(expected);
  });

  it('붙인 말이 유제품 판정과 점수의 자리를 바꾸지 않는다', () => {
    // 붙인 말은 괄호로 떼므로 재료의 끝 글자와 이어져 다른 말(예: 우유)로 읽히지 않는다. 띄어 쓴 이름도 부엌 말 없이 넣었을 때와 같다.
    for (const word of ['새우 볶음밥', '우 유밥', '버 터빵', '크 림빵', '치즈빵', '크림빵', '우유식빵', '버터쿠키', '연유', '김치볶음밥']) {
      expect(analyzeMealItem(meal('x', [[word, 'certain']]), new Set([word])).axes.dairy, word).toBe(analyzeFoodSkinLoadDairy(word));
    }
    expect(forEngine('공기밥')).toBe('공기밥(쌀)');
    expect(forEngine('김치')).toBe('김치');
    // 앞 3개 안의 밥은 앞 3개 점수를 받는다(자리가 밀리지 않는다).
    const front = analyzeMealItem(meal('비빔밥', c('비빔밥', '나물', '고추장')), new Set(['비빔밥', '나물', '고추장']));
    const back = analyzeMealItem(meal('비빔밥', c('나물', '고추장', '계란', '참기름', '비빔밥')), new Set(['나물', '고추장', '계란', '참기름', '비빔밥']));
    expect(front.axes.carb).toBeGreaterThan(back.axes.carb);
  });


  it('당류 g을 알면 g이 먼저이고 설탕 말을 더 얹지 않는다', () => {
    const low = analyzeMealItem(meal('콜라', c('콜라'), { min: 0, max: 2 }), new Set(['콜라']));
    expect(low.axes.sugar).toBe(0);
    const high = analyzeMealItem(meal('콜라', c('콜라'), { min: 25, max: 29 }), new Set(['콜라']));
    expect(high.axes.sugar).toBe(28);
  });

  it('지방 g이 많으면 기름·지방 점수의 바닥을 올린다. 더하지 않고 큰 쪽을 쓴다', () => {
    const fatty = (fat: { min: number; max: number } | null, ings = c('파스타면', '생크림')): MealItem => ({ ...meal('크림 파스타', ings), nutrition: { ...none, fat } });
    const at = (item: MealItem) => analyzeMealItem(item, on(item));
    expect(at(fatty(null)).axes.fat).toBe(0);
    expect(at(fatty({ min: 10, max: 20 })).axes.fat).toBe(0);
    expect(at(fatty({ min: 15, max: 21 })).axes.fat).toBe(10);
    expect(at(fatty({ min: 25, max: 48 })).axes.fat).toBe(14);
    // 낱말 점수(튀김 10)보다 바닥이 크면 바닥, 더하지는 않는다.
    expect(at(fatty({ min: 25, max: 48 }, c('돼지고기', '튀김옷'))).axes.fat).toBe(14);
    const a = at(fatty({ min: 25, max: 48 }));
    expect(a.totalScore).toBe(a.axes.dairy + a.axes.sugar + a.axes.carb + a.axes.fat + (a.axes.dairy >= 15 && a.axes.sugar >= 15 ? 15 : 0));
    expect(FAT_FLOORS).toEqual([{ grams: 27, points: 14 }, { grams: 18, points: 10 }]);
  });
});
