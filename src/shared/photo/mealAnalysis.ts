/**
 * 사진에서 읽은 음식 하나의 점수와 유제품 판정(2026-12-28 음식 사진, 설계 4절). 모델을 바꿔도 판정은 여기서 같게 정한다.
 *
 * - 재료의 확신: certain(보임), likely(보통 들어감)는 처음부터 점수에 넣고, possible은 사용자가 눌러야 넣는다(defaultOn).
 * - 음식 이름에 유제품 말이 있는데(예: 크림 파스타) 재료에 없으면 likely 재료로 더한다(ingredientsOf).
 * - 점수는 바코드와 같은 엔진(analyzeFoodSkinLoad, 기본 프로필)이 낸다. 켠 재료를 순서대로 원재료로 넣고, 당류는 범위의 가운데 값을 쓴다.
 *   근거가 하나도 없으면(InsufficientLabelDataError) 0점이다. 화면은 이것을 "깨끗함"이라고 말하지 않는다.
 * - 유제품: 켠 재료에서 유제품 점수가 나오면 seen, 꺼진 재료(possible이거나 사용자가 끈 certain·likely)에 유제품 말이 있으면 maybe,
 *   아니면 not_seen. 사용자가 끈 우유도 maybe로 남겨, 사진에 보인 우유가 "보이지 않음"이 되지 않게 한다.
 * - 유제품인지는 엔진이 그 재료 하나에 유제품 점수를 주는지로 본다. 그래서 코코넛밀크 같은 말은 엔진과 같게 유제품이 아니다.
 * 확인할 테스트: tests/mealAnalysis.test.ts
 */

import { InsufficientLabelDataError, analyzeFoodSkinLoad } from '../engine/skinLoadEngine.ts';
import { DAIRY_GROUPS, findTerms, maskSafeTokens, normalizeText } from '../engine/dairyTaxonomy.ts';
import { DEFAULT_PROFILE, type AxisScores, type ExtractedFoodPayload } from '../types/domain.ts';
import type { Likelihood, MealIngredient, MealItem, Range } from './reading.ts';

const RANK: Record<Likelihood, number> = { certain: 0, likely: 1, possible: 2 };
const ZERO: AxisScores = { dairy: 0, sugar: 0, carb: 0, fat: 0 };

const payload = (name: string, ingredients: string[], sugarGrams: number | null): ExtractedFoodPayload => ({
  isFoodLabel: true, productName: name, rawIngredientsText: '', ingredients, allergyStatement: '', crossContaminationText: '',
  nutrition: { sugarGrams, transFatGrams: null, carbsGrams: null, fiberGrams: null },
});

function score(name: string, ingredients: string[], sugarGrams: number | null): { axes: AxisScores; totalScore: number } {
  try {
    const r = analyzeFoodSkinLoad(payload(name, ingredients, sugarGrams), DEFAULT_PROFILE);
    return { axes: r.axes, totalScore: r.totalScore };
  } catch (error) {
    if (error instanceof InsufficientLabelDataError) return { axes: { ...ZERO }, totalScore: 0 };
    throw error;
  }
}

/** 재료 하나가 유제품인지. 엔진이 그 재료만으로 유제품 점수를 주는지로 본다. */
const isDairy = (ingredient: string) => score('', [ingredient], null).axes.dairy > 0;

/**
 * 이름에만 있는 유제품 말을 likely로 더하고, 같은 이름은 확신이 높은 것 하나만 남긴다(처음 나온 자리).
 * 재료에 certain이나 likely인 유제품이 이미 있으면 더하지 않는다. "라떼"에 우유가 있는데 "라떼"를 또 더하면, 사용자가 우유를 꺼도
 * 더한 "라떼"가 켜진 채로 남아 끈 것이 듣지 않는다. 유제품이 possible뿐이면 더한다(이름이 라떼인데 우유를 "있을 수도"로만 보지 않게).
 */
export function ingredientsOf(item: MealItem): MealIngredient[] {
  const out: MealIngredient[] = [];
  for (const ing of item.ingredients) {
    const at = out.findIndex((o) => o.name === ing.name);
    if (at < 0) out.push({ ...ing });
    else if (RANK[ing.likelihood] < RANK[out[at]!.likelihood]) out[at] = { ...ing };
  }
  if (out.some((o) => o.likelihood !== 'possible' && isDairy(o.name))) return out;
  for (const { term } of findTerms(maskSafeTokens(normalizeText(item.name)), DAIRY_GROUPS)) {
    if (!out.some((o) => o.name === term)) out.push({ name: term, likelihood: 'likely' });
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
  const { axes, totalScore } = score(item.name, kept, sugar);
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
