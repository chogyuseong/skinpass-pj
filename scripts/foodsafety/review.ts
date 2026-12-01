/**
 * 사람이 검수한 상품을 확인하고 SQL로 만든다. 잘못된 우유 정보가 앱에 들어가는 것을 막는 마지막 문이다.
 *
 * 검사를 추가하려면 problems에 넣고 tests/foodsafety.test.ts에 거절되는 예를 더한다. 검사를 느슨하게 바꾸지 않는다.
 */

import { z } from 'zod';
import { isEan } from '../../src/shared/engine/barcode.ts';
import { analyzeProduct } from '../../src/shared/engine/productAnalysis.ts';
import { analyzeFoodSkinLoad, splitIngredients } from '../../src/shared/engine/skinLoadEngine.ts';
import { DEFAULT_PROFILE, type Product } from '../../src/shared/types/domain.ts';
import { guardMilkBarcode, literal, mergeDuplicate } from '../seedSql.ts';

const grams = z.number().finite().nonnegative().nullable();

/** 우유 없음을 처음 확인했을 때 적은 내용. 다른 날 다시 적은 내용과 비교한다. */
const firstCheckSchema = z.object({ on: z.string(), labelIngredients: z.string(), allergyStatement: z.string(), crossContaminationText: z.string(), milkOnLabel: z.boolean().nullable() });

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
  firstCheck: firstCheckSchema.nullable().default(null),
});
export type ReviewItem = z.infer<typeof reviewItemSchema>;

function isDate(text: string): boolean {
  const time = Date.parse(`${text}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(time) && new Date(time).toISOString().startsWith(text);
}

/** 유제품이 있거나 의심되면 양수. 차단 모드와 같은 기준으로 본다. */
function dairyOf(ingredients: string, allergyStatement = '', crossContaminationText = ''): number {
  if (!ingredients.trim() && !allergyStatement.trim()) return 0;
  const result = analyzeFoodSkinLoad({
    isFoodLabel: true, productName: '', rawIngredientsText: ingredients, ingredients: splitIngredients(ingredients), allergyStatement, crossContaminationText,
    nutrition: { sugarGrams: 0, transFatGrams: null, carbsGrams: null, fiberGrams: null },
  }, DEFAULT_PROFILE);
  return Math.max(result.axes.dairy, result.dairySuspected ? 1 : 0);
}

type Entry = Pick<ReviewItem, 'labelIngredients' | 'allergyStatement' | 'crossContaminationText' | 'milkOnLabel'>;

// 띄어쓰기와 전각·반각 차이만 무시한다. 숫자와 기호는 함량이나 구성의 차이일 수 있어 그대로 비교한다.
const normalizeEntry = (text: string) => text.normalize('NFKC').toLowerCase().replace(/\s+/g, '');

/** 두 번 적은 내용의 다른 점. 처음 적은 값을 드러내지 않도록 위치와 항목 이름만 알려준다. */
export function entryDifferences(first: Entry, second: Entry): string[] {
  const found: string[] = [];
  const [a, b] = [first, second].map((e) => splitIngredients(e.labelIngredients.normalize('NFKC')).map(normalizeEntry)) as [string[], string[]];
  for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) found.push(`${i + 1}번째 원재료`);
  if (normalizeEntry(first.allergyStatement) !== normalizeEntry(second.allergyStatement)) found.push('알레르기 표시');
  if (normalizeEntry(first.crossContaminationText) !== normalizeEntry(second.crossContaminationText)) found.push('같은 제조시설 안내');
  if (first.milkOnLabel !== second.milkOnLabel) found.push('우유 여부');
  return found;
}

/** 첫 번째 확인만 마치고 두 번째를 기다리는 상태인지 */
export const awaitsSecondCheck = (item: ReviewItem) => item.firstCheck !== null && (item.reviewedOn === null || item.reviewedOn === item.firstCheck.on);

/** 다른 날 두 번 확인해 우유 없음이 확정됐는지. 파일을 직접 고쳤을 수 있으므로 SQL을 만들 때 다시 계산한다. */
const isDoubleChecked = (item: ReviewItem) =>
  item.milkOnLabel === false && item.firstCheck !== null && item.reviewedOn !== null &&
  item.firstCheck.on < item.reviewedOn && entryDifferences(item.firstCheck, item).length === 0;

/** 어느 시간대에서든 오늘일 수 있는 가장 늦은 날짜 */
const latestDateOnEarth = () => new Date(Date.now() + 14 * 3_600_000).toISOString().slice(0, 10);
// 원재료 자리에 적힌 임시 문구. 실제 원재료로 보지 않는다.
const PLACEHOLDER = /확인\s*(?:필요|중|요망)|모름|미상|추후|미확인|참조|없음|tbd|unknown/i;
const HEADING = /원재료명?(?:\s*및\s*함량)?|[:\s]/g;

function problems(item: ReviewItem, existing: Product | undefined, today: string): string[] {
  if (!isEan(item.barcode)) return ['바코드 숫자가 올바르지 않습니다.'];
  if (!isDate(item.reviewedOn ?? '')) return ['검수 날짜는 YYYY-MM-DD로 적으세요.'];
  if ([item.sugarG, item.transFatG, item.carbsG, item.fiberG].some((g) => g !== null && !(g >= 0))) return ['영양 수치가 올바르지 않습니다.'];
  if (item.reviewedOn! > today) return ['미래 날짜로 검수할 수 없습니다.'];
  if (!item.labelIngredients.replace(HEADING, '') || PLACEHOLDER.test(item.labelIngredients)) return ['포장지의 원재료를 적으세요.'];
  if (item.milkOnLabel === null) return ['포장지의 우유 여부(milkOnLabel)를 적으세요.'];
  const found: string[] = [];
  const dairy = dairyOf(item.labelIngredients, item.allergyStatement, item.crossContaminationText);
  if (item.milkOnLabel && dairy <= 1) found.push('우유가 있다고 적었지만 엔진이 찾지 못했습니다. 알레르기 표시에 "우유 함유"를 적으세요.');
  if (!item.milkOnLabel && dairy > 0) found.push('우유가 없다고 적었지만 라벨 내용에 유제품이 있습니다.');
  if (!item.milkOnLabel && dairyOf(item.registeredIngredients) > 0) found.push('우유가 없다고 적었지만 신고 원재료에 유제품이 있습니다.');
  if (item.firstCheck) {
    const { on } = item.firstCheck;
    const consistent = isDate(on) && on <= item.reviewedOn! && item.milkOnLabel === false && entryDifferences(item.firstCheck, item).length === 0;
    if (!consistent) found.push('두 번의 확인 내용이나 날짜가 맞지 않습니다. 처음부터 다시 확인하세요.');
  }
  if (existing) {
    if (item.reviewedOn! < existing.updatedAt) found.push(`앱에 내장된 정보(${existing.updatedAt})보다 오래된 검수입니다.`);
    if (dairy === 0 && analyzeProduct(existing, DEFAULT_PROFILE).axes.dairy > 0 && !item.confirmDairyRemoved) {
      found.push('유제품이던 상품입니다. 다시 확인한 뒤 confirmDairyRemoved를 true로 바꾸세요.');
    }
  }
  return found;
}

/**
 * 지금 '우유 없음'을 확정하지 못한 상품은, 예전에 적용한 '우유 없음' 검수를 거둔다(같은 날 다시 확인하는 경우도 포함).
 * '우유 있음'(1)은 건드리지 않는다. 이 컴퓨터의 검수 목록에 없는 상품에는 아무 일도 하지 않는다.
 */
const retract = (barcode: string) => `UPDATE products SET milk_on_label = NULL, verified_on = NULL WHERE barcode = ${literal(barcode)} AND milk_on_label = 0;`;

/** 검수가 끝난 항목을 SQL로 만든다(임시 저장한 항목은 예전 '우유 없음' 검수만 거둔다). 하나라도 문제가 있으면 아무것도 만들지 않는다. */
/**
 * 돌려주는 값
 *   sql      : D1에 적용할 본문
 *   checkSql : 본문을 적용한 '뒤에' 실행하는 조회. 반영되지 않은 '우유 있음' 검수의 바코드를 보여 준다(비어 있으면 정상).
 *              본문에 넣지 않는 이유: 본문 안에서 오류를 내면 원격 D1이 파일 전체를 되돌려,
 *              한 상품 때문에 같은 파일의 다른 검수와 '우유 없음' 철회까지 적용되지 않는다.
 */
export function buildUpdateSql(items: readonly ReviewItem[], existing: readonly Product[], today = latestDateOnEarth()): { sql: string; checkSql: string; errors: string[]; skipped: string[]; warnings: string[] } {
  const skipped = items.filter((i) => i.reviewedOn === null).map((i) => i.barcode);
  const reviewed = items.filter((i) => i.reviewedOn !== null);
  const errors = reviewed.flatMap((item) => problems(item, existing.find((p) => p.barcode === item.barcode), today).map((m) => `${item.barcode} ${item.name}: ${m}`));
  const codes = reviewed.map((i) => i.barcode);
  for (const code of new Set(codes.filter((c, i) => codes.indexOf(c) !== i))) errors.push(`${code}: 중복된 바코드입니다.`);
  if (errors.length > 0) return { sql: '', checkSql: '', errors, skipped, warnings: [] };
  // 반영되지 않을 수 있는 항목을 알린다. SQL은 그대로 만들지만 적용해도 D1이 바뀌지 않는 경우다(아래 guard 참고).
  const warnings: string[] = [];
  const checks: string[] = [];
  const statements = reviewed.map((item) => {
    const old = existing.find((p) => p.barcode === item.barcode);
    const row: Record<string, unknown> = {
      id: old?.id ?? `b-${item.barcode}`, barcode: item.barcode, name: old?.name ?? item.name, brand: old?.brand ?? item.brand, category: old?.category ?? item.category,
      raw_ingredients: item.labelIngredients, allergy_statement: item.allergyStatement, cross_contamination_text: item.crossContaminationText,
      sugar_g: item.sugarG, trans_fat_g: item.transFatG, carbs_g: item.carbsG, fiber_g: item.fiberG,
      clean_alternative_ids: old?.cleanAlternativeIds ?? [], affiliate_url: old?.affiliateUrl ?? null,
      source_note: `${item.reviewedOn}에 포장지 표기를 확인했습니다. 제조 시기에 따라 다를 수 있으니 포장지를 확인하세요.`,
      // 우유 있음은 한 번, 없음은 다른 날 두 번 확인해야 값이 생긴다. 그 전에는 '확인되지 않음'이다.
      milk_on_label: item.milkOnLabel ? true : isDoubleChecked(item) ? false : null,
      verified_on: item.milkOnLabel || isDoubleChecked(item) ? item.reviewedOn : null,
      updated_at: item.reviewedOn,
    };
    const keys = Object.keys(row);
    const updates = keys.filter((k) => k !== 'id').map((k) => `${k} = excluded.${k}`).join(', ');
    // 오래된 검수가 새 검수를 덮지 않게 하고, 같은 날짜에는 우유가 있거나 다시 확인한 경우만 바꾼다.
    // 확인했던 '우유 있음'은 확인란을 체크하고 다른 날 두 번 확인한 '우유 없음'만 바꿀 수 있다. 첫 번째 확인만으로는 바꾸지 못한다.
    const keepMilk = item.milkOnLabel || (item.confirmDairyRemoved && isDoubleChecked(item)) ? '' : ' AND products.milk_on_label IS NOT 1';
    // 날짜가 더 새로워야 바꾼다. 같은 날짜에는 '우유 있음'만 덮을 수 있다(예전 파일을 다시 적용해도 되돌린 검수가 살아나지 않는다).
    // 단, 되돌리는 문장(retract)은 날짜를 보지 않는다. 예전 파일의 임시 저장이 더 새로운 '우유 없음'을 거둘 수 있지만 안전한 방향이다.
    const guard = `WHERE excluded.updated_at ${item.milkOnLabel ? '>=' : '>'} products.updated_at${keepMilk}`;
    // 날짜가 같으면 '우유 없음'은 덮지 못한다. 내장 상품과 같은 날 끝낸 검수는 적용해도 아무 일도 일어나지 않으므로 미리 알린다.
    if (row.milk_on_label === false && old && item.reviewedOn! <= old.updatedAt) {
      warnings.push(`${item.barcode} ${item.name}: 등록된 정보의 날짜(${old.updatedAt})와 같거나 더 오래된 검수라 반영되지 않을 수 있습니다. 적용한 뒤 값을 확인하고, 그대로라면 다른 날 다시 확인하세요.`);
    }
    // 내장 상품이면 그 ID가 기준이므로 D1의 행도 그 ID로 맞춘다. 시드에 없는 상품의 임시 ID(b-바코드)로는 기존 행의 ID를 바꾸지 않는다.
    const upsert = `${mergeDuplicate(String(row.id), item.barcode, old !== undefined)}\n${keepMilk === '' ? `${guardMilkBarcode(String(row.id), item.barcode, item.reviewedOn!, item.milkOnLabel === true)}\n` : ''}INSERT INTO products (${keys.join(', ')}) VALUES (${keys.map((k) => literal(row[k])).join(', ')}) ON CONFLICT (id) DO UPDATE SET ${updates} ${guard} ON CONFLICT (barcode) DO UPDATE SET ${updates} ${guard};`;
    // '우유 있음' 검수는 적용한 뒤에 실제로 남았는지 확인한다(아래 checkSql). 날짜 비교에서 지면 INSERT가 오류 없이 아무 일도 하지 않는다.
    if (item.milkOnLabel) checks.push(item.barcode);
    return row.milk_on_label === null ? `${upsert}\n${retract(item.barcode)}` : upsert;
  });
  // 임시 저장으로 되돌린 항목도 예전의 '우유 없음' 검수를 거둔다.
  statements.push(...items.filter((i) => i.reviewedOn === null && isEan(i.barcode)).map((i) => retract(i.barcode)));
  // 반영되지 않은 '우유 있음' 검수의 바코드를 모두 보여 주는 조회 하나. 결과가 비어 있으면 모두 반영된 것이다.
  // 오류를 내는 문장으로 만들지 않는 이유: 첫 번째에서 멈춰 나머지를 확인하지 못하고, 어느 바코드인지도 알려 주지 못한다.
  const checkSql = checks.length > 0
    ? `SELECT column1 AS barcode FROM (VALUES ${checks.map((code) => `(${literal(code)})`).join(', ')}) WHERE NOT EXISTS (SELECT 1 FROM products WHERE products.barcode = column1 AND products.milk_on_label = 1);\n`
    : '';
  return { sql: statements.length > 0 ? `${statements.join('\n')}\n` : '', checkSql, errors, skipped, warnings };
}
