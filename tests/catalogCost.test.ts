/**
 * 내장 상품이 많아졌을 때(500개)의 계산량. 조회 수와 한도는 largeCatalog.test.ts가 본다.
 *
 * 상품마다 내장 목록 전체를 훑으면 계산량이 상품 수의 제곱이나 세제곱으로 늘어, 앱의 제한 시간(4초)을 넘겨 '우유 있음'이 화면에 전달되지 않는다(독립 리뷰 16-1).
 * 시간은 컴퓨터마다 다르므로, 내장 상품의 바코드를 읽은 횟수를 센다.
 * 고칠 때 함께 볼 파일: src/worker/repository/twins.ts, src/worker/repository/d1.ts, src/worker/routes/products.ts
 */
import { readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { D1Database } from '@cloudflare/workers-types';
import { expect, test, vi } from 'vitest';
import type { Product } from '../src/shared/types/domain.ts';

const { SIZE, code, id, reads } = vi.hoisted(() => ({
  SIZE: 500, code: (i: number) => `88${String(i).padStart(11, '0')}`, id: (i: number) => `p-big-${i}`, reads: { count: 0 },
}));
vi.mock('../src/shared/data/seedData.ts', async (original) => {
  const real = await original<typeof import('../src/shared/data/seedData.ts')>();
  const base = real.PRODUCTS.find((p) => p.id === 'p-trevi')!;
  return { ...real, PRODUCTS: Array.from({ length: SIZE }, (_, i): Product => ({ ...base, id: id(i), name: `큰목록 ${i}`, cleanAlternativeIds: [], get barcode() { reads.count += 1; return code(i); } })) };
});
vi.mock('../src/shared/data/searchAliases.ts', () => ({ SEARCH_ALIASES: Object.fromEntries(Array.from({ length: SIZE }, (_, i) => [id(i), ['bulk']])) }));
const { default: app } = await import('../src/worker/index.ts');

const row = (rowId: string, barcode: string | null, milk: number | null) =>
  `INSERT INTO products (id, barcode, name, brand, category, raw_ingredients, source_note, milk_on_label, verified_on, updated_at) VALUES ('${rowId}', ${barcode ? `'${barcode}'` : 'NULL'}, 'x', '', 'beverage', '정제수', '', ${milk ?? 'NULL'}, ${milk === null ? 'NULL' : "'2026-11-30'"}, '2026-11-30');`;
test.each([
  ['시드 ID의 행', (i: number) => [row(id(i), code(i), i === SIZE - 1 ? 1 : null)]],
  ['두 행으로 나뉨', (i: number) => [row(id(i), null, i === SIZE - 1 ? 1 : null), row(`b-${code(i)}`, code(i), null)]],
  ['다른 ID의 행', (i: number) => [row(`b-${code(i)}`, code(i), i === SIZE - 1 ? 1 : null)]],
])('500개가 모두 걸리는 검색에서도 내장 목록을 상품마다 훑지 않는다: %s', async (_, make) => {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  db.exec(Array.from({ length: SIZE }, (_, i) => make(i)).flat().join('\n'));
  const DB = { prepare: (sql: string) => ({ bind: (...args: SQLInputValue[]) => ({ first: async () => db.prepare(sql).get(...args) ?? null, all: async () => ({ results: db.prepare(sql).all(...args) }) }) }) } as unknown as D1Database;
  reads.count = 0;
  const { products } = await (await app.request('https://skinpass.example/api/products/search?q=bulk', {}, { DB })).json() as { products: Product[] };
  expect(products.some((p) => p.milkOnLabel === true)).toBe(true);
  // 한 번 훑으면 500번, 상품마다 훑으면 25만 번이다.
  expect(reads.count).toBeLessThan(SIZE * 50);
});
