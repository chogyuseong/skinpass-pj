/**
 * 상품 정보를 점수 엔진에 연결하는 부분. 엔진 자체는 skinLoadEngine.ts에 있다.
 *
 * - analyzeProduct는 판정 근거가 없으면 오류를 던진다. 목록 화면에서는 tryAnalyzeProduct를 쓴다.
 * - 대체품은 반드시 cleanOnly로 거른다. 사용자의 차단 설정으로 다시 채점하기 때문이다.
 */

import { AXIS_KEYS, DEFAULT_PROFILE, type AxisKey, type AxisScores, type ExtractedFoodPayload, type Product, type SkinLoadResult, type SkinProfile } from '../types/domain.ts';
import { isVerifiedMilkFree, todayInKorea } from './dairyVerdict.ts';
import { AXIS_LIMITS, InsufficientLabelDataError, analyzeFoodSkinLoad, splitIngredients, type PersonalTrigger } from './skinLoadEngine.ts';

export const toPayload = (p: Product): ExtractedFoodPayload => ({
  isFoodLabel: true,
  productName: p.name,
  brand: p.brand,
  rawIngredientsText: p.rawIngredients,
  ingredients: splitIngredients(p.rawIngredients),
  allergyStatement: p.allergyStatement,
  crossContaminationText: p.crossContaminationText,
  nutrition: { sugarGrams: p.sugarG, transFatGrams: p.transFatG, carbsGrams: p.carbsG, fiberGrams: p.fiberG },
});

export function analyzeProduct(p: Product, profile: SkinProfile, trigger: PersonalTrigger | null = null): SkinLoadResult {
  const result = analyzeFoodSkinLoad(toPayload(p), profile, trigger);
  // 포장지에서 우유를 확인했다면 엔진이 찾지 못해도 차단한다.
  return profile.strictDairyFree && p.milkOnLabel === true ? { ...result, grade: 'DAIRY_BLOCKED' } : result;
}

/** 판정 근거가 없는 상품이 섞여 있어도 목록 화면이 멈추지 않도록 null을 돌려준다. */
export function tryAnalyzeProduct(p: Product, profile: SkinProfile): SkinLoadResult | null {
  try {
    return analyzeProduct(p, profile);
  } catch (error) {
    if (error instanceof InsufficientLabelDataError) return null;
    throw error;
  }
}

/** 가장 엄격한 설정에서 차단되는지(우유 있음 검수 포함). 같은 상품의 두 정보 중 엄격한 쪽을 고를 때 쓴다. 우유 있음도 판정 근거도 없으면 false. */
export const isDairyBlocked = (p: Product): boolean =>
  // 원재료가 비어 채점할 수 없어도 사람이 확인한 우유 있음은 차단이다.
  p.milkOnLabel === true || tryAnalyzeProduct(p, { ...DEFAULT_PROFILE, strictDairyFree: true, strictCrossContamination: true })?.grade === 'DAIRY_BLOCKED';

/**
 * 적힌 내용이 얼마나 엄격하게 판정되는지. 2 유제품, 1 교차오염 문구만(설정을 켠 사용자만 차단), 0 없음.
 * 둘로만 나누면, 교차오염 문구만 있는 정보가 유제품이 적힌 정보와 같다고 여겨져 차단이 풀린다(독립 리뷰 16-4).
 */
export function dairyStrictness(p: Product): 0 | 1 | 2 {
  const blocked = (strictCrossContamination: boolean) => tryAnalyzeProduct(p, { ...DEFAULT_PROFILE, strictDairyFree: true, strictCrossContamination })?.grade === 'DAIRY_BLOCKED';
  return blocked(false) ? 2 : blocked(true) ? 1 : 0;
}

/**
 * 같은 상품의 두 정보 중 하나를 고른다. 날짜가 새로운 쪽, 같은 날이면 유제품이 있는 쪽이 이긴다.
 * 진 쪽에 '우유 있음' 검수가 있으면 이어받는다. 시드 날짜만 올려도 사람이 확인한 우유 정보가 사라지지 않게 하기 위해서다.
 * 이긴 쪽이 '우유 없음'을 두 번 확인한 최신 검수라면 그것을 따른다.
 */
export function newerProduct(server: Product, bundled: Product | undefined): Product {
  if (!bundled) return server;
  const [winner, loser] = pickNewer(server, bundled) === server ? [server, bundled] : [bundled, server];
  return loser.milkOnLabel === true && winner.milkOnLabel === null ? { ...winner, milkOnLabel: true, verifiedOn: loser.verifiedOn } : winner;
}

function pickNewer(server: Product, bundled: Product): Product {
  if (server.updatedAt > bundled.updatedAt) return server;
  if (server.updatedAt < bundled.updatedAt) return bundled;
  // 등급이 아니라 차단 여부를 비교한다. 유제품이 없어도 MODERATE일 수 있어 CLEAN과 비교하면 안 된다.
  // 판정 근거가 없는 정보는 쓰지 않는다.
  if (tryAnalyzeProduct(server, { ...DEFAULT_PROFILE, strictDairyFree: true, strictCrossContamination: true }) === null) return bundled;
  return dairyStrictness(bundled) > dairyStrictness(server) ? bundled : server;
}

export function dominantAxis(axes: AxisScores): AxisKey {
  return AXIS_KEYS.reduce((best, axis) => (axes[axis] / AXIS_LIMITS[axis] > axes[best] / AXIS_LIMITS[best] ? axis : best));
}

/**
 * 대체품도 사용자의 설정으로 다시 채점해 CLEAN인 것만 추천한다.
 * 차단 모드에서는 포장지로 우유 없음을 확인한 상품만 추천한다. 검수한 상품이 적으면 추천이 비어 있을 수 있다.
 */
export const cleanOnly = (products: readonly Product[], profile: SkinProfile, today = todayInKorea()) =>
  products.filter((p) => tryAnalyzeProduct(p, profile)?.grade === 'CLEAN' && (!profile.strictDairyFree || isVerifiedMilkFree(p, today)));

// 상품 이름으로 고르는 대체품 후보. 위에서부터 처음 맞는 줄만 쓴다.
const KEYWORD_ALTERNATIVES: readonly [RegExp, readonly string[]][] = [
  [/라면|면|파스타|국수|noodle|ramen/i, ['p-tofu-noodle', 'p-baked-egg']],
  [/커피|라떼|모카|coffee|latte/i, ['p-americano', 'p-type-almond-breeze']],
  [/우유|두유|요거트|요구르트|milk|yogurt/i, ['p-type-almond-breeze', 'p-maeil-soy']],
  [/음료|주스|쿨피스|콜라|사이다|에이드|drink|juice/i, ['p-trevi', 'p-americano']],
  [/소시지|햄|베이컨|너겟|sausage|ham/i, ['p-chicken-sausage', 'p-baked-egg']],
  [/초코|초콜릿|choco/i, ['p-dark-choco', 'p-almond']],
];
// 이름으로 고르지 못하면 부담이 가장 큰 축으로 고른다.
const AXIS_ALTERNATIVES: Record<AxisKey, readonly string[]> = {
  dairy: ['p-type-almond-breeze', 'p-maeil-soy'],
  sugar: ['p-trevi', 'p-almond'],
  carb: ['p-tofu-noodle', 'p-baked-egg'],
  fat: ['p-almond', 'p-baked-egg'],
};

/** 추천 후보의 ID만 정한다. 상품 정보는 호출하는 쪽이 최신 저장소에서 읽어 cleanOnly로 다시 거른다. */
export function suggestAlternativeIds(productName: string, result: SkinLoadResult): readonly string[] {
  if (result.grade === 'CLEAN') return [];
  return KEYWORD_ALTERNATIVES.find(([pattern]) => pattern.test(productName))?.[1] ?? AXIS_ALTERNATIVES[dominantAxis(result.axes)];
}
