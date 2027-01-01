/**
 * 앱과 서버가 함께 쓰는 타입과 검증 스키마(Zod).
 *
 * 고칠 때
 * - Product나 FranchiseMenu에 필드를 더하면 db/schema.sql, seedData.ts, scripts/seedSql.ts의 결과도 함께 바뀌어야 한다.
 *   DB 열은 snake_case, 코드는 camelCase이며 변환은 worker/repository/d1.ts와 scripts/seedSql.ts가 맡는다.
 * - SkinProfile에 필드를 더하면 client/store/useSkinPassStore.ts의 restore에도 더한다. 빠뜨리면 새로고침할 때 값이 사라진다.
 * - 서버 응답을 받는 쪽은 productSchema로 검증한다. 타입만 고치고 스키마를 빠뜨리지 않는다.
 */

import { z } from 'zod';

export type VerdictGrade = 'CLEAN' | 'MODERATE' | 'CAUTION' | 'HIGH_LOAD' | 'DAIRY_BLOCKED';
export type SkinType = 'OILY_ACNE' | 'COMBINATION' | 'DRY_SENSITIVE' | 'NORMAL';
export type SkinStatus = 'CLEAR' | 'OILY_CONGESTED' | 'INFLAMED_ACNE' | 'REDNESS';
/** 외식 메뉴의 분류. 더하면 db/schema.sql의 CHECK와 DiningExplorer.tsx의 분류 버튼도 함께 고친다. */
export const FRANCHISE_CATEGORIES = ['cafe', 'chicken', 'bunsik', 'bakery', 'burger', 'pizza', 'meal'] as const;
export type FranchiseCategory = (typeof FRANCHISE_CATEGORIES)[number];
export type AxisKey = 'dairy' | 'sugar' | 'carb' | 'fat';
export type AxisScores = Record<AxisKey, number>;
export const AXIS_KEYS: readonly AxisKey[] = ['dairy', 'sugar', 'carb', 'fat'];
/** 화면과 분석 문구에 쓰는 축 이름. 여기 한 곳에서만 정한다(전에는 화면과 분석이 다른 말을 썼다). 길이를 바꾸면 TriggerChart의 이름 칸도 확인한다. */
export const AXIS_LABEL: Record<AxisKey, string> = { dairy: '유제품', sugar: '당류', carb: '흰쌀·밀가루', fat: '기름·지방' };

export interface NutritionInfo {
  servingSizeLabel?: string | undefined;
  sugarGrams: number | null;
  transFatGrams: number | null;
  carbsGrams: number | null;
  fiberGrams: number | null;
}

export interface ExtractedFoodPayload {
  isFoodLabel: boolean;
  productName: string;
  brand?: string | undefined;
  rawIngredientsText: string;
  /** 한국 라벨에 인쇄된 순서 그대로의 원재료 목록 */
  ingredients: string[];
  allergyStatement: string;
  crossContaminationText: string;
  nutrition: NutritionInfo;
}

export interface SkinProfile {
  skinType: SkinType;
  strictDairyFree: boolean;
  strictCrossContamination: boolean;
  dailyLoadBudget: number;
}

export interface TriggerMatch {
  term: string;
  axis: AxisKey;
  tier: 'HIGH' | 'MEDIUM' | 'LOW';
  /** 알레르기·영양성분 표기에서만 확인된 경우 -1 */
  positionIndex: number;
  explanation: string;
}

export interface SkinLoadResult {
  totalScore: number;
  grade: VerdictGrade;
  axes: AxisScores;
  synergyPenalty: number;
  synergyLabel: string | null;
  hasCrossContaminationDairy: boolean;
  /** 확인되지는 않았지만 유제품일 수 있는 표기. 차단 모드에서만 쓴다. */
  dairySuspected: boolean;
  matches: TriggerMatch[];
  mitigationTips: string[];
  personalWarning: string | null;
}

export interface ConsumptionLog {
  id: string;
  name: string;
  consumedAt: string;
  axes: AxisScores;
  totalScore: number;
  /** 먹은 양(client/lib/portion.ts의 PORTIONS). 없으면 1개. axes와 totalScore는 이미 양을 곱한 값이다. */
  portion?: number;
  /** 칼로리 범위(kcal). 이미 양을 곱한 값이다. 음식 사진으로 기록한 것에만 있다(2026-12-28). */
  kcal?: { min: number; max: number };
  /**
   * 직접 기록에서 "잘 모르겠음"을 고른 기록(QA-25, 2027-01-01). axes와 totalScore는 0이지만 먹은 것이 없다는 뜻이 아니다.
   * 트리거 분석(engine/correlationEngine.ts)은 이 기록을 없는 기록처럼 빼고, 기록 목록은 점수 대신 "모름"을 보인다.
   * 이 값이 생기기 전의 기록에는 없으며, 없으면 지금까지처럼 점수대로 센다. true일 때만 적는다.
   */
  unknown?: true;
}

export interface SkinCheckin {
  id: string;
  checkedAt: string;
  status: SkinStatus;
}

export interface Product {
  id: string;
  barcode: string | null;
  name: string;
  brand: string;
  category: string;
  rawIngredients: string;
  allergyStatement: string;
  crossContaminationText: string;
  sugarG: number | null;
  transFatG: number | null;
  carbsG: number | null;
  fiberG: number | null;
  cleanAlternativeIds: string[];
  affiliateUrl: string | null;
  /** 원재료·영양 정보의 근거 수준. 사용자에게 그대로 노출한다. */
  sourceNote: string;
  /** 사람이 포장지로 확인한 우유 여부. 확인하지 않았으면 null. 판정은 engine/dairyVerdict.ts가 한다. */
  milkOnLabel: boolean | null;
  /** 확인을 마친 날짜(YYYY-MM-DD, 한국). 우유 없음은 다른 날 두 번 확인해야 값이 생긴다. */
  verifiedOn: string | null;
  updatedAt: string;
}

/** 점수가 낮아도 우유가 없다고 확인된 것은 아니므로 별도로 관리한다. */
export type DairyStatus = 'contains' | 'unverified' | 'none';

export interface FranchiseMenu {
  id: string;
  brandName: string;
  menuName: string;
  category: FranchiseCategory;
  dairyScore: number;
  sugarScore: number;
  carbScore: number;
  fatScore: number;
  totalScore: number;
  dairyStatus: DairyStatus;
  hiddenTrapNote: string | null;
  safeCustomTip: string | null;
  cleanSwapMenu: string | null;
  officialSourceNote: string;
}

export const DEFAULT_PROFILE: SkinProfile = {
  skinType: 'COMBINATION',
  strictDairyFree: false,
  strictCrossContamination: false,
  dailyLoadBudget: 100,
};

const grams = z.number().finite().nonnegative().nullable();

export const nutritionSchema = z.object({
  servingSizeLabel: z.string().max(100).optional(),
  sugarGrams: grams,
  transFatGrams: grams,
  carbsGrams: grams,
  fiberGrams: grams,
}) satisfies z.ZodType<NutritionInfo>;

export const extractedFoodSchema = z.object({
  isFoodLabel: z.boolean(),
  productName: z.string().max(200),
  brand: z.string().max(100).optional(),
  rawIngredientsText: z.string().max(6000),
  ingredients: z.array(z.string().max(1000)).max(200),
  allergyStatement: z.string().max(1000),
  crossContaminationText: z.string().max(2000),
  nutrition: nutritionSchema,
}) satisfies z.ZodType<ExtractedFoodPayload>;

const nullableText = z.string().nullable();

// 날짜는 글자 순서로 비교하므로 형식이 다르면 받지 않는다(예: 시각이 붙은 값이 같은 날의 다른 정보를 이기는 것을 막는다).
const dateText = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const productSchema = z.object({
  id: z.string(), barcode: nullableText, name: z.string(), brand: z.string(), category: z.string(),
  rawIngredients: z.string(), allergyStatement: z.string(), crossContaminationText: z.string(),
  sugarG: grams, transFatG: grams, carbsG: grams, fiberG: grams,
  cleanAlternativeIds: z.array(z.string()), affiliateUrl: nullableText, sourceNote: z.string(), updatedAt: dateText,
  // 검수 기능이 없던 서버의 응답에는 값이 없다. 확인되지 않은 것으로 읽는다.
  milkOnLabel: z.boolean().nullable().default(null), verifiedOn: dateText.nullable().default(null),
}) satisfies z.ZodType<Product>;

export const menuSchema = z.object({
  id: z.string(), brandName: z.string(), menuName: z.string(), category: z.enum(FRANCHISE_CATEGORIES),
  dairyScore: z.number().min(0).max(35), sugarScore: z.number().min(0).max(35), carbScore: z.number().min(0).max(20), fatScore: z.number().min(0).max(20),
  totalScore: z.number().min(0).max(100), dairyStatus: z.enum(['contains', 'unverified', 'none']),
  hiddenTrapNote: nullableText, safeCustomTip: nullableText, cleanSwapMenu: nullableText, officialSourceNote: z.string(),
}) satisfies z.ZodType<FranchiseMenu>;

export const skinProfileSchema = z.object({
  skinType: z.enum(['OILY_ACNE', 'COMBINATION', 'DRY_SENSITIVE', 'NORMAL']),
  strictDairyFree: z.boolean(),
  strictCrossContamination: z.boolean(),
  dailyLoadBudget: z.union([z.literal(80), z.literal(100), z.literal(120)]),
}) satisfies z.ZodType<SkinProfile>;
