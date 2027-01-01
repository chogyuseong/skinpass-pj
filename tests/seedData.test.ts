import { readFileSync } from 'node:fs';
import { expect, it, test } from 'vitest';
import { buildSeedSql } from '../scripts/seedSql.ts';
import { DatabaseSync } from 'node:sqlite';
import { CORE_MENU_IDS, CORE_PRODUCT_IDS, FRANCHISE_MENUS, PRODUCTS, TYPE_EXAMPLE_BRAND } from '../src/shared/data/seedData.ts';
import { COOKED_EXAMPLE, FRESH_EXAMPLE, isMilkAbsent, MENU_SCALE, TYPE_EXAMPLE } from '../src/shared/data/seedHelpers.ts';
import { OFF_PRODUCTS } from '../src/shared/data/offProducts.ts';
import { TYPE_EXAMPLE_PRODUCTS } from '../src/shared/data/typeExamples.ts';
import { analyzeFoodSkinLoad, splitIngredients, synergyFor } from '../src/shared/engine/skinLoadEngine.ts';
import { cleanOnly, tryAnalyzeProduct } from '../src/shared/engine/productAnalysis.ts';
import { DEFAULT_PROFILE, type Product } from '../src/shared/types/domain.ts';

const REPLACED = ['p-almond-breeze', 'p-banana-milk', 'p-coolpis-peach', 'p-cream-bread', 'p-hirice', 'p-ottogi-curry', 'p-strawberry-milk', 'p-vienna'];

const analyze = (p: Product) =>
  analyzeFoodSkinLoad({
    isFoodLabel: true, productName: p.name, rawIngredientsText: p.rawIngredients, ingredients: splitIngredients(p.rawIngredients),
    allergyStatement: p.allergyStatement, crossContaminationText: p.crossContaminationText,
    nutrition: { sugarGrams: p.sugarG, transFatGrams: p.transFatG, carbsGrams: p.carbsG, fiberGrams: p.fiberG },
  }, { ...DEFAULT_PROFILE, strictDairyFree: true });

it('Open Food Facts에서 옮긴 상품은 바코드와 출처가 있고, 우유 표기가 있으면 모두 차단된다', () => {
  for (const p of OFF_PRODUCTS) {
    expect([p.id, p.barcode !== null, p.sourceNote.includes('Open Food Facts(ODbL)'), p.brand === TYPE_EXAMPLE_BRAND]).toEqual([p.id, true, true, false]);
    // 엔진과 따로, 원재료와 알레르기 표시의 글자만 보고 우유가 든 상품을 고른다. 교차오염 문구는 보지 않는다.
    if (/우유|유크림|분유|유청|유당|치즈|버터|원유|연유|카제인/.test(`${p.rawIngredients} ${p.allergyStatement}`)) expect([p.id, analyze(p).grade]).toEqual([p.id, 'DAIRY_BLOCKED']);
  }
});

it('처음 넣은 상품 24개와 메뉴 24개가 그대로 있고, 전체 개수와 ID, 바코드는 고유하다', () => {
  expect([CORE_PRODUCT_IDS.length, CORE_MENU_IDS.length]).toEqual([24, 24]);
  // 2026-12-23: 유형 예시 163개, 실제 상품 39개, 메뉴 94개를 더했다. 2026-12-31: 메뉴 182개(공식 알레르기 표·일반 음식)를 더했다. 일부러 더하거나 뺄 때만 고친다.
  expect([PRODUCTS.length, FRANCHISE_MENUS.length]).toEqual([226, 300]);
  expect(new Set([...PRODUCTS, ...FRANCHISE_MENUS].map((x) => x.id)).size).toBe(PRODUCTS.length + FRANCHISE_MENUS.length);
  const barcodes = PRODUCTS.flatMap((p) => p.barcode ?? []);
  expect(new Set(barcodes).size).toBe(barcodes.length);
});
it('바코드의 EAN-13 검증 숫자가 맞다', () => {
  for (const code of PRODUCTS.flatMap((p) => p.barcode ?? [])) {
    const sum = [...code].reduce((s, d, i) => s + Number(d) * (i % 2 ? 3 : 1), 0);
    expect([code, code.length, sum % 10]).toEqual([code, 13, 0]);
  }
});
test.each(PRODUCTS.filter((p) => p.cleanAlternativeIds.length > 0).map((p) => [p.name, p] as const))(
  '%s의 대체품은 존재하고 유제품이 없으며 CLEAN이다', (_, p) => {
    for (const id of p.cleanAlternativeIds) {
      const alternative = PRODUCTS.find((x) => x.id === id);
      expect(alternative && analyze(alternative).grade).toBe('CLEAN');
    }
  });
it('내장 상품의 점수는 의도하지 않게 바뀌지 않는다', () => {
  // 쌀·튀김·감자칩 항목을 더하기 전(2026-12-21)의 점수. 배점을 일부러 바꿀 때만 고친다. 처음 넣은 24개만 본다.
  expect(Object.fromEntries(PRODUCTS.filter((p) => CORE_PRODUCT_IDS.includes(p.id)).map((p) => [p.id, analyze(p).totalScore]))).toEqual({
    'p-shin-black': 55, 'p-sarigomtang': 45, 'p-maxim-mocha': 53, 'p-type-coolpis-peach': 79, 'p-type-ottogi-curry': 52, 'p-type-vienna': 42,
    'p-consomme-popcorn': 69, 'p-type-banana-milk': 72, 'p-choco-emong': 72, 'p-honey-butter': 69, 'p-type-cream-bread': 100, 'p-type-strawberry-milk': 79,
    'p-buldak-carbo': 62, 'p-type-hirice': 50, 'p-cup-noodle': 45, 'p-americano': 0, 'p-type-almond-breeze': 0, 'p-maeil-soy': 0,
    'p-baked-egg': 0, 'p-chicken-sausage': 0, 'p-tofu-noodle': 0, 'p-trevi': 0, 'p-almond': 0, 'p-dark-choco': 0,
  });
});
it('우유 표시가 있는 컵누들은 차단되고 대체품으로 추천되지 않는다', () => {
  expect(analyze(PRODUCTS.find((p) => p.id === 'p-cup-noodle')!).grade).toBe('DAIRY_BLOCKED');
  expect(PRODUCTS.some((p) => p.cleanAlternativeIds.includes('p-cup-noodle'))).toBe(false);
});
it('함정 상품은 모두 유제품으로 차단된다', () => {
  for (const p of PRODUCTS.filter((x) => x.cleanAlternativeIds.length > 0)) expect([p.name, analyze(p).grade]).toEqual([p.name, 'DAIRY_BLOCKED']);
});
// 대신 고를 메뉴는 마땅한 것이 없으면 비워 둔다(2027-01-01, QA-24). 그 규칙은 tests/menuSwaps.test.ts가 모든 메뉴에서 검사한다.
it('메뉴 총점은 축 합과 일치하고 함정에는 함정 설명과 주문 팁이 있다', () => {
  for (const m of FRANCHISE_MENUS) {
    const axes = { dairy: m.dairyScore, sugar: m.sugarScore, carb: m.carbScore, fat: m.fatScore };
    expect(m.totalScore).toBe(Math.min(100, axes.dairy + axes.sugar + axes.carb + axes.fat + synergyFor(axes)));
    // 브랜드의 알레르기 표에 우유 표시가 없는 메뉴에는 함정 설명을 붙이지 않는다("숨은 유제품 함정만"에 걸리지 않게).
    if (isMilkAbsent(m)) expect([m.id, m.hiddenTrapNote, m.dairyScore, m.dairyStatus]).toEqual([m.id, null, 0, 'unverified']);
    else if (m.totalScore > 25 || m.hiddenTrapNote) expect([m.id, [m.hiddenTrapNote, m.safeCustomTip].every(Boolean)]).toEqual([m.id, true]);
    if (m.dairyScore > 0) expect(m.dairyStatus).not.toBe('none');
  }
});
it('치즈가 기본인 메뉴는 유제품 포함으로 표시한다', () =>
  expect(FRANCHISE_MENUS.find((m) => m.id === 'm-yupdduk-original')?.dairyStatus).toBe('contains'));
it('무가당 아몬드 음료 예시는 교차오염 차단을 켜면 추천하지 않는다', () => {
  const p = PRODUCTS.find((x) => x.id === 'p-type-almond-breeze')!;
  const strict = { ...DEFAULT_PROFILE, strictDairyFree: true };
  expect(cleanOnly([p], strict)).toEqual([]);
  const verified = { ...p, barcode: '8801000000005', milkOnLabel: false, verifiedOn: '2026-12-01' };
  expect(cleanOnly([verified], strict, '2026-12-10')).toEqual([verified]);
  expect(cleanOnly([verified], { ...strict, strictCrossContamination: true }, '2026-12-10')).toEqual([]);
});
it('특정 상품이 아닌 항목은 유형 예시임을 드러낸다', () => {
  const examples = PRODUCTS.filter((p) => p.brand === TYPE_EXAMPLE_BRAND);
  expect(examples.map((p) => p.id).sort()).toEqual([
    'p-almond', 'p-americano', 'p-baked-egg', 'p-chicken-sausage', 'p-consomme-popcorn', 'p-dark-choco', ...REPLACED.map((id) => id.replace('p-', 'p-type-')),
    ...TYPE_EXAMPLE_PRODUCTS.map((p) => p.id),
  ].sort());
  // 근거 없이 통째로 추정한 정보는 실제 상품처럼 내놓지 않는다.
  expect(PRODUCTS.filter((p) => p.sourceNote.startsWith('제품 유형 기준 추정')).map((p) => p.id)).toEqual([]);
  for (const p of examples) {
    expect(p.barcode).toBeNull();
    expect(p.sourceNote).toContain('우유가 들어 있을 수 있습니다');
  }
  expect(PRODUCTS.filter((p) => /브랜드|^RTD/.test(p.brand)).map((p) => p.id)).toEqual([]);
});
it('이미 배포된 D1의 유형 예시도 같은 값으로 바꾸고, 검수된 상품은 건드리지 않는다', () => {
  const db = new DatabaseSync(':memory:');
  const read = (path: string) => readFileSync(new URL(`../db/${path}`, import.meta.url), 'utf8');
  db.exec(read('schema.sql') + buildSeedSql());
  db.exec("UPDATE products SET brand='옛 이름', source_note='옛 안내'; UPDATE products SET updated_at='2026-12-05', source_note='검수함' WHERE id='p-almond'");
  db.exec(read('migrations/2026-11-30-type-examples.sql'));
  const get = (id: string) => db.prepare('SELECT brand, source_note FROM products WHERE id = ?').get(id);
  const choco = PRODUCTS.find((p) => p.id === 'p-dark-choco')!;
  expect(get('p-dark-choco')).toEqual({ brand: choco.brand, source_note: choco.sourceNote });
  expect(get('p-almond')).toMatchObject({ source_note: '검수함' });
  expect(get('p-shin-black')).toMatchObject({ brand: '옛 이름' });
});
it('이미 배포된 D1에서 브랜드 추정 행만 지우고, 검수했거나 바뀐 행은 남긴다', () => {
  const db = new DatabaseSync(':memory:');
  const read = (path: string) => readFileSync(new URL(`../db/${path}`, import.meta.url), 'utf8');
  db.exec(read('schema.sql') + buildSeedSql());
  const old = (id: string, extra = {}) => {
    const row = { id, barcode: null, name: id, brand: '옛 브랜드', category: 'snack', raw_ingredients: '설탕', source_note: '옛 안내', milk_on_label: null, verified_on: null, updated_at: '2026-11-30', ...extra };
    db.prepare(`INSERT INTO products (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row).map(() => '?').join(', ')})`).run(...Object.values(row));
  };
  old('p-banana-milk');
  old('p-almond-breeze');
  old('p-coolpis-peach', { milk_on_label: 1, verified_on: '2026-12-01' });
  old('p-cream-bread', { barcode: '8801000000005' });
  old('p-hirice', { updated_at: '2026-12-01' });
  old('p-vienna', { milk_on_label: 1 });
  db.exec(read('migrations/2026-12-05-brand-estimates.sql') + read('migrations/2026-12-05-almond-breeze.sql'));
  const left = db.prepare(`SELECT id FROM products WHERE id IN (${REPLACED.map(() => '?').join(', ')}) ORDER BY id`).all(...REPLACED);
  expect(left.map((r) => r.id)).toEqual(['p-coolpis-peach', 'p-cream-bread', 'p-hirice', 'p-vienna']);
  // 마이그레이션이 유형 예시 행을 지우거나 겹치게 만들지 않았다(2026-12-23에 더한 유형 예시도 모두 p-type-로 시작한다).
  expect(db.prepare("SELECT count(*) AS n FROM products WHERE id LIKE 'p-type-%'").get()).toEqual({ n: PRODUCTS.filter((p) => p.id.startsWith('p-type-')).length });
});
it('db/seed.sql은 시드 데이터와 일치한다', () =>
  expect(readFileSync(new URL('../db/seed.sql', import.meta.url), 'utf8')).toBe(buildSeedSql()));

// ── 2026-12-23에 더한 유형 예시와 메뉴 ──
const STRICT = { ...DEFAULT_PROFILE, strictDairyFree: true };

it('유형 예시에는 바코드, 지어낸 영양 수치, 실제 브랜드가 없다', () => {
  expect(TYPE_EXAMPLE_PRODUCTS.length).toBeGreaterThan(100);
  for (const p of TYPE_EXAMPLE_PRODUCTS) {
    expect([p.id, p.barcode, p.sugarG, p.transFatG, p.carbsG, p.fiberG]).toEqual([p.id, null, null, null, null, null]);
    expect([p.id, p.brand, p.milkOnLabel, p.verifiedOn, p.updatedAt]).toEqual([p.id, TYPE_EXAMPLE_BRAND, null, null, '2026-12-23']);
    expect([p.id, [TYPE_EXAMPLE, COOKED_EXAMPLE, FRESH_EXAMPLE].includes(p.sourceNote)]).toEqual([p.id, true]);
    expect(p.id).toMatch(/^p-type-[a-z0-9-]+$/);
    expect([p.id, p.category]).toEqual([p.id, expect.stringMatching(/^[a-z-]+$/)]);
  }
});
it('상품 이름과 같은 브랜드 안의 메뉴 이름은 겹치지 않는다', () => {
  const names = PRODUCTS.map((p) => p.name);
  expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
  const menus = FRANCHISE_MENUS.map((m) => `${m.brandName}/${m.menuName.replace(/\s+/g, '')}`);
  expect(menus.filter((n, i) => menus.indexOf(n) !== i)).toEqual([]);
});
test.each(PRODUCTS.map((p) => [p.id, p] as const))('%s는 예외 없이 채점된다', (_, p) => {
  expect(tryAnalyzeProduct(p, DEFAULT_PROFILE)).not.toBeNull();
  expect(tryAnalyzeProduct(p, { ...STRICT, strictCrossContamination: true })).not.toBeNull();
});
it('메뉴 점수는 정해 둔 눈금 안의 값이다', () => {
  for (const m of FRANCHISE_MENUS) {
    expect([m.id, (MENU_SCALE.dairy as readonly number[]).includes(m.dairyScore), (MENU_SCALE.sugar as readonly number[]).includes(m.sugarScore),
      (MENU_SCALE.carb as readonly number[]).includes(m.carbScore), (MENU_SCALE.fat as readonly number[]).includes(m.fatScore)]).toEqual([m.id, true, true, true, true]);
  }
});
it('우유가 없다고 표시한 메뉴는 물과 원두뿐인 커피다', () => {
  for (const m of FRANCHISE_MENUS.filter((x) => x.dairyStatus === 'none')) {
    expect([m.id, m.totalScore, /아메리카노|메가리카노|콜드 ?브루|에스프레소|룽고/.test(m.menuName)]).toEqual([m.id, 0, true]);
  }
});
// 이름에 유제품 낱말이 있는데 유제품 점수가 없으면, 우유가 없는 이유가 분명한 것만 예외로 둔다.
const DAIRY_WORD = /우유|치즈|버터|크림|라떼|요거트|요구르트|밀크/;
const DAIRY_WORD_EXCEPTIONS: Record<string, string> = {
  'p-type-peanut-butter': '땅콩을 갈아 만든 것으로 버터(유지방)가 아니다',
};
it('이름에 유제품 낱말이 있으면 유제품 점수가 있다', () => {
  for (const p of PRODUCTS.filter((x) => DAIRY_WORD.test(x.name) && !(x.id in DAIRY_WORD_EXCEPTIONS))) expect([p.id, analyze(p).axes.dairy > 0]).toEqual([p.id, true]);
  for (const id of Object.keys(DAIRY_WORD_EXCEPTIONS)) expect(analyze(PRODUCTS.find((p) => p.id === id)!).axes.dairy).toBe(0);
  for (const m of FRANCHISE_MENUS.filter((x) => DAIRY_WORD.test(x.menuName))) expect([m.id, m.dairyScore > 0, m.dairyStatus]).toEqual([m.id, true, 'contains']);
});
it('대체품은 우유로 차단되는 항목에만 있고, 자기 자신이나 같은 ID를 두 번 가리키지 않는다', () => {
  for (const p of PRODUCTS) {
    if (analyze(p).grade !== 'DAIRY_BLOCKED') expect([p.id, p.cleanAlternativeIds]).toEqual([p.id, []]);
    expect(p.cleanAlternativeIds).not.toContain(p.id);
    expect(new Set(p.cleanAlternativeIds).size).toBe(p.cleanAlternativeIds.length);
  }
  // 새로 더한 항목 중 차단되는 것은 모두 대체품을 가진다(돈가스 소스는 소스라 짝을 맞출 대체품이 없어 비워 둔다).
  const blockedWithout = TYPE_EXAMPLE_PRODUCTS.filter((p) => analyze(p).grade === 'DAIRY_BLOCKED' && p.cleanAlternativeIds.length === 0).map((p) => p.id);
  expect(blockedWithout).toEqual(['p-type-tonkatsu-sauce']);
});
it('"대신 고를 메뉴"는 우유가 없다고 표시한 메뉴이거나 매장에 확인하라는 말이 있다(처음 24개도 같다, 2027-01-01)', () => {
  const noDairy = FRANCHISE_MENUS.filter((x) => x.dairyStatus === 'none').map((x) => x.menuName);
  for (const m of FRANCHISE_MENUS.filter((x) => x.cleanSwapMenu)) {
    expect([m.id, noDairy.includes(m.cleanSwapMenu!) || m.cleanSwapMenu!.includes('매장에 확인')]).toEqual([m.id, true]);
  }
});
it('시드의 화면 문구에 안전·예방·치료를 약속하는 말이 없다', () => {
  const texts = [...PRODUCTS.map((p) => p.sourceNote), ...FRANCHISE_MENUS.flatMap((m) => [m.hiddenTrapNote, m.safeCustomTip, m.cleanSwapMenu, m.officialSourceNote])];
  for (const t of texts) expect([t, /안전|예방|치료|진단|타격|폭탄/.exec(t ?? '')?.[0]]).toEqual([t, undefined]);
});

