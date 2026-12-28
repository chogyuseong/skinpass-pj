/**
 * 음식 사진 모델의 답(2026-12-28 음식 사진, 결정 docs/decisions/0006). 서버와 앱이 함께 쓴다.
 *
 * - 모델에게 주는 형식(rawPhotoSchema)은 한 겹짜리 객체다. 갈래(union)를 받지 못하는 모델이 있어서다.
 *   서버는 parsePhotoReading으로 모델의 답을 앱의 형식(PhotoReading, 갈래)으로 바꾸고, 앱은 photoReadingSchema로 다시 검증한다.
 * - 모델은 이름, 재료와 확신, 영양 범위만 말한다. 피하는 것과 점수는 앱 코드(mealAnalysis.ts, engine/avoids.ts)가 정한다.
 * - 음식 항목은 하나씩 따로 검증한다. 잘못된 항목은 그 항목만 버리고 skipped에 센다. 말없이 버리면
 *   유제품이 든 음식이 빠진 것을 사용자가 모른다. 화면은 "읽지 못한 음식이 N개 있습니다"를 보인다.
 * - 영양 범위 하나가 잘못되면(음수, min > max, 유한하지 않음, 너무 큼) 항목은 살리고 그 값만 null로 둔다.
 * - 모르는 확신은 low, 모르는 likelihood는 possible로 본다. 점수에 넣지 않는 쪽이지만 화면에는 "들어 있을 수도 있습니다"로 남는다.
 * 확인할 테스트: tests/photoReading.test.ts
 */

import { z } from 'zod';
import { extractedFoodSchema, type ExtractedFoodPayload } from '../types/domain.ts';

export interface Range { min: number; max: number }
export type Confidence = 'high' | 'medium' | 'low';
/** certain: 사진에 보임. likely: 보통 들어감. possible: 들어 있을 수도 있음. 앞의 둘만 처음에 점수에 넣는다. */
export type Likelihood = 'certain' | 'likely' | 'possible';
export interface MealIngredient { name: string; likelihood: Likelihood }
export const NUTRIENTS = ['kcal', 'carbs', 'protein', 'fat', 'sugar'] as const;
export type Nutrient = (typeof NUTRIENTS)[number];
export interface MealItem {
  name: string;
  confidence: Confidence;
  /** 모델이 본 양(예: "1그릇"). 글로만 보인다. */
  portion: string | null;
  /** 보이는 양 전체의 범위. kcal은 kcal, 나머지는 g. 모르면 null. */
  nutrition: Record<Nutrient, Range | null>;
  ingredients: MealIngredient[];
}
export type PhotoReading =
  | { kind: 'meal'; items: MealItem[]; skipped: number }
  | { kind: 'label'; label: ExtractedFoodPayload }
  | { kind: 'none'; reason: 'not_food' | 'unclear' };

export const MAX_ITEMS = 8;
const NAME_MAX = 60;
const INGREDIENT_MAX = 30;
const INGREDIENT_NAME_MAX = 40;
const PORTION_MAX = 40;
const KCAL_MAX = 5000;
const GRAMS_MAX = 500;
const CONFIDENCES = ['high', 'medium', 'low'] as const;
const LIKELIHOODS = ['certain', 'likely', 'possible'] as const;
const KINDS = ['meal', 'label', 'not_food', 'unclear'] as const;

// ── 모델에게 주는 형식 ──
// 설명(describe)은 JSON Schema의 description으로 모델에게 간다. 지시문(worker/photo/instruction.ts)과 뜻을 맞춘다.
const rawRange = z.object({ min: z.number(), max: z.number() }).nullable();
const rawItem = z.object({
  name: z.string().describe('Korean food name'),
  confidence: z.enum(CONFIDENCES),
  portion: z.string().nullable().describe('visible amount, e.g. "1그릇"'),
  nutrition: z.object(Object.fromEntries(NUTRIENTS.map((n) => [n, rawRange])) as Record<Nutrient, typeof rawRange>)
    .describe('range for the whole visible amount; kcal in kcal, others in grams; null when unknown'),
  ingredients: z.array(z.object({ name: z.string().describe('Korean ingredient word as on food labels'), likelihood: z.enum(LIKELIHOODS) })),
});
const rawLabel = z.object({
  isFoodLabel: z.boolean(),
  productName: z.string(),
  brand: z.string().nullable(),
  rawIngredientsText: z.string(),
  ingredients: z.array(z.string()),
  allergyStatement: z.string(),
  crossContaminationText: z.string(),
  nutrition: z.object({
    servingSizeLabel: z.string().nullable(),
    sugarGrams: z.number().nullable(), transFatGrams: z.number().nullable(), carbsGrams: z.number().nullable(), fiberGrams: z.number().nullable(),
  }),
});
export const rawPhotoSchema = z.object({
  kind: z.enum(KINDS),
  items: z.array(rawItem).describe('foods when kind is meal, otherwise empty'),
  label: rawLabel.nullable().describe('printed label text when kind is label, otherwise null'),
});

// ── 앱의 형식 ──
const rangeSchema = z.object({ min: z.number().finite().nonnegative(), max: z.number().finite().nonnegative() }).refine((r) => r.min <= r.max);
const mealItemSchema = z.object({
  name: z.string().min(1).max(NAME_MAX),
  confidence: z.enum(CONFIDENCES),
  portion: z.string().max(PORTION_MAX).nullable(),
  nutrition: z.object(Object.fromEntries(NUTRIENTS.map((n) => [n, rangeSchema.nullable()])) as Record<Nutrient, z.ZodNullable<typeof rangeSchema>>),
  ingredients: z.array(z.object({ name: z.string().min(1).max(INGREDIENT_NAME_MAX), likelihood: z.enum(LIKELIHOODS) })).min(1).max(INGREDIENT_MAX),
}) satisfies z.ZodType<MealItem>;
export const photoReadingSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('meal'), items: z.array(mealItemSchema).min(1).max(MAX_ITEMS), skipped: z.number().int().nonnegative() }),
  z.object({ kind: z.literal('label'), label: extractedFoodSchema }),
  z.object({ kind: z.literal('none'), reason: z.enum(['not_food', 'unclear']) }),
]) satisfies z.ZodType<PhotoReading>;

// ── 모델의 답 → 앱의 형식 ──
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown, max: number): string | null => {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t.length >= 1 && t.length <= max ? t : null;
};
const oneOf = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed as readonly unknown[]).includes(v) ? (v as T) : fallback;

function readRange(v: unknown, limit: number): Range | null {
  if (!isRecord(v)) return null;
  const { min, max } = v;
  if (typeof min !== 'number' || typeof max !== 'number' || !Number.isFinite(min) || !Number.isFinite(max)) return null;
  return min >= 0 && min <= max && max <= limit ? { min, max } : null;
}

/** 항목 하나. 이름이나 재료가 잘못되었으면 null(부르는 쪽이 skipped에 센다). */
function readItem(v: unknown): MealItem | null {
  if (!isRecord(v)) return null;
  const name = text(v.name, NAME_MAX);
  if (!name || !Array.isArray(v.ingredients) || v.ingredients.length < 1 || v.ingredients.length > INGREDIENT_MAX) return null;
  const ingredients: MealIngredient[] = [];
  for (const ing of v.ingredients) {
    const ingName = isRecord(ing) ? text(ing.name, INGREDIENT_NAME_MAX) : null;
    if (!ingName) return null;
    ingredients.push({ name: ingName, likelihood: oneOf(ing.likelihood, LIKELIHOODS, 'possible') });
  }
  const n = isRecord(v.nutrition) ? v.nutrition : {};
  const nutrition = Object.fromEntries(NUTRIENTS.map((k) => [k, readRange(n[k], k === 'kcal' ? KCAL_MAX : GRAMS_MAX)])) as Record<Nutrient, Range | null>;
  return { name, confidence: oneOf(v.confidence, CONFIDENCES, 'low'), portion: text(v.portion, PORTION_MAX), nutrition, ingredients };
}

function readLabel(v: unknown): ExtractedFoodPayload | null {
  if (!isRecord(v)) return null;
  // 모델에게는 brand와 servingSizeLabel을 null로 받는다(선택 항목을 다루지 못하는 모델이 있다). 앱의 형식에서는 빠진 값이다.
  const nutrition = isRecord(v.nutrition) ? { ...v.nutrition, servingSizeLabel: v.nutrition.servingSizeLabel ?? undefined } : v.nutrition;
  const parsed = extractedFoodSchema.safeParse({ ...v, brand: v.brand ?? undefined, nutrition });
  return parsed.success && parsed.data.isFoodLabel ? parsed.data : null;
}

const UNCLEAR: PhotoReading = { kind: 'none', reason: 'unclear' };

/** 서버: 모델의 답을 앱의 형식으로 바꾼다. 객체가 아니거나 kind를 모르면 null(서버는 502로 답한다). */
export function parsePhotoReading(raw: unknown): PhotoReading | null {
  if (!isRecord(raw) || !(KINDS as readonly unknown[]).includes(raw.kind)) return null;
  switch (raw.kind as (typeof KINDS)[number]) {
    case 'not_food': return { kind: 'none', reason: 'not_food' };
    case 'unclear': return UNCLEAR;
    case 'label': {
      const label = readLabel(raw.label);
      return label ? { kind: 'label', label } : UNCLEAR;
    }
    case 'meal': {
      const list = Array.isArray(raw.items) ? raw.items : [];
      const items: MealItem[] = [];
      let skipped = 0;
      for (const v of list) {
        const item = readItem(v);
        if (item && items.length < MAX_ITEMS) items.push(item);
        else skipped += 1;
      }
      return items.length > 0 ? { kind: 'meal', items, skipped } : UNCLEAR;
    }
  }
}
