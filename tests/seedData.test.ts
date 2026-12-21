import { readFileSync } from 'node:fs';
import { expect, it, test } from 'vitest';
import { buildSeedSql } from '../scripts/seedSql.ts';
import { DatabaseSync } from 'node:sqlite';
import { FRANCHISE_MENUS, PRODUCTS, TYPE_EXAMPLE_BRAND } from '../src/shared/data/seedData.ts';
import { analyzeFoodSkinLoad, splitIngredients, synergyFor } from '../src/shared/engine/skinLoadEngine.ts';
import { cleanOnly } from '../src/shared/engine/productAnalysis.ts';
import { DEFAULT_PROFILE, type Product } from '../src/shared/types/domain.ts';

const REPLACED = ['p-almond-breeze', 'p-banana-milk', 'p-coolpis-peach', 'p-cream-bread', 'p-hirice', 'p-ottogi-curry', 'p-strawberry-milk', 'p-vienna'];

const analyze = (p: Product) =>
  analyzeFoodSkinLoad({
    isFoodLabel: true, productName: p.name, rawIngredientsText: p.rawIngredients, ingredients: splitIngredients(p.rawIngredients),
    allergyStatement: p.allergyStatement, crossContaminationText: p.crossContaminationText,
    nutrition: { sugarGrams: p.sugarG, transFatGrams: p.transFatG, carbsGrams: p.carbsG, fiberGrams: p.fiberG },
  }, { ...DEFAULT_PROFILE, strictDairyFree: true });

it('상품 24개와 메뉴 24개, ID와 바코드는 고유하다', () => {
  expect([PRODUCTS.length, FRANCHISE_MENUS.length]).toEqual([24, 24]);
  expect(new Set([...PRODUCTS, ...FRANCHISE_MENUS].map((x) => x.id)).size).toBe(48);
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
  // 쌀·튀김·감자칩 항목을 더하기 전(2026-12-21)의 점수. 배점을 일부러 바꿀 때만 고친다.
  expect(Object.fromEntries(PRODUCTS.map((p) => [p.id, analyze(p).totalScore]))).toEqual({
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
it('메뉴 총점은 축 합과 일치하고 함정에는 안내 3종이 있다', () => {
  for (const m of FRANCHISE_MENUS) {
    const axes = { dairy: m.dairyScore, sugar: m.sugarScore, carb: m.carbScore, fat: m.fatScore };
    expect(m.totalScore).toBe(Math.min(100, axes.dairy + axes.sugar + axes.carb + axes.fat + synergyFor(axes)));
    if (m.totalScore > 25 || m.hiddenTrapNote) expect([m.hiddenTrapNote, m.safeCustomTip, m.cleanSwapMenu].every(Boolean)).toBe(true);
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
  expect(db.prepare("SELECT count(*) AS n FROM products WHERE id LIKE 'p-type-%'").get()).toEqual({ n: REPLACED.length });
});
it('db/seed.sql은 시드 데이터와 일치한다', () =>
  expect(readFileSync(new URL('../db/seed.sql', import.meta.url), 'utf8')).toBe(buildSeedSql()));
