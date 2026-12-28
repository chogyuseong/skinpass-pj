/**
 * 사진에서 읽은 음식 하나의 점수와 유제품 판정(2026-12-28 음식 사진, 설계 4절). 모델을 바꿔도 판정은 여기서 같게 정한다.
 *
 * - 재료의 확신: certain(보임), likely(보통 들어감)는 처음부터 점수에 넣고, possible은 사용자가 눌러야 넣는다(defaultOn).
 * - 음식 이름에 유제품 말이 있는데(예: 크림 파스타) 재료에 없으면 likely 재료로 더한다(ingredientsOf).
 * - 점수는 바코드와 같은 엔진(analyzeFoodSkinLoad, 기본 프로필)이 낸다. 켠 재료를 순서대로 원재료로 넣고, 당류는 범위의 가운데 값을 쓴다.
 *   엔진은 포장지 용어만 알아서, 채점할 때만 재료마다 부엌 말을 옮긴 말(kitchenWords.ts)을 그 재료 뒤의 괄호에 붙인다: "공기밥(쌀)".
 *   같은 자리에 붙여 재료의 순서(앞 3개면 점수가 높다)가 밀리지 않는다. 괄호로 떼어 붙여 normalizeText가 앞 글자와 이어 다른 말로 읽지 않는다.
 *   유제품 판정(axes.dairy, seen·maybe)은 이 층과 상관없다. 붙이는 말에 유제품 말이 없고, isDairy는 원래 이름만 본다.
 * - 기름·지방: 모델이 말한 지방 g(범위의 가운데)이 많으면 낱말 점수보다 높게 잡는다(FAT_FLOORS). 더하지 않고 큰 쪽을 쓴다.
 *   근거가 하나도 없으면(InsufficientLabelDataError) 0점이다. 화면은 이것을 "깨끗함"이라고 말하지 않는다.
 * - 유제품: 켠 재료에서 유제품 점수가 나오면 seen, 꺼진 재료(possible이거나 사용자가 끈 certain·likely)에 유제품 말이 있으면 maybe,
 *   아니면 not_seen. 사용자가 끈 우유도 maybe로 남겨, 사진에 보인 우유가 "보이지 않음"이 되지 않게 한다.
 * - 유제품인지는 엔진이 그 재료 하나에 유제품 점수를 주는지로 본다. 그래서 코코넛밀크 같은 말은 엔진과 같게 유제품이 아니다.
 * 확인할 테스트: tests/mealAnalysis.test.ts
 */

import { InsufficientLabelDataError, analyzeFoodSkinLoad } from '../engine/skinLoadEngine.ts';
import { DAIRY_GROUPS, findTerms, maskSafeTokens, normalizeText } from '../engine/dairyTaxonomy.ts';
import { DEFAULT_PROFILE, type AxisScores, type ExtractedFoodPayload } from '../types/domain.ts';
import { AXIS_LIMITS } from '../engine/skinLoadEngine.ts';
import { kitchenTerms } from './kitchenWords.ts';
import type { Likelihood, MealIngredient, MealItem, Range } from './reading.ts';

const RANK: Record<Likelihood, number> = { certain: 0, likely: 1, possible: 2 };
const ZERO: AxisScores = { dairy: 0, sugar: 0, carb: 0, fat: 0 };

const payload = (name: string, ingredients: string[], sugarGrams: number | null): ExtractedFoodPayload => ({
  isFoodLabel: true, productName: name, rawIngredientsText: '', ingredients, allergyStatement: '', crossContaminationText: '',
  nutrition: { sugarGrams, transFatGrams: null, carbsGrams: null, fiberGrams: null },
});

/**
 * 지방 g에 따른 기름·지방 점수의 바닥. 근거: 1일 영양성분 기준치의 지방 54g(식품등의 표시기준).
 * 그 절반(27g) 이상이면 14점, 한 끼 몫(3분의 1, 18g) 이상이면 10점. 낱말 점수와 비교해 큰 쪽을 쓰고 상한(AXIS_LIMITS.fat, 20)에서 자른다.
 */
export const FAT_FLOORS: readonly { grams: number; points: number }[] = [{ grams: 27, points: 14 }, { grams: 18, points: 10 }];
const fatFloor = (grams: number | null) => (grams === null ? 0 : FAT_FLOORS.find((f) => grams >= f.grams)?.points ?? 0);

/** 채점기에 넘기는 재료 글. 부엌 말을 옮긴 말이 있으면 괄호에 붙인다. */
export const forEngine = (ingredient: string) => {
  const terms = kitchenTerms(ingredient);
  return terms.length > 0 ? `${ingredient}(${terms.join(', ')})` : ingredient;
};

function score(name: string, ingredients: string[], sugarGrams: number | null, fatGrams: number | null = null): { axes: AxisScores; totalScore: number } {
  const base = engineScore(name, ingredients.map(forEngine), sugarGrams);
  const fat = Math.min(AXIS_LIMITS.fat, Math.max(base.axes.fat, fatFloor(fatGrams)));
  // 시너지는 유제품과 당에서만 오므로, 지방이 오른 만큼만 더하고 100에서 자른다.
  return { axes: { ...base.axes, fat }, totalScore: Math.min(100, base.totalScore + fat - base.axes.fat) };
}

function engineScore(name: string, ingredients: string[], sugarGrams: number | null): { axes: AxisScores; totalScore: number } {
  try {
    const r = analyzeFoodSkinLoad(payload(name, ingredients, sugarGrams), DEFAULT_PROFILE);
    return { axes: r.axes, totalScore: r.totalScore };
  } catch (error) {
    if (error instanceof InsufficientLabelDataError) return { axes: { ...ZERO }, totalScore: 0 };
    throw error;
  }
}

/** 재료 하나가 유제품인지. 엔진이 그 재료만으로 유제품 점수를 주는지로 본다. */
const isDairy = (ingredient: string) => engineScore('', [ingredient], null).axes.dairy > 0;

/** 우유 대신 넣는 식물성 음료. 이름의 "라떼"만으로 우유가 들었다고 보지 않기 위해서다. */
const PLANT_MILK = /두유|소이|오트|귀리|아몬드(?:밀크|브리즈|음료)|코코넛밀크/;

/**
 * 이름에만 있는 유제품 말을 likely로 더하고, 같은 이름은 확신이 높은 것 하나만 남긴다(처음 나온 자리).
 * 재료에 certain이나 likely인 유제품이 이미 있으면 더하지 않는다. "라떼"에 우유가 있는데 "라떼"를 또 더하면, 사용자가 우유를 꺼도
 * 더한 "라떼"가 켜진 채로 남아 끈 것이 듣지 않는다. 유제품이 possible뿐이면 더한다(이름이 라떼인데 우유를 "있을 수도"로만 보지 않게).
 * 두유라떼처럼 이름이나 재료에 식물성 음료가 있으면 "라떼"만 possible로 더한다. 빼지는 않는다(우유를 섞었을 수 있어 "있을 수도"로 알린다).
 */
export function ingredientsOf(item: MealItem): MealIngredient[] {
  const out: MealIngredient[] = [];
  for (const ing of item.ingredients) {
    const at = out.findIndex((o) => o.name === ing.name);
    if (at < 0) out.push({ ...ing });
    else if (RANK[ing.likelihood] < RANK[out[at]!.likelihood]) out[at] = { ...ing };
  }
  if (out.some((o) => o.likelihood !== 'possible' && isDairy(o.name))) return out;
  const plant = PLANT_MILK.test([item.name, ...out.map((o) => o.name)].join('\n').replace(/[^\S\n]+/g, ''));
  for (const { term } of findTerms(maskSafeTokens(normalizeText(item.name)), DAIRY_GROUPS)) {
    if (!out.some((o) => o.name === term)) out.push({ name: term, likelihood: plant && term.endsWith('라떼') ? 'possible' : 'likely' });
  }
  return out;
}

/** 처음에 켜 두는 재료(certain, likely)의 이름. */
export function defaultOn(item: MealItem): string[] {
  return ingredientsOf(item).filter((i) => i.likelihood !== 'possible').map((i) => i.name);
}

export interface MealAnalysis {
  axes: AxisScores;
  totalScore: number;
  dairy: 'seen' | 'maybe' | 'not_seen';
  /** 판정의 근거가 된 재료 이름. seen이면 켠 유제품 재료, maybe면 꺼진 유제품 재료. */
  dairyNames: string[];
}

export function analyzeMealItem(item: MealItem, on: ReadonlySet<string>): MealAnalysis {
  const all = ingredientsOf(item);
  const kept = all.filter((i) => on.has(i.name)).map((i) => i.name);
  const left = all.filter((i) => !on.has(i.name)).map((i) => i.name);
  const sugar = item.nutrition.sugar ? (item.nutrition.sugar.min + item.nutrition.sugar.max) / 2 : null;
  const fatMid = item.nutrition.fat ? (item.nutrition.fat.min + item.nutrition.fat.max) / 2 : null;
  const { axes, totalScore } = score(item.name, kept, sugar, fatMid);
  const seen = kept.filter(isDairy);
  // 재료를 함께 채점한 점수가 0이어도 켠 유제품 재료가 있으면 seen이다. 놓치는 쪽으로 기울지 않게 한다.
  if (axes.dairy > 0 || seen.length > 0) return { axes, totalScore, dairy: 'seen', dairyNames: seen };
  const maybe = left.filter(isDairy);
  return { axes, totalScore, dairy: maybe.length > 0 ? 'maybe' : 'not_seen', dairyNames: maybe };
}

/** 양(portion, 1이 한 번)을 곱한다. */
export function scaleRange(r: Range | null, portion: number): Range | null {
  return r ? { min: r.min * portion, max: r.max * portion } : null;
}

/** 범위를 더한다. 모르는 값(null)은 빼고 몇 개였는지 missing에 센다. 하나도 없으면 total은 null. */
export function sumRanges(ranges: readonly (Range | null)[]): { total: Range | null; missing: number } {
  const known = ranges.filter((r): r is Range => r !== null);
  const total = known.length === 0 ? null : known.reduce((a, r) => ({ min: a.min + r.min, max: a.max + r.max }), { min: 0, max: 0 });
  return { total, missing: ranges.length - known.length };
}
