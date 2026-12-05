import { readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { D1Database } from '@cloudflare/workers-types';
import { describe, expect, it, test } from 'vitest';
import { buildSeedSql } from '../scripts/seedSql.ts';
import { PRODUCTS } from '../src/shared/data/seedData.ts';
import { VALID_DAYS, dairyVerdict, isVerifiedMilkFree, todayInKorea } from '../src/shared/engine/dairyVerdict.ts';
import { analyzeProduct, cleanOnly, dairyStrictness, newerProduct } from '../src/shared/engine/productAnalysis.ts';
import { DEFAULT_PROFILE, productSchema, type Product, type SkinProfile } from '../src/shared/types/domain.ts';
import app, { type Env } from '../src/worker/index.ts';

const TODAY = '2026-12-10';
const strict: SkinProfile = { ...DEFAULT_PROFILE, strictDairyFree: true };
const base = PRODUCTS.find((p) => p.id === 'p-dark-choco')!;
const make = (patch: Partial<Product> = {}): Product => ({ ...base, barcode: '8801000000005', milkOnLabel: false, verifiedOn: '2026-12-01', ...patch });
const verdict = (p: Product, { profile = strict, byBarcode = true, today = TODAY } = {}) => dairyVerdict(analyzeProduct(p, profile), p, { profile, byBarcode, today }).status;

describe('세 가지 판정', () => {
  it('모든 조건이 맞아야 우유 표시 없음이다', () => expect(verdict(make())).toBe('absent'));
  test.each<[string, Partial<Product>]>([
    ['검수 안 함', { milkOnLabel: null, verifiedOn: null }], ['한 번만 검수', { verifiedOn: null }], ['미래 검수', { verifiedOn: '2026-12-11' }],
    ['잘못된 날짜', { verifiedOn: '2026-1-1' }], ['없는 날짜', { verifiedOn: '2026-11-31' }], ['바코드 없음', { barcode: null }], ['오래된 검수', { verifiedOn: '2026-01-01' }],
  ])('%s이면 확인되지 않음', (_, patch) => expect(verdict(make(patch))).toBe('unverified'));
  it('검색이나 예시로 열면 확인되지 않음', () => expect(verdict(make(), { byBarcode: false })).toBe('unverified'));
  it('유효기간의 경계', () => {
    const day = (n: number) => new Date(Date.parse('2026-12-01T00:00:00Z') + n * 86_400_000).toISOString().slice(0, 10);
    expect(VALID_DAYS).toBe(183);
    expect(verdict(make(), { today: day(183) })).toBe('absent');
    expect(verdict(make(), { today: day(184) })).toBe('unverified');
  });
  test.each<[string, Partial<Product>]>([
    ['검수값이 있음', { milkOnLabel: true }], ['엔진이 찾음', { rawIngredients: '감자, 전지분유' }], ['알레르기 표시', { allergyStatement: '우유 함유' }], ['안전망이 의심', { rawIngredients: '감자, 강원 유자' }],
  ])('%s이면 하나만으로 유제품 있음', (_, patch) => {
    expect(verdict(make(patch))).toBe('present');
    expect(verdict(make({ ...patch, verifiedOn: null }), { byBarcode: false })).toBe('present');
  });
  it('교차오염은 하위 설정을 켰을 때만 있음으로 본다', () => {
    const p = make({ crossContaminationText: '우유를 사용한 제품과 같은 제조시설에서 제조' });
    expect(verdict(p)).toBe('absent');
    expect(verdict(p, { profile: { ...strict, strictCrossContamination: true } })).toBe('present');
  });
  it('내장 시드에는 우유 표시 없음인 상품이 없다', () => {
    for (const p of PRODUCTS) expect([p.id, verdict(p)]).not.toEqual([p.id, 'absent']);
  });
  it('엔진이 우유를 놓쳐도 검수 전이면 없음이 되지 않는다', () =>
    expect(verdict(make({ rawIngredients: '감자, 새로운이름의원료', milkOnLabel: null, verifiedOn: null }))).toBe('unverified'));
  it('한국 날짜를 쓴다', () => expect(todayInKorea(new Date('2026-12-01T16:00:00Z'))).toBe('2026-12-02'));
});

describe('대체품', () => {
  it('차단 모드에서는 검수된 상품만 추천한다', () => {
    expect(cleanOnly([make(), make({ verifiedOn: null }), make({ milkOnLabel: null }), make({ milkOnLabel: true })], strict, TODAY)).toEqual([make()]);
    expect(cleanOnly([make()], strict, '2027-12-01')).toEqual([]);
  });
  it('피부 관리 모드의 추천은 그대로다', () => expect(cleanOnly([make({ milkOnLabel: null, verifiedOn: null })], DEFAULT_PROFILE, TODAY)).toHaveLength(1));
  it('검수 자격은 오늘 날짜로 다시 판단한다', () => expect([isVerifiedMilkFree(make(), TODAY), isVerifiedMilkFree(make(), '2026-11-30')]).toEqual([true, false]));
});

describe('정보 선택', () => {
  it('날짜가 오래된 쪽의 우유 있음 검수를 버리지 않는다', () => {
    const old = make({ milkOnLabel: true, verifiedOn: '2026-11-01', updatedAt: '2026-11-01' });
    const newer = make({ milkOnLabel: null, verifiedOn: null, updatedAt: '2026-11-30' });
    const kept = { ...newer, milkOnLabel: true, verifiedOn: '2026-11-01' };
    expect(newerProduct(old, newer)).toEqual(kept);
    expect(newerProduct(newer, old)).toEqual(kept);
    expect(verdict(newerProduct(old, newer))).toBe('present');
    const recheck = make({ updatedAt: '2026-12-01' });
    expect(newerProduct(recheck, old)).toBe(recheck);
  });
  test.each(['2026-11-30T09:00:00Z', 'z', '2026-1-1', ''])('날짜 형식이 아닌 updatedAt %j은 받지 않는다', (updatedAt) => expect(productSchema.safeParse(make({ updatedAt })).success).toBe(false));
  test.each(['z', '2026-12-01T00:00:00Z'])('날짜 형식이 아닌 verifiedOn %j은 받지 않는다', (verifiedOn) => expect(productSchema.safeParse(make({ verifiedOn })).success).toBe(false));
  it('같은 날짜면 우유 있음 검수가 이긴다', () => {
    const yes = make({ milkOnLabel: true });
    expect(newerProduct(make(), yes)).toBe(yes);
    expect(newerProduct(yes, make())).toBe(yes);
  });
  it('옛 서버 응답에 검수값이 없으면 확인되지 않음으로 읽는다', () => {
    const { milkOnLabel: _, verifiedOn: __, ...old } = make();
    expect(productSchema.parse(old)).toMatchObject({ milkOnLabel: null, verifiedOn: null });
  });
});

const read = (path: string) => readFileSync(new URL(`../db/${path}`, import.meta.url), 'utf8');
const OLD_SCHEMA = read('schema.sql').replace(/ {2}milk_on_label.*\n| {2}verified_on.*\n/g, '').replace(/CREATE TABLE IF NOT EXISTS label_reports[\s\S]*?\);/, '');
function database(script: string) {
  const db = new DatabaseSync(':memory:');
  db.exec(script);
  const DB = { prepare: (q: string) => ({ bind: (...a: SQLInputValue[]) => ({ first: async () => db.prepare(q).get(...a) ?? null, all: async () => ({ results: db.prepare(q).all(...a) }), run: async () => ({ meta: { changes: Number(db.prepare(q).run(...a).changes) } }) }) }) } as unknown as D1Database;
  return { db, env: { DB } as Env };
}
const CODE = '8801121768440';
const VERIFY = `UPDATE products SET milk_on_label = 0, verified_on = date('now', '-1 day') WHERE barcode = '${CODE}';`;
const DATE = expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/);
const product = async (env: Env, path = `/api/products/barcode/${CODE}`) => ((await (await app.request(`https://x.example${path}`, {}, env)).json()) as { product: Product }).product;
const report = (env: Env, body: unknown, headers: Record<string, string> = {}) =>
  app.request('https://x.example/api/reports', { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', ...headers } }, env);

describe('서버', () => {
  it('검수값을 참·거짓으로 돌려준다', async () => {
    const { db, env } = database(read('schema.sql') + buildSeedSql() + VERIFY);
    expect(await product(env)).toMatchObject({ milkOnLabel: false, verifiedOn: DATE });
    db.exec('UPDATE products SET milk_on_label = 1');
    expect(await product(env)).toMatchObject({ milkOnLabel: true });
    db.exec('UPDATE products SET milk_on_label = NULL, verified_on = NULL');
    expect(await product(env)).toMatchObject({ milkOnLabel: null, verifiedOn: null });
  });
  it('열을 추가하기 전의 D1에서도 확인되지 않음으로 동작한다', async () => {
    const seedWithoutColumns = PRODUCTS.map((p) => `INSERT INTO products (id, barcode, name, brand, category, raw_ingredients, source_note, updated_at) VALUES ('${p.id}', ${p.barcode ? `'${p.barcode}'` : 'NULL'}, 'x', 'x', 'x', '감자', 'x', '2026-11-30');`).join('');
    expect(await product(database(OLD_SCHEMA + seedWithoutColumns).env)).toMatchObject({ milkOnLabel: null, verifiedOn: null });
  });
  it('이미 있는 D1에 열을 추가하고 값은 그대로 둔다', () => {
    const { db } = database(OLD_SCHEMA + "INSERT INTO products (id, name, brand, category, raw_ingredients, source_note, updated_at) VALUES ('a','n','b','c','r','s','2026-11-30');");
    db.exec(read('migrations/2026-11-30-verification.sql') + read('schema.sql'));
    expect(db.prepare('SELECT * FROM products').get()).toMatchObject({ id: 'a', raw_ingredients: 'r', milk_on_label: null, verified_on: null });
    expect(() => db.exec("UPDATE products SET milk_on_label = 2")).toThrow();
    expect(db.prepare('SELECT count(*) n FROM label_reports').get()).toEqual({ n: 0 });
  });
  test.each(['/api/products/barcode/8801121768440', '/api/products/id/p-maeil-soy'])('신고되면 %s의 검수를 거둔다', async (path) => {
    const { db, env } = database(read('schema.sql') + buildSeedSql() + VERIFY);
    expect((await report(env, { barcode: CODE })).status).toBe(200);
    expect(await product(env, path)).toMatchObject({ verifiedOn: null });
    // 신고보다 나중에 다시 검수하면 돌아온다.
    db.exec("UPDATE label_reports SET last_reported_on = date('now', '-10 day')");
    expect(await product(env, path)).toMatchObject({ verifiedOn: DATE });
  });
  test.each(["'2025-01-01'", "'2099-01-01'", "date('now', '-200 day')", "'어제'"])('기기 시계와 상관없이 서버가 유효하지 않은 검수 날짜 %s를 거둔다', async (value) => {
    const { db, env } = database(read('schema.sql') + buildSeedSql() + VERIFY);
    db.exec(`UPDATE products SET verified_on = ${value}`);
    expect(await product(env)).toMatchObject({ milkOnLabel: false, verifiedOn: null });
    db.exec('UPDATE products SET milk_on_label = 1');
    expect(await product(env)).toMatchObject({ milkOnLabel: true });
  });
  it('예시 채점 API도 우유 있음 검수를 따른다', async () => {
    const { env } = database(read('schema.sql') + buildSeedSql() + "UPDATE products SET milk_on_label = 1, verified_on = date('now') WHERE id = 'p-dark-choco';");
    const res = await app.request('https://x.example/api/scan/sample', { method: 'POST', body: JSON.stringify({ sampleId: 'p-dark-choco', profile: strict }), headers: { 'content-type': 'application/json' } }, env);
    expect(await res.json()).toMatchObject({ result: { grade: 'DAIRY_BLOCKED' } });
  });
  it('시드 날짜를 올려도 우유 있음 검수는 남고, 우유 없음 검수는 확인되지 않음으로 돌아간다', () => {
    const { db } = database(read('schema.sql') + buildSeedSql());
    db.exec("UPDATE products SET updated_at = '2026-11-01', milk_on_label = 1, verified_on = '2026-11-01' WHERE id = 'p-maeil-soy'; UPDATE products SET updated_at = '2026-11-01', milk_on_label = 0, verified_on = '2026-11-01' WHERE id = 'p-trevi'");
    db.exec(buildSeedSql());
    const get = (id: string) => db.prepare('SELECT milk_on_label m, verified_on v, updated_at u FROM products WHERE id = ?').get(id);
    expect(get('p-maeil-soy')).toEqual({ m: 1, v: '2026-11-01', u: PRODUCTS[0]!.updatedAt });
    expect(get('p-trevi')).toMatchObject({ m: null, v: null });
  });
  it('운영 점검의 SQL이 실제 표에서 실행된다', () => {
    const { db } = database(read('schema.sql') + buildSeedSql() + VERIFY);
    const script = readFileSync(new URL('../scripts/ops-report.sh', import.meta.url), 'utf8');
    const queries = [...script.matchAll(/=\$\(query "([^"]+)"\)/g)].map((m) => m[1]!);
    expect(queries.length).toBeGreaterThanOrEqual(6);
    for (const q of queries) expect(() => db.prepare(q).all()).not.toThrow();
    db.exec("UPDATE products SET verified_on = date('now', '-170 day') WHERE milk_on_label = 0; UPDATE products SET verified_on = '2099-01-01', milk_on_label = 1 WHERE id = 'p-trevi'; INSERT INTO label_reports VALUES ('8801037006391', 1, '2026-01-01', '2026-01-01')");
    const rows = (word: string) => db.prepare(queries.find((q) => q.includes(word))!).all();
    expect(rows('-153 days')).toHaveLength(1);
    expect(rows('raw_ingredients')).toEqual([{ id: 'p-trevi' }]);
    expect(rows('label_reports r')).toEqual([]);
    db.exec("UPDATE products SET verified_on = '2025-12-01' WHERE barcode = '8801037006391'");
    expect(rows('label_reports r')).toEqual([]);
    db.exec("UPDATE products SET milk_on_label = 0 WHERE barcode = '8801037006391'");
    expect(rows('label_reports r')).toHaveLength(1);
  });
  it('신고와 같은 날의 검수도 거둔다', async () => {
    const { db, env } = database(read('schema.sql') + buildSeedSql());
    await report(env, { barcode: CODE });
    db.exec(`UPDATE products SET milk_on_label = 0, verified_on = (SELECT last_reported_on FROM label_reports)`);
    expect(await product(env)).toMatchObject({ verifiedOn: null });
  });
  it('신고가 우유 있음 검수를 지우지 않는다', async () => {
    const { env } = database(read('schema.sql') + buildSeedSql() + VERIFY.replace('= 0', '= 1'));
    await report(env, { barcode: CODE });
    expect(await product(env)).toMatchObject({ milkOnLabel: true });
  });
  it('검색과 대체품에도 신고가 반영된다', async () => {
    const { env } = database(read('schema.sql') + buildSeedSql() + VERIFY);
    await report(env, { barcode: CODE });
    const search = (await (await app.request('https://x.example/api/products/search?q=매일두유', {}, env)).json()) as { products: Product[] };
    expect(search.products[0]).toMatchObject({ verifiedOn: null });
    const alt = (await (await app.request('https://x.example/api/products/id/p-type-banana-milk', {}, env)).json()) as { alternatives: Product[] };
    expect(alt.alternatives.find((p) => p.barcode === CODE)).toMatchObject({ verifiedOn: null });
  });
  it('신고 기록을 읽지 못하면 검수를 인정하지 않는다', async () => {
    const { db, env } = database(read('schema.sql') + buildSeedSql() + VERIFY);
    db.exec('DROP TABLE label_reports');
    expect(await product(env)).toMatchObject({ name: '매일두유 99.9 플레인', verifiedOn: null });
  });
  it('등록된 상품의 바코드·횟수·날짜만 저장한다', async () => {
    const { db, env } = database(read('schema.sql') + buildSeedSql());
    await report(env, { barcode: CODE, memo: '개인 메모' }, { 'cf-connecting-ip': '1.2.3.4' });
    await report(env, { barcode: CODE });
    expect(db.prepare('SELECT * FROM label_reports').all()).toEqual([{ barcode: CODE, report_count: 2, first_reported_on: todayInKorea(), last_reported_on: todayInKorea() }]);
    expect((await report(env, { barcode: '8801000000005' })).status).toBe(404);
    expect((await report(env, { barcode: "1' OR 1=1" })).status).toBe(400);
    expect((await report(env, { barcode: CODE }, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await report({ ...env, REQUEST_LIMITER: { limit: async () => ({ success: false }) } }, { barcode: CODE })).status).toBe(429);
    expect((await report({}, { barcode: CODE })).status).toBe(503);
    expect((await report(env, { barcode: CODE, pad: 'x'.repeat(3000) })).status).toBe(413);
  });
});

describe('같은 날의 두 정보 중 엄격한 쪽(독립 리뷰 16-4)', () => {
  const maxim = PRODUCTS.find((p) => p.id === 'p-maxim-mocha')!;
  const plain = { ...maxim, rawIngredients: '정제수', allergyStatement: '', crossContaminationText: '' };
  const cross = { ...plain, crossContaminationText: '우유를 사용한 제품과 같은 시설에서 제조' };
  it('유제품, 교차오염 문구, 없음을 구분한다', () => expect([maxim, cross, plain].map(dairyStrictness)).toEqual([2, 1, 0]));
  test.each([['교차오염 문구만', cross], ['유제품 없음', plain]])('%s 있는 서버 정보가 내장 정보의 차단을 약하게 하지 않는다', (_, server) => expect(newerProduct(server, maxim)).toBe(maxim));
  it('교차오염 문구가 있는 내장 정보를 문구가 없는 서버 정보가 바꾸지 않는다', () => expect(newerProduct(plain, cross)).toBe(cross));
  it('서버 정보가 더 엄격하거나 같으면 서버 정보를 쓴다', () => {
    expect(newerProduct(maxim, cross)).toBe(maxim);
    const same = { ...cross };
    expect(newerProduct(same, cross)).toBe(same);
  });
});
