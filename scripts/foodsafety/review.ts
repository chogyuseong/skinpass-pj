import { z } from 'zod';
import { isEan } from '../../src/shared/engine/barcode.ts';
import { analyzeProduct } from '../../src/shared/engine/productAnalysis.ts';
import { analyzeFoodSkinLoad, splitIngredients } from '../../src/shared/engine/skinLoadEngine.ts';
import { DEFAULT_PROFILE, type Product } from '../../src/shared/types/domain.ts';
import { literal } from '../seedSql.ts';

const grams = z.number().finite().nonnegative().nullable();

export const reviewItemSchema = z.object({
  barcode: z.string(), name: z.string().min(1), brand: z.string(), category: z.string(),
  /** 식품안전나라에 신고된 원재료 (참고용) */
  registeredIngredients: z.string(), registeredChangedOn: z.string(), warnings: z.array(z.string()),
  /** 아래는 사람이 포장지를 보고 채운다. */
  labelIngredients: z.string(), allergyStatement: z.string(), crossContaminationText: z.string(),
  sugarG: grams, transFatG: grams, carbsG: grams, fiberG: grams,
  milkOnLabel: z.boolean().nullable(),
  reviewedOn: z.string().nullable(),
  /** 유제품이던 상품에서 유제품이 빠졌음을 다시 확인했을 때만 true */
  confirmDairyRemoved: z.boolean(),
});
export type ReviewItem = z.infer<typeof reviewItemSchema>;

function isDate(text: string): boolean {
  const time = Date.parse(`${text}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(time) && new Date(time).toISOString().startsWith(text);
}

function dairyOf(ingredients: string, allergyStatement = '', crossContaminationText = ''): number {
  if (!ingredients.trim() && !allergyStatement.trim()) return 0;
  return analyzeFoodSkinLoad({
    isFoodLabel: true, productName: '', rawIngredientsText: ingredients, ingredients: splitIngredients(ingredients), allergyStatement, crossContaminationText,
    nutrition: { sugarGrams: null, transFatGrams: null, carbsGrams: null, fiberGrams: null },
  }, DEFAULT_PROFILE).axes.dairy;
}

function problems(item: ReviewItem, existing: Product | undefined): string[] {
  if (!isEan(item.barcode)) return ['바코드 숫자가 올바르지 않습니다.'];
  if (!isDate(item.reviewedOn ?? '')) return ['검수 날짜는 YYYY-MM-DD로 적으세요.'];
  if ([item.sugarG, item.transFatG, item.carbsG, item.fiberG].some((g) => g !== null && !(g >= 0))) return ['영양 수치가 올바르지 않습니다.'];
  if (!item.labelIngredients.trim()) return ['포장지의 원재료를 적으세요.'];
  if (item.milkOnLabel === null) return ['포장지의 우유 여부(milkOnLabel)를 적으세요.'];
  const found: string[] = [];
  const dairy = dairyOf(item.labelIngredients, item.allergyStatement, item.crossContaminationText);
  if (item.milkOnLabel && dairy === 0) found.push('우유가 있다고 적었지만 엔진이 찾지 못했습니다. 알레르기 표시에 "우유 함유"를 적으세요.');
  if (!item.milkOnLabel && dairy > 0) found.push('우유가 없다고 적었지만 라벨 내용에 유제품이 있습니다.');
  if (!item.milkOnLabel && dairyOf(item.registeredIngredients) > 0) found.push('우유가 없다고 적었지만 신고 원재료에 유제품이 있습니다.');
  if (existing) {
    if (item.reviewedOn! < existing.updatedAt) found.push(`앱에 내장된 정보(${existing.updatedAt})보다 오래된 검수입니다.`);
    if (dairy === 0 && analyzeProduct(existing, DEFAULT_PROFILE).axes.dairy > 0 && !item.confirmDairyRemoved) {
      found.push('유제품이던 상품입니다. 다시 확인한 뒤 confirmDairyRemoved를 true로 바꾸세요.');
    }
  }
  return found;
}

/** 검수가 끝난 항목만 SQL로 만든다. 하나라도 문제가 있으면 아무것도 만들지 않는다. */
export function buildUpdateSql(items: readonly ReviewItem[], existing: readonly Product[]): { sql: string; errors: string[]; skipped: string[] } {
  const skipped = items.filter((i) => i.reviewedOn === null).map((i) => i.barcode);
  const reviewed = items.filter((i) => i.reviewedOn !== null);
  const errors = reviewed.flatMap((item) => problems(item, existing.find((p) => p.barcode === item.barcode)).map((m) => `${item.barcode} ${item.name}: ${m}`));
  const codes = reviewed.map((i) => i.barcode);
  for (const code of new Set(codes.filter((c, i) => codes.indexOf(c) !== i))) errors.push(`${code}: 중복된 바코드입니다.`);
  if (errors.length > 0) return { sql: '', errors, skipped };
  const statements = reviewed.map((item) => {
    const old = existing.find((p) => p.barcode === item.barcode);
    const row: Record<string, unknown> = {
      id: old?.id ?? `b-${item.barcode}`, barcode: item.barcode, name: old?.name ?? item.name, brand: old?.brand ?? item.brand, category: old?.category ?? item.category,
      raw_ingredients: item.labelIngredients, allergy_statement: item.allergyStatement, cross_contamination_text: item.crossContaminationText,
      sugar_g: item.sugarG, trans_fat_g: item.transFatG, carbs_g: item.carbsG, fiber_g: item.fiberG,
      clean_alternative_ids: old?.cleanAlternativeIds ?? [], affiliate_url: old?.affiliateUrl ?? null,
      source_note: `${item.reviewedOn}에 포장지 표기를 확인했습니다. 제조 시기에 따라 다를 수 있으니 포장지를 확인하세요.`,
      updated_at: item.reviewedOn,
    };
    const keys = Object.keys(row);
    const updates = keys.filter((k) => k !== 'id').map((k) => `${k} = excluded.${k}`).join(', ');
    return `INSERT INTO products (${keys.join(', ')}) VALUES (${keys.map((k) => literal(row[k])).join(', ')}) ON CONFLICT (id) DO UPDATE SET ${updates};`;
  });
  return { sql: statements.length > 0 ? `${statements.join('\n')}\n` : '', errors, skipped };
}
