/**
 * 내장 상품이 많아졌을 때(바코드가 있는 상품 120개)의 서버 조회.
 *
 * 지금의 시드(바코드 7개)로는 조회를 나누는 코드가 한 번도 나뉘지 않아 시험할 수 없다. 그래서 시드와 별칭을 큰 목록으로 바꿔 넣는다.
 * 가짜 D1은 실제 D1의 한도를 흉내 낸다. 한도를 넘으면 실제로는 500 오류가 되어 '우유 있음'이 화면에 전달되지 않는다.
 * - 한 조회에 넣는 값은 100개까지
 * - 요청 하나의 조회는 50번까지(Workers 무료 요금제 기준)
 * 고칠 때 함께 볼 파일: src/worker/repository/d1.ts, src/worker/routes/products.ts
 */
import { readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { D1Database } from '@cloudflare/workers-types';
import { describe, expect, it, test, vi } from 'vitest';
import type { Product } from '../src/shared/types/domain.ts';

const { SIZE, code, id, today } = vi.hoisted(() => ({
  SIZE: 120,
  code: (i: number) => `88${String(i).padStart(11, '0')}`,
  id: (i: number) => `p-big-${i}`,
  today: new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date()),
}));
vi.mock('../src/shared/data/seedData.ts', async (original) => {
  const real = await original<typeof import('../src/shared/data/seedData.ts')>();
  const base = real.PRODUCTS.find((p) => p.id === 'p-trevi')!;
  return { ...real, PRODUCTS: Array.from({ length: SIZE }, (_, i): Product => ({ ...base, id: id(i), barcode: code(i), name: `큰목록 ${i}`, brand: '시험', cleanAlternativeIds: [] })) };
});
vi.mock('../src/shared/data/searchAliases.ts', () => ({ SEARCH_ALIASES: Object.fromEntries(Array.from({ length: SIZE }, (_, i) => [id(i), ['bulk']])) }));
const { default: app } = await import('../src/worker/index.ts');

const schema = readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8');
function limitedD1(rows: string[]) {
  const db = new DatabaseSync(':memory:');
  db.exec(schema);
  db.exec(rows.join('\n'));
  const used = { queries: 0, binds: 0 };
  const run = <T>(args: SQLInputValue[], action: () => T): T => {
    used.queries += 1;
    used.binds = Math.max(used.binds, args.length);
    if (args.length > 100) throw new Error('D1_ERROR: too many SQL variables');
    if (used.queries > 50) throw new Error('Too many API requests by single worker invocation');
    return action();
  };
  const DB = { prepare: (sql: string) => ({ bind: (...args: SQLInputValue[]) => ({
    first: async () => run(args, () => db.prepare(sql).get(...args) ?? null),
    all: async () => run(args, () => ({ results: db.prepare(sql).all(...args) })),
  }) }) } as unknown as D1Database;
  return { DB, used };
}
const row = (rowId: string, barcode: string | null, milk: number | null, name = 'x', alternatives: string[] = []) =>
  `INSERT INTO products (id, barcode, name, brand, category, raw_ingredients, source_note, milk_on_label, verified_on, clean_alternative_ids, updated_at) VALUES ('${rowId}', ${barcode ? `'${barcode}'` : 'NULL'}, '${name}', '시험', 'beverage', '정제수', '', ${milk ?? 'NULL'}, ${milk === null ? 'NULL' : `'${today}'`}, '${JSON.stringify(alternatives)}', '${today}');`;
const each = (make: (i: number) => string[]) => Array.from({ length: SIZE }, (_, i) => make(i)).flat();
const LAST = SIZE - 1;
const read = async (path: string, rows: string[]) => {
  const { DB, used } = limitedD1(rows);
  const res = await app.request(`https://skinpass.example${path}`, {}, { DB });
  return { status: res.status, used, body: await res.json() as { product: Product; products: Product[]; alternatives: Product[] } };
};
const SEARCH = '/api/products/search?q=bulk';
// 우유 있음은 잘리기 가장 쉬운 마지막 상품에 둔다.
const layouts: [string, string[]][] = [
  ['모두 시드 ID의 행', each((i) => [row(id(i), code(i), i === LAST ? 1 : 0)])],
  ['모두 바코드 없는 시드 ID의 행', each((i) => [row(id(i), null, i === LAST ? 1 : 0)])],
  ['모두 다른 ID의 행', each((i) => [row(`b-${code(i)}`, code(i), i === LAST ? 1 : 0)])],
  ['모두 두 행으로 나뉨(시드 ID 행이 우유 있음)', each((i) => [row(id(i), null, i === LAST ? 1 : null), row(`b-${code(i)}`, code(i), 0)])],
  ['모두 두 행으로 나뉨(바코드 행이 우유 있음)', each((i) => [row(id(i), null, 0), row(`b-${code(i)}`, code(i), i === LAST ? 1 : null)])],
  ['모두 옆 상품의 바코드를 가짐', each((i) => [row(id(i), code((i + 1) % SIZE), i === LAST ? 1 : 0)])],
];

describe('내장 상품이 많을 때', () => {
  test.each(layouts)('별칭 검색이 한도 안에서 끝나고 우유 있음을 놓치지 않는다: %s', async (_, rows) => {
    const { status, body, used } = await read(SEARCH, rows);
    expect(status).toBe(200);
    expect(used.binds).toBeLessThanOrEqual(100);
    expect(used.queries).toBeLessThanOrEqual(50);
    expect(body.products.some((p) => (p.id === id(LAST) || p.barcode === code(LAST)) && p.milkOnLabel === true)).toBe(true);
    expect(new Set(body.products.map((p) => p.id)).size).toBe(body.products.length);
  });
  test.each(layouts)('이름 검색도 한도 안에서 끝난다: %s', async (_, rows) => {
    const { status } = await read(`/api/products/search?q=${encodeURIComponent('시험')}`, rows);
    expect(status).toBe(200);
  });
  test.each(layouts)('바코드와 ID 조회에서 우유 있음을 전한다: %s', async (_, rows) => {
    for (const path of [`/api/products/barcode/${code(LAST)}`, `/api/products/id/${id(LAST)}`]) {
      const { status, body } = await read(path, rows);
      expect([path, status, body.product?.milkOnLabel]).toEqual([path, 200, true]);
    }
  });
  it('대체품이 많아도 한도 안에서 끝나고 나뉜 행의 우유 있음을 놓치지 않는다', async () => {
    const rows = [row('x-1', '8801000000005', null, 'x', Array.from({ length: SIZE }, (_, i) => id(i))), ...each((i) => [row(id(i), null, 0), row(`b-${code(i)}`, code(i), i >= 40 ? 1 : 0)])];
    const { status, body } = await read('/api/products/id/x-1', rows);
    expect(status).toBe(200);
    expect(body.alternatives).toHaveLength(SIZE);
    expect(body.alternatives.filter((p) => p.milkOnLabel === true)).toHaveLength(SIZE - 40);
  });
  it('신고가 있는 상품이 목록의 뒤쪽에 있어도 검수를 거둔다', async () => {
    const rows = [...each((i) => [row(id(i), code(i), 0)]), `INSERT INTO label_reports VALUES ('${code(LAST)}', 1, '${today}', '${today}');`];
    const { status, body } = await read(SEARCH, rows);
    expect(status).toBe(200);
    expect(body.products.find((p) => p.id === id(LAST))?.verifiedOn).toBeNull();
    expect(body.products.find((p) => p.id === id(0))?.verifiedOn).toBe(today);
  });
});
