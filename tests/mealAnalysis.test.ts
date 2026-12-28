// 사진에서 읽은 음식 하나의 점수와 유제품 판정(2026-12-28 음식 사진). 모델은 이름과 재료만 말하고 판정은 이 함수가 한다.
// 함께 볼 코드: src/shared/photo/mealAnalysis.ts
import { describe, expect, it } from 'vitest';
import { analyzeMealItem, defaultOn, ingredientsOf, scaleRange, sumRanges } from '../src/shared/photo/mealAnalysis.ts';
import type { Likelihood, MealItem } from '../src/shared/photo/reading.ts';

const none = { kcal: null, carbs: null, protein: null, fat: null, sugar: null };
const meal = (name: string, ings: [string, Likelihood][], sugar: { min: number; max: number } | null = null): MealItem => ({
  name, confidence: 'high', portion: null, nutrition: { ...none, sugar }, ingredients: ings.map(([n, likelihood]) => ({ name: n, likelihood })),
});
const on = (item: MealItem) => new Set(defaultOn(item));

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
