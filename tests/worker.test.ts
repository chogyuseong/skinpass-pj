import { readFileSync } from 'node:fs';
import { getRepository } from '../src/worker/repository/index.ts';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { D1Database } from '@cloudflare/workers-types';
import { afterEach, describe, expect, it, test, vi } from 'vitest';
import { fetchProduct, lookupBarcode, reconcile, searchProducts } from '../src/client/lib/api.ts';
import { PRODUCTS } from '../src/shared/data/seedData.ts';
import { dairyVerdict, todayInKorea } from '../src/shared/engine/dairyVerdict.ts';
import { analyzeProduct, cleanOnly, isDairyBlocked } from '../src/shared/engine/productAnalysis.ts';
import { matchProductsByInitials } from '../src/shared/engine/search.ts';
import { DEFAULT_PROFILE, productSchema, type Product } from '../src/shared/types/domain.ts';
import app, { type Env } from '../src/worker/index.ts';

const sql = (name: string) => readFileSync(new URL(`../db/${name}.sql`, import.meta.url), 'utf8');
function fakeD1(...scripts: string[]): D1Database {
  const db = new DatabaseSync(':memory:');
  scripts.forEach((s) => db.exec(s));
  return {
    prepare: (query: string) => ({
      bind: (...args: SQLInputValue[]) => ({
        first: async () => db.prepare(query).get(...args) ?? null,
        all: async () => ({ results: db.prepare(query).all(...args) }),
        run: async () => ({ meta: { changes: Number(db.prepare(query).run(...args).changes) } }),
      }),
    }),
  } as unknown as D1Database;
}

const BASE = 'https://skinpass.example';
const get = (path: string, env: Env = {}) => app.request(BASE + path, {}, env);
const post = (path: string, body: unknown, env: Env = {}, headers: Record<string, string> = {}) =>
  app.request(BASE + path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', ...headers } }, env);
const image = { imageBase64: '/9j/4AAQSkZJRg==', mimeType: 'image/jpeg', profile: DEFAULT_PROFILE };
const KEY: Env = { GEMINI_API_KEY: 'secret-key', PHOTO_SCAN: 'on' };
const extracted = {
  isFoodLabel: true, productName: '초코 과자', rawIngredientsText: '밀가루, 설탕, 탈지분유', ingredients: ['밀가루', '설탕', '탈지분유'],
  allergyStatement: '밀, 우유 함유', crossContaminationText: '',
  nutrition: { sugarGrams: 20, transFatGrams: 0, carbsGrams: 30, fiberGrams: null },
};
const gemini = (payload: unknown, status = 200) => {
  const mock = vi.fn<typeof fetch>(async () =>
    Response.json({ candidates: [{ content: { parts: [{ text: typeof payload === 'string' ? payload : JSON.stringify(payload) }] } }] }, { status }));
  vi.stubGlobal('fetch', mock);
  return mock;
};
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe.each<[string, Env]>([
  ['내장 데이터', {}],
  ['D1', { DB: fakeD1(sql('schema'), sql('seed')) }],
  ['마이그레이션 전 D1', { DB: fakeD1() }],
])('조회 API: %s', (_, env) => {
  it('바코드로 상품과 대체품을 찾는다', async () => {
    const res = await get('/api/products/barcode/8801037006391', env);
    expect(await res.json()).toMatchObject({ product: PRODUCTS.find((p) => p.id === 'p-maxim-mocha'), alternatives: [{ id: 'p-americano' }] });
  });
  it('ID로 상품과 대체품을 찾는다', async () => {
    expect(await (await get('/api/products/id/p-maxim-mocha', env)).json()).toMatchObject({ product: { id: 'p-maxim-mocha' }, alternatives: [{ id: 'p-americano' }] });
    expect((await get('/api/products/id/none', env)).status).toBe(404);
    expect((await get('/api/products/id/%27%3B--', env)).status).toBe(400);
  });
  it('조회 결과를 캐시하지 않게 한다', async () =>
    expect((await get('/api/products/id/p-maxim-mocha', env)).headers.get('cache-control')).toBe('no-store'));
  it('없는 바코드는 404, 잘못된 형식은 400', async () => {
    expect((await get('/api/products/barcode/8800000000000', env)).status).toBe(404);
    expect((await get('/api/products/barcode/abc', env)).status).toBe(400);
  });
  test.each([['신라면', 1], ['신라면블랙', 1], ['남양', 1], ['%', 1], ['_', 0], ["' OR 1=1 --", 0]])('검색 %s -> %i개', async (q, count) => {
    const { products } = await (await get(`/api/products/search?q=${encodeURIComponent(q)}`, env)).json() as { products: unknown[] };
    expect(products).toHaveLength(count);
  });
  test.each([['almond', ['p-almond', 'p-hbaf-wasabi', 'p-type-almond-breeze', 'p-type-almond-choco', 'p-type-honey-butter-almond']], ['ㅅㄹㅁ', ['p-shilla-white-bread', 'p-shin-black']], ['zzzz', []], ['바나나우유', ['p-type-banana-milk']], ['우유', ['p-choco-emong', 'p-homerunball-melon', 'p-type-banana-milk', 'p-type-coffee-milk', 'p-type-lowfat-milk', 'p-type-milk-bread', 'p-type-strawberry-milk', 'p-type-white-milk', 'p-yonsei-vitamin']]])('별칭·초성 검색 %s은 내장 상품의 서버 정보를 돌려준다', async (q, ids) => {
    const { products } = await (await get(`/api/products/search?q=${encodeURIComponent(q)}`, env)).json() as { products: { id: string }[] };
    expect(products.map((p) => p.id).sort()).toEqual(ids);
  });
  it('"우유" 검색에는 우유가 없는 상품(두유, 아몬드 음료 등)이 섞이지 않는다(QA-04)', async () => {
    const { products } = await (await get(`/api/products/search?q=${encodeURIComponent('우유')}`, env)).json() as { products: Product[] };
    expect(products.length).toBeGreaterThan(0);
    for (const p of products) expect([p.id, isDairyBlocked(p)]).toEqual([p.id, true]);
  });
  it('한글 별칭으로 찾은 상품도 D1의 최신 우유 판정을 돌려준다(QA-04)', async () => {
    const db = { DB: fakeD1(sql('schema'), sql('seed'), "UPDATE products SET milk_on_label = 1, verified_on = '2026-11-30' WHERE id = 'p-type-banana-milk'") };
    const found = await (await get(`/api/products/search?q=${encodeURIComponent('바나나우유')}`, db)).json() as { products: { id: string; milkOnLabel: boolean | null }[] };
    expect(found.products.map((p) => [p.id, p.milkOnLabel])).toEqual([['p-type-banana-milk', true]]);
  });
  it('시드 ID가 아닌 다른 ID로 저장된 우유 있음도 영문 검색과 ID 조회에서 찾는다(독립 리뷰 13-1)', async () => {
    // 시드에 들어오기 전에 검수된 상품은 D1에 b-바코드로 남아 있을 수 있다. ID로만 찾으면 그 행의 우유 있음을 놓친다.
    const db = { DB: fakeD1(sql('schema'), sql('seed'), "UPDATE products SET id = 'b-8801056055202', milk_on_label = 1, verified_on = '2026-11-30' WHERE id = 'p-trevi'") };
    const found = await (await get('/api/products/search?q=trevi', db)).json() as { products: { id: string; milkOnLabel: boolean | null }[] };
    expect(found.products.map((p) => [p.id, p.milkOnLabel])).toEqual([['b-8801056055202', true]]);
    const one = await (await get('/api/products/id/p-trevi', db)).json() as { product: { id: string; milkOnLabel: boolean | null } };
    expect([one.product.id, one.product.milkOnLabel]).toEqual(['b-8801056055202', true]);
    // 내장 상품이 아닌 ID는 전처럼 ID로만 찾는다.
    expect((await get('/api/products/id/p-nope', db)).status).toBe(404);
  });
  it('검색이 몰리면 429로 답한다(QA-16)', async () =>
    expect((await get('/api/products/search?q=a', { ...env, SEARCH_LIMITER: { limit: async () => ({ success: false }) } })).status).toBe(429));
  test.each([['', 118], ['?category=chicken', 22], ['?trapsOnly=true&category=bakery', 20], ['?q=스타벅스', 15]])('외식 %s -> %i개', async (query, count) => {
    const { menus } = await (await get(`/api/franchises${query}`, env)).json() as { menus: unknown[] };
    expect(menus).toHaveLength(count);
  });
  it('잘못된 분류는 400', async () => expect((await get('/api/franchises?category=x', env)).status).toBe(400));
});

it('긴 한글 검색어에 LIKE를 쓰지 않는다', () =>
  expect(readFileSync(new URL('../src/worker/repository/d1.ts', import.meta.url), 'utf8')).not.toMatch(/\bLIKE\b/));
it('테이블 누락이 아닌 D1 오류는 내장 데이터로 숨기지 않는다', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const DB = { prepare: () => { throw new Error('D1 down'); } } as unknown as D1Database;
  const res = await get('/api/franchises', { DB });
  expect(res.status).toBe(500);
  expect(await res.text()).not.toContain('D1 down');
});

describe('POST /api/scan/vision', () => {
  it('추출 결과를 엔진으로 채점한다', async () => {
    const mock = gemini(extracted);
    const res = await post('/api/scan/vision', image, KEY);
    expect(res.status).toBe(200);
    const body = await res.json() as { result: { axes: object }; alternatives: unknown[] };
    expect(body.result.axes).toEqual({ dairy: 29, sugar: 28, carb: 20, fat: 0 });
    expect(body.alternatives.length).toBeGreaterThan(0);
    const [url, init] = mock.mock.calls[0]!;
    expect(String(url)).not.toContain('secret-key');
    expect(new Headers(init!.headers).get('x-goog-api-key')).toBe('secret-key');
    expect(JSON.parse(String(init!.body)).generationConfig).toMatchObject({ responseMimeType: 'application/json', responseSchema: { type: 'OBJECT' } });
  });
  it('모델이 점수를 끼워 넣어도 무시한다', async () => {
    gemini({ ...extracted, totalScore: 0, grade: 'CLEAN' });
    const body = await (await post('/api/scan/vision', image, KEY)).json() as { result: { totalScore: number }; extracted: object };
    expect(body.result.totalScore).toBe(92);
    expect(body.extracted).not.toHaveProperty('totalScore');
  });
  it('모델 이름을 설정으로 바꿀 수 있다', async () => {
    const mock = gemini(extracted);
    await post('/api/scan/vision', image, { ...KEY, GEMINI_MODEL: 'gemini-3.5-flash' });
    expect(String(mock.mock.calls[0]![0])).toContain('/gemini-3.5-flash:generateContent');
  });
  test.each([['라벨이 아님', { ...extracted, isFoodLabel: false }], ['근거가 빔', { ...extracted, ingredients: [], rawIngredientsText: '', allergyStatement: '', nutrition: { sugarGrams: null, transFatGrams: null, carbsGrams: null, fiberGrams: null } }]])(
    '%s이면 422', async (_, payload) => {
      gemini(payload);
      const res = await post('/api/scan/vision', image, KEY);
      expect(res.status).toBe(422);
      expect(await res.json()).toMatchObject({ message: '원재료명이나 영양성분표가 잘 보이도록 가까이서 다시 촬영해 주세요' });
    });
  test.each([['깨진 JSON', '{"isFood'], ['누락된 필드', { isFoodLabel: true }], ['음수 영양', { ...extracted, nutrition: { ...extracted.nutrition, sugarGrams: -3 } }], ['과도한 길이', { ...extracted, rawIngredientsText: '가'.repeat(9000) }]])(
    '%s은 502', async (_, payload) => {
      gemini(payload);
      expect((await post('/api/scan/vision', image, KEY)).status).toBe(502);
    });
  it('외부 오류 내용과 키를 노출하지 않는다', async () => {
    gemini('secret-key upstream detail', 500);
    const res = await post('/api/scan/vision', image, KEY);
    expect(res.status).toBe(502);
    expect(await res.text()).not.toMatch(/secret-key|upstream/);
  });
  it('8초가 지나면 요청을 끊고 504', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn((_url: string, init: RequestInit) =>
      new Promise((_, reject) => init.signal!.addEventListener('abort', () => reject(init.signal!.reason)))));
    const pending = Promise.resolve(post('/api/scan/vision', image, KEY));
    let settled = false;
    void pending.then(() => { settled = true; });
    await vi.advanceTimersByTimeAsync(7900);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect((await pending).status).toBe(504);
  });
  it('키가 없으면 503이고 외부 호출이 없다', async () => {
    const mock = gemini(extracted);
    expect((await post('/api/scan/vision', image, { PHOTO_SCAN: 'on' })).status).toBe(503);
    expect(mock).not.toHaveBeenCalled();
  });
  test.each([['형식', { ...image, mimeType: 'image/svg+xml' }], ['base64', { ...image, imageBase64: '<script>' }], ['프로필', { ...image, profile: {} }], ['빈 본문', {}]])(
    '잘못된 %s은 400', async (_, body) => expect((await post('/api/scan/vision', body, KEY)).status).toBe(400));
  it('큰 이미지는 413', async () => expect((await post('/api/scan/vision', { ...image, imageBase64: 'A'.repeat(3_000_000) }, KEY)).status).toBe(413));
  it('다른 출처의 요청은 403', async () => {
    const mock = gemini(extracted);
    expect((await post('/api/scan/vision', image, KEY, { origin: 'https://evil.example' })).status).toBe(403);
    expect(mock).not.toHaveBeenCalled();
    expect((await post('/api/scan/vision', image, KEY, { origin: BASE })).status).toBe(200);
    expect((await post('/api/scan/vision', image, KEY, { origin: 'http://localhost:5173' })).status).toBe(403);
  });
  it('키가 없어도 호출 한도를 먼저 검사한다', async () =>
    expect((await post('/api/scan/vision', image, { PHOTO_SCAN: 'on', SCAN_LIMITER: { limit: async () => ({ success: false }) } })).status).toBe(429));
  it('호출 한도를 넘으면 429', async () => {
    const mock = gemini(extracted);
    expect((await post('/api/scan/vision', image, { ...KEY, SCAN_LIMITER: { limit: async () => ({ success: false }) } })).status).toBe(429);
    expect(mock).not.toHaveBeenCalled();
  });
});

describe('판독 결과의 대체품은 D1을 따른다', () => {
  const changed = () => ({ DB: fakeD1(sql('schema'), sql('seed'), "UPDATE products SET allergy_statement='우유 함유' WHERE id='p-dark-choco'; UPDATE products SET name='바뀐 아몬드' WHERE id='p-almond'; UPDATE products SET barcode='8801000000005' WHERE id='p-almond'; UPDATE products SET milk_on_label=0, verified_on=date('now','-1 day')") });
  it('촬영 판독', async () => {
    gemini(extracted);
    const { alternatives } = await (await post('/api/scan/vision', { ...image, profile: { ...DEFAULT_PROFILE, strictDairyFree: true } }, { ...KEY, ...changed() })).json() as { alternatives: { id: string; name: string }[] };
    expect(alternatives.map((a) => a.id)).not.toContain('p-dark-choco');
    expect(alternatives.find((a) => a.id === 'p-almond')?.name).toBe('바뀐 아몬드');
  });
  it('예시 상품', async () => {
    const res = await post('/api/scan/sample', { sampleId: 'p-dark-choco', profile: { ...DEFAULT_PROFILE, strictDairyFree: true } }, changed());
    expect(await res.json()).toMatchObject({ result: { grade: 'DAIRY_BLOCKED' } });
  });
});

describe('POST /api/scan/sample', () => {
  it('키 없이 예시 상품을 채점한다', async () => {
    const res = await post('/api/scan/sample', { sampleId: 'p-dark-choco', profile: { ...DEFAULT_PROFILE, strictDairyFree: true } });
    expect(await res.json()).toMatchObject({ result: { axes: { dairy: 0 }, grade: 'CLEAN' } });
  });
  it('없는 예시는 404', async () => expect((await post('/api/scan/sample', { sampleId: 'x', profile: DEFAULT_PROFILE })).status).toBe(404));
});

test.each([[{}], [{ PHOTO_SCAN: 'off' }], [{ PHOTO_SCAN: 'true' }]])('사진 판독이 꺼져 있으면(%j) 키가 있어도 외부로 보내지 않는다', async (flag) => {
  const mock = gemini(extracted);
  expect((await post('/api/scan/vision', image, { GEMINI_API_KEY: 'k', ...flag })).status).toBe(503);
  expect(mock).not.toHaveBeenCalled();
});

describe('POST /api/requests', () => {
  const code = '8801037006391';
  const fresh = () => ({ DB: fakeD1(sql('schema')) });
  const rows = async (env: Env) => (await env.DB!.prepare('SELECT * FROM product_requests').bind().all()).results as Record<string, unknown>[];
  it('바코드와 횟수만 저장한다', async () => {
    const env = fresh();
    for (let i = 0; i < 2; i++) expect((await post('/api/requests', { barcode: code, name: '개인 메모' }, env)).status).toBe(200);
    const [row] = await rows(env);
    expect(Object.keys(row!).sort()).toEqual(['barcode', 'first_requested_on', 'last_requested_on', 'request_count']);
    expect(row).toMatchObject({ barcode: code, request_count: 2 });
    expect(row!.last_requested_on).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
  test.each(['8801037006392', '123', 'abc', "1'; DROP TABLE products;--", ''])('잘못된 바코드 %j는 400', async (barcode) => {
    const env = fresh();
    expect((await post('/api/requests', { barcode }, env)).status).toBe(400);
    expect(await rows(env)).toEqual([]);
  });
  it('UPC-A는 EAN-13으로 맞춘다', async () => {
    const env = fresh();
    await post('/api/requests', { barcode: '036000291452' }, env);
    expect((await rows(env))[0]!.barcode).toBe('0036000291452');
  });
  it('상한에 닿으면 새 바코드는 받지 않고 기존 바코드만 센다', async () => {
    const env = { DB: fakeD1(sql('schema'), `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 20000) INSERT INTO product_requests SELECT 'x' || i, 1, '2026-01-01', '2026-01-01' FROM n; UPDATE product_requests SET barcode='${code}' WHERE barcode='x1'`) };
    await post('/api/requests', { barcode: code }, env);
    expect((await post('/api/requests', { barcode: '8801019610905' }, env)).status).toBe(503);
    const all = await rows(env);
    expect(all).toHaveLength(20000);
    expect(all.find((r) => r.barcode === code)!.request_count).toBe(2);
  });
  it('다른 출처, 호출 한도, 저장소 없음을 거절한다', async () => {
    expect((await post('/api/requests', { barcode: code }, fresh(), { origin: 'https://evil.example' })).status).toBe(403);
    expect((await post('/api/requests', { barcode: code }, { ...fresh(), REQUEST_LIMITER: { limit: async () => ({ success: false }) } })).status).toBe(429);
    expect((await post('/api/requests', { barcode: code })).status).toBe(503);
    expect((await post('/api/requests', { barcode: code }, { DB: fakeD1() })).status).toBe(503);
  });
  it('큰 본문은 413', async () => expect((await post('/api/requests', { barcode: code, pad: 'a'.repeat(5000) }, fresh())).status).toBe(413));
});

it('보안 헤더를 붙인다', async () => {
  const res = await get('/api/health');
  expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  expect(res.headers.get('access-control-allow-origin')).toBeNull();
});

describe('같은 상품이 D1에서 두 행으로 나뉜 경우', () => {
  // 한 행은 시드 ID, 다른 행은 바코드를 갖는다. 정리 SQL(mergeDuplicate)이 돌기 전까지 이 상태일 수 있다.
  // 어느 길로 찾든 두 행 중 하나라도 '우유 있음'이면 '우유 있음'이어야 한다.
  const CODE = '8801056055202';
  type Found = { id: string; barcode: string | null; milkOnLabel: boolean | null };
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
  const row = (id: string, barcode: string | null, milk: number | null) =>
    `INSERT INTO products (id, barcode, name, brand, category, raw_ingredients, allergy_statement, source_note, milk_on_label, verified_on, updated_at) VALUES ('${id}', ${barcode ? `'${barcode}'` : 'NULL'}, '트레비 레몬', '롯데칠성음료', 'beverage', '정제수', '', '', ${milk ?? 'NULL'}, ${milk === null ? 'NULL' : `'${today}'`}, '${today}');`;
  const split = (idMilk: number | null, codeMilk: number | null, idBarcode: string | null = null): Env =>
    ({ DB: fakeD1(sql('schema'), sql('seed'), "DELETE FROM products WHERE id = 'p-trevi'; UPDATE products SET clean_alternative_ids = '[\"p-trevi\"]' WHERE id = 'p-maxim-mocha';", row('p-trevi', idBarcode, idMilk), row(`b-${CODE}`, CODE, codeMilk)) });
  const paths: [string, string, (body: { product?: Found; products?: Found[]; alternatives?: Found[] }) => Found[]][] = [
    ['바코드 스캔', `/api/products/barcode/${CODE}`, (b) => [b.product!]],
    ['시드 ID 조회', '/api/products/id/p-trevi', (b) => [b.product!]],
    ['다른 ID 조회', `/api/products/id/b-${CODE}`, (b) => [b.product!]],
    ['이름 검색', `/api/products/search?q=${encodeURIComponent('트레비')}`, (b) => b.products!],
    ['영문 검색', '/api/products/search?q=trevi', (b) => b.products!],
    ['초성 검색', `/api/products/search?q=${encodeURIComponent('ㅌㄹㅂ')}`, (b) => b.products!],
    ['대체품', '/api/products/id/p-maxim-mocha', (b) => b.alternatives!],
  ];
  const layouts: [string, Env][] = [
    ['바코드 행만 우유 있음', split(null, 1)],
    ['시드 ID 행만 우유 있음', split(1, null)],
    ['시드 ID 행은 우유 있음, 바코드 행은 우유 없음', split(1, 0)],
    ['시드 ID 행은 우유 없음, 바코드 행은 우유 있음', split(0, 1)],
    ['시드 ID 행이 다른 바코드를 갖고 우유 있음', split(1, 0, '8801000000005')],
    ['시드 ID 행이 다른 바코드를 갖고 바코드 행이 우유 있음', split(0, 1, '8801000000005')],
  ];
  test.each(layouts.flatMap(([layout, env]) => paths.map(([name, path, pick]) => [layout, name, path, pick, env] as const)))('%s: %s', async (_layout, _name, path, pick, env) => {
    const found = pick(await (await get(path, env)).json() as Parameters<typeof pick>[0]);
    expect(found.length).toBeGreaterThan(0);
    expect(found.map((p) => p.milkOnLabel)).toEqual(found.map(() => true));
  });
  it('다른 바코드를 가진 시드 ID 행을 그 바코드로 찾아도 우유 있음이다', async () =>
    expect((await (await get('/api/products/barcode/8801000000005', split(0, 1, '8801000000005'))).json() as { product: Found }).product.milkOnLabel).toBe(true));
  it('검색 결과에는 한 번만 나오고 바코드가 있는 행을 남긴다', async () => {
    const { products } = await (await get(`/api/products/search?q=${encodeURIComponent('트레비')}`, split(null, 1))).json() as { products: Found[] };
    expect(products.map((p) => [p.id, p.barcode])).toEqual([[`b-${CODE}`, CODE]]);
  });
  it('어느 행에도 우유 있음이 없으면 값을 바꾸지 않는다', async () => {
    expect((await (await get(`/api/products/barcode/${CODE}`, split(null, 0))).json() as { product: Found }).product.milkOnLabel).toBe(false);
    expect((await (await get('/api/products/id/p-trevi', split(null, 0))).json() as { product: Found }).product.milkOnLabel).toBeNull();
  });
  it('한 결과에 여러 상품이 있어도 나뉜 상품에만 옮긴다', async () => {
    const DB = fakeD1(sql('schema'), sql('seed'), "DELETE FROM products WHERE id = 'p-trevi'; UPDATE products SET clean_alternative_ids = '[\"p-trevi\",\"p-maeil-soy\"]' WHERE id = 'p-maxim-mocha';", row('p-trevi', null, null), row(`b-${CODE}`, CODE, 1));
    const { alternatives } = await (await get('/api/products/id/p-maxim-mocha', { DB })).json() as { alternatives: Found[] };
    expect(Object.fromEntries(alternatives.map((p) => [p.id, p.milkOnLabel]))).toEqual({ 'p-trevi': true, 'p-maeil-soy': null });
  });
  it('다른 상품의 우유 있음은 옮기지 않는다', async () => {
    const env = { DB: fakeD1(sql('schema'), sql('seed'), "UPDATE products SET milk_on_label = 1, verified_on = '2026-11-30' WHERE id = 'p-maeil-soy'") };
    expect((await (await get('/api/products/id/p-trevi', env)).json() as { product: Found }).product.milkOnLabel).toBeNull();
    expect((await (await get('/api/products/id/p-almond', env)).json() as { product: Found }).product.milkOnLabel).toBeNull();
  });
});

// 열네 번째 독립 리뷰. 조회 결과를 앱이 받는 것과 같은 길(reconcile, dairyVerdict)로 확인한다.
describe('나뉜 행: ID와 바코드가 서로 다른 상품을 가리키거나 검수 값이 섞인 경우(독립 리뷰 14)', () => {
  const CODE = '8801056055202'; // 트레비(p-trevi)
  const SOY = '8801121768440'; // 매일두유(p-maeil-soy)
  const OTHER = '8801000000005'; // 내장 상품이 아닌 바코드
  const today = todayInKorea();
  const strict = { ...DEFAULT_PROFILE, strictDairyFree: true };
  const row = (id: string, barcode: string | null, milk: number | null, o: { name?: string; allergy?: string; on?: string; updated?: string } = {}) =>
    `INSERT INTO products (id, barcode, name, brand, category, raw_ingredients, allergy_statement, source_note, milk_on_label, verified_on, updated_at) VALUES ('${id}', ${barcode ? `'${barcode}'` : 'NULL'}, '${o.name ?? '트레비 레몬'}', '롯데', 'beverage', '정제수', '${o.allergy ?? ''}', '', ${milk ?? 'NULL'}, ${milk === null ? 'NULL' : `'${o.on ?? today}'`}, '${o.updated ?? today}');`;
  const make = (...rows: string[]): Env => ({ DB: fakeD1(sql('schema'), sql('seed'), "DELETE FROM products WHERE id IN ('p-trevi', 'p-maeil-soy', 'p-type-almond-breeze', 'p-almond');", ...rows) });
  const read = async (path: string, env: Env) => {
    const res = await get(path, env);
    return { status: res.status, body: await res.json() as { product: Product; products: Product[]; alternatives: Product[] } };
  };
  const scan = async (env: Env) => reconcile((await read(`/api/products/barcode/${CODE}`, env)).body.product);
  const search = async (q: string, env: Env) => (await read(`/api/products/search?q=${encodeURIComponent(q)}`, env)).body.products;
  const status = (p: Product) => dairyVerdict(analyzeProduct(p, strict), p, { profile: strict, byBarcode: p.barcode === CODE }).status;

  it('시드 ID의 행이 다른 내장 상품의 바코드를 가져도 우유 있음을 놓치지 않는다', async () =>
    expect(status(await scan(make(row('p-trevi', SOY, 1), row(`b-${CODE}`, CODE, 0))))).toBe('present'));
  it('바코드의 행이 바코드 없는 내장 상품의 ID를 가져도 우유 있음을 놓치지 않는다', async () =>
    expect(status(await scan(make(row('p-trevi', null, 1), row('p-type-almond-breeze', CODE, 0))))).toBe('present'));
  it('그런 상품을 대체품으로 추천하지 않는다', async () => {
    const env = make(row('p-trevi', SOY, 0), row(`b-${CODE}`, CODE, 1), "UPDATE products SET clean_alternative_ids = '[\"p-trevi\"]' WHERE id = 'p-maxim-mocha'");
    const { alternatives } = (await read('/api/products/id/p-maxim-mocha', env)).body;
    expect(alternatives).toHaveLength(1);
    expect(cleanOnly(alternatives.map(reconcile), strict)).toEqual([]);
  });
  it('두 행의 어떤 조합에서도 우유 있음이 남는다(전수 확인)', async () => {
    const missed: string[] = [];
    let count = 0;
    for (const a of ['p-trevi', 'p-maeil-soy', 'p-type-almond-breeze', 'b-x']) for (const b of ['p-trevi', 'p-maeil-soy', 'p-type-almond-breeze', 'b-x'])
      for (const x of [null, CODE, SOY, OTHER]) for (const y of [null, CODE, SOY, OTHER]) for (const milk of [null, 0]) {
        // 두 행 모두 트레비를 가리키는 조합만 본다.
        if (a === b || (x !== null && x === y) || !(a === 'p-trevi' || x === CODE) || !(b === 'p-trevi' || y === CODE)) continue;
        const env = make(row(a, x, 1), row(b, y, milk));
        for (const path of [`/api/products/barcode/${CODE}`, '/api/products/id/p-trevi', '/api/products/search?q=trevi']) {
          const { status: code, body } = await read(path, env);
          const list = code === 200 ? (body.products ?? [body.product]) : [];
          count += 1;
          if (!list.some((p) => p.milkOnLabel === true)) missed.push(`${a} ${x} | ${b} ${y} ${milk} ${path}`);
        }
      }
    expect(count).toBeGreaterThan(30);
    expect(missed).toEqual([]);
  });
  it('검색에서 유제품이 적힌 행을 숨기지 않는다', async () => {
    const found = await search('트레비', make(row('p-trevi', null, null, { allergy: '우유 함유' }), row(`b-${CODE}`, CODE, null)));
    expect(found.map(reconcile).some(isDairyBlocked)).toBe(true);
  });
  it('다른 행에 유제품이 적혀 있으면 우유 없음 검수를 인정하지 않는다', async () =>
    expect(status(await scan(make(row('p-trevi', null, null, { allergy: '우유 함유' }), row(`b-${CODE}`, CODE, 0))))).toBe('unverified'));
  it('다른 행에 유제품이 없으면 우유 없음 검수를 그대로 둔다', async () =>
    expect(status(await scan(make(row('p-trevi', null, null), row(`b-${CODE}`, CODE, 0))))).toBe('absent'));
  it('옮겨 온 우유 있음의 날짜도 함께 옮긴다', async () =>
    expect((await scan(make(row('p-trevi', null, 1, { on: '2026-11-20' }), row(`b-${CODE}`, CODE, null)))).verifiedOn).toBe('2026-11-20'));
  test.each([['옮겨 온 행', null], ['그 행 자신', CODE]])('검수 날짜의 형식이 틀려도 앱이 응답을 버리지 않는다: %s', async (_, barcode) => {
    const rows = [row('p-trevi', barcode, 1, { on: '2026.12.01' }), ...(barcode ? [] : [row(`b-${CODE}`, CODE, null)])];
    const { product } = (await read(`/api/products/barcode/${CODE}`, make(...rows))).body;
    expect(productSchema.safeParse(product).success).toBe(true);
    expect(product).toMatchObject({ milkOnLabel: true, verifiedOn: null });
  });
  it('이름과 별칭으로 함께 찾은 같은 상품은 한 번만 나온다', async () =>
    expect((await search('trevi', make(row('p-trevi', null, null), row(`b-${CODE}`, CODE, 1, { name: 'Trevi Lemon' })))).map((p) => p.id)).toEqual([`b-${CODE}`]));
  it('ID와 바코드 양쪽으로 찾은 행은 한 번만 나온다', async () => {
    const env = make(row('p-type-almond-breeze', CODE, null, { name: '아몬드브리즈' }), row('p-maeil-soy', SOY, null));
    for (const q of ['ㅂㄹ', 'ㅅㅇ']) {
      const ids = (await search(q, env)).map((p) => p.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });
  it('이름과 별칭 양쪽에 걸린 같은 행은 한 번만 나온다', async () =>
    expect((await search('trevi', make(row('p-trevi', CODE, null, { name: 'Trevi Lemon' })))).map((p) => p.id)).toEqual(['p-trevi']));
  it('이름으로 찾은 행이 별칭으로 찾은 행보다 앞에 나온다', async () => {
    const ids = (await search('almond', make(row('p-almond', null, null, { name: '로스티드' }), row('b-y', OTHER, null, { name: 'Almond Bar' })))).map((p) => p.id);
    // 이름으로 찾은 b-y가 맨 앞이고, 별칭으로 찾은 내장 상품(p-almond 등)은 그 뒤에 온다.
    expect(ids[0]).toBe('b-y');
    expect(ids.slice(1)).toContain('p-almond');
  });
  it('여러 상품 중 일부만 다른 ID로 저장돼 있어도 모두 찾는다', async () => {
    // 'ㅁㅇ'은 매일두유에, 'ㄹㅁ'은 트레비 레몬에 걸린다. 둘 다 걸리는 초성을 골라 한쪽만 b-바코드로 저장한다.
    const both = [...'ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎ'].flatMap((x, _, all) => all.map((y) => x + y)).find((q) => {
      const ids = matchProductsByInitials(PRODUCTS, q).map((p) => p.id);
      return ids.length > 1 && ids.includes('p-trevi');
    })!;
    expect(both).toBeDefined();
    const found = await search(both, make(row(`b-${CODE}`, CODE, 1, { name: 'x' })));
    expect(found.find((p) => p.barcode === CODE)?.milkOnLabel).toBe(true);
    expect(found.length).toBeGreaterThan(1);
  });
  it('시드에 없는 상품은 서로 무관하므로 바코드가 없어도 검색에서 숨기지 않는다', async () =>
    expect((await search('트레비', make(row('x-1', null, null), row('x-2', OTHER, null)))).map((p) => p.id).sort()).toEqual(['x-1', 'x-2']));
  it('바코드 없는 행이 하나뿐이면 검색에서 숨기지 않는다', async () =>
    expect((await search('트레비', make(row('p-trevi', null, null)))).map((p) => p.id)).toEqual(['p-trevi']));
  it('바코드로 찾은 행이 다른 내장 상품이면 그 상품으로 바꿔 보여 주지 않는다', async () =>
    expect((await read('/api/products/id/p-trevi', make(row('p-almond', CODE, null, { name: '로스티드 아몬드' })))).status).toBe(404));
  it('그 행에 우유 있음이 있으면 내용은 내장 상품 그대로 두고 우유 있음만 전한다', async () => {
    const { product } = (await read('/api/products/id/p-trevi', make(row('p-almond', CODE, 1, { name: '로스티드 아몬드' })))).body;
    expect(product).toMatchObject({ id: 'p-trevi', name: '트레비 레몬', milkOnLabel: true, verifiedOn: today });
  });
  it.each([[1, 0], [0, 1]])('앱의 검색 결과에서 같은 상품으로 합쳐진 행은 한 번만, 우유 있음 쪽으로 나온다(%i, %i)', async (a, b) => {
    const same = { ...PRODUCTS.find((p) => p.id === 'p-trevi')!, updatedAt: today };
    const rows = [{ ...same, milkOnLabel: a === 1 ? true : null, verifiedOn: null }, { ...same, milkOnLabel: b === 1 ? true : null, verifiedOn: null }];
    vi.stubGlobal('fetch', async () => Response.json({ products: rows }));
    expect((await searchProducts('트레비')).products.map((p) => [p.id, p.milkOnLabel])).toEqual([['p-trevi', true]]);
  });

  // ── 열다섯 번째 독립 리뷰 ──
  const MAXIM = '8801037006391';
  const trevi = PRODUCTS.find((p) => p.id === 'p-trevi')!;
  /** 앱이 바코드를 비췄을 때와 같은 길. 서버가 404면 null(앱은 내장 정보를 그대로 쓴다). */
  const appScan = async (env: Env, code = CODE) => {
    vi.stubGlobal('fetch', async (path: string) => get(path, env));
    return (await (await lookupBarcode(code)).refresh!())?.product ?? null;
  };
  const appOpen = async (env: Env, id: string) => {
    vi.stubGlobal('fetch', async (path: string) => get(path, env));
    return (await fetchProduct(id))?.product ?? null;
  };
  test.each([['다른 바코드', OTHER], ['바코드 없음', null]])('바코드의 행이 없어도 시드 ID 행의 우유 있음을 전한다: %s(15-1)', async (_, barcode) => {
    const found = await appScan(make(row('p-trevi', barcode, 1, { on: '2026-11-20' })));
    expect(found).toMatchObject({ id: 'p-trevi', barcode: CODE, milkOnLabel: true, verifiedOn: '2026-11-20' });
  });
  it('바코드의 행이 없고 시드 ID 행이 우유 있음이 아니면 전과 같이 404다(15-1)', async () => {
    for (const milk of [0, null]) expect((await read(`/api/products/barcode/${CODE}`, make(row('p-trevi', OTHER, milk)))).status).toBe(404);
  });
  it('앱은 바코드보다 ID가 같은 내장 상품을 먼저 본다(15-2)', async () => {
    const env = make(row('p-trevi', SOY, 1, { updated: '2026-01-01' }));
    expect(await appOpen(env, 'p-trevi')).toMatchObject({ id: 'p-trevi', name: '트레비 레몬', milkOnLabel: true });
    expect((await searchProducts('trevi')).products.map((p) => [p.id, p.milkOnLabel])).toEqual([['p-trevi', true]]);
  });
  it('바코드가 다른 내장 상품의 것이면 그 상품의 이름으로 우유 표시 없음이 나오지 않는다(15-3)', async () => {
    const found = await appScan(make("DELETE FROM products WHERE id = 'p-maxim-mocha';", row('p-trevi', MAXIM, 0)), MAXIM);
    // 서버가 답하지 않으면 앱은 내장 맥심(카제인, 차단)을 그대로 보여 준다.
    expect(found).toBeNull();
  });
  it('그런 행의 검수로 대체품을 추천하지 않는다(15-3)', async () => {
    const env = make(row('p-type-almond-breeze', CODE, 0), "UPDATE products SET clean_alternative_ids = '[\"p-type-almond-breeze\"]' WHERE id = 'p-maxim-mocha'");
    const { alternatives } = (await read('/api/products/id/p-maxim-mocha', env)).body;
    expect(alternatives.map((p) => [p.id, p.verifiedOn])).toEqual([['p-type-almond-breeze', null]]);
    expect(cleanOnly(alternatives.map(reconcile), strict)).toEqual([]);
  });
  it('내장 상품 하나만 가리키는 행의 우유 없음 검수는 그대로 인정한다(15-3)', async () => {
    const { product } = (await read('/api/products/id/p-type-almond-breeze', make(row('p-type-almond-breeze', OTHER, 0)))).body;
    expect(product).toMatchObject({ milkOnLabel: false, verifiedOn: today });
  });
  it('다른 내장 상품의 ID를 가진 행에 유제품이 적혀 있으면 버리지 않는다(15-5)', async () => {
    const env = make(row('p-almond', CODE, null, { allergy: '우유 함유' }));
    for (const path of ['/api/products/id/p-trevi', `/api/products/barcode/${CODE}`]) expect(isDairyBlocked((await read(path, env)).body.product)).toBe(true);
  });
  it('다른 내장 상품의 ID를 가진 행 때문에 관련 없는 상품을 숨기지 않는다(15-6)', async () => {
    const env = make(row('p-trevi', null, null), row('p-type-almond-breeze', CODE, null), "UPDATE products SET clean_alternative_ids = '[\"p-trevi\",\"p-type-almond-breeze\"]' WHERE id = 'p-maxim-mocha'");
    expect((await read('/api/products/id/p-maxim-mocha', env)).body.alternatives.map((p) => p.id).sort()).toEqual(['p-trevi', 'p-type-almond-breeze']);
  });
  it('다른 행의 교차오염 문구로도 우유 없음 검수를 거둔다(엄격한 쪽, 15-7)', async () => {
    const env = make(row('p-trevi', OTHER, null), `UPDATE products SET cross_contamination_text = '우유를 사용한 제품과 같은 시설에서 제조' WHERE id = 'p-trevi';`, row(`b-${CODE}`, CODE, 0));
    expect(status((await appScan(env))!)).toBe('unverified');
  });
  test.each(['2026.12.01', '2026-12-01 09:00:00', ''])('수정 날짜의 형식이 틀려도(%j) 우유 있음은 남고 우유 없음은 인정하지 않는다(15-8)', async (updated) => {
    expect((await appScan(make(row(`b-${CODE}`, CODE, 1, { updated }))))?.milkOnLabel).toBe(true);
    expect((await read(`/api/products/barcode/${CODE}`, make(row(`b-${CODE}`, CODE, 1, { updated })))).body.product).toMatchObject({ milkOnLabel: true, verifiedOn: today });
    expect((await read(`/api/products/barcode/${OTHER}`, make(row('x-1', OTHER, 0, { updated })))).body.product.verifiedOn).toBeNull();
  });
  it('원재료와 알레르기 표시가 비어도 우유 있음이면 차단으로 본다(15-9)', () =>
    expect(isDairyBlocked({ ...trevi, rawIngredients: '', allergyStatement: '', milkOnLabel: true })).toBe(true));

  it('교차오염 문구만 있는 다른 상품의 행이 내장 상품의 차단을 약하게 하지 않는다', async () => {
    const env = make("DELETE FROM products WHERE id = 'p-maxim-mocha';", row('p-almond', MAXIM, 0), "UPDATE products SET cross_contamination_text = '우유를 사용한 제품과 같은 시설에서 제조' WHERE id = 'p-almond'");
    for (const path of ['/api/products/id/p-maxim-mocha', `/api/products/barcode/${MAXIM}`]) expect((await read(path, env)).status).toBe(404);
  });
  it('다른 상품의 행이 내장 정보보다 오래됐으면 쓰지 않는다', async () =>
    expect((await read('/api/products/id/p-trevi', make(row('p-almond', CODE, null, { allergy: '우유 함유', updated: '2026-01-01' })))).status).toBe(404));
  it('채점할 수 없는 행 때문에 우유 있음 행을 검색에서 숨기지 않는다', async () => {
    const env = make(row('p-trevi', null, 1), row('b-x', CODE, 0), "UPDATE products SET raw_ingredients = '' WHERE id = 'b-x'");
    expect((await search('트레비', env)).map((p) => p.id).sort()).toEqual(['b-x', 'p-trevi']);
  });

  // 리뷰어가 "고친 것을 되돌려도 통과한다"고 확인한 조건들(15-12)
  it('여러 상품을 바코드로 다시 찾을 때 우유 있음이 그 상품에만 붙는다', async () => {
    // 맥심과 트레비를 함께 찾는 검색어가 없을 수 있어, 두 글자 초성 중 여러 상품이 걸리는 것을 모두 돌려 본다.
    const env = make("DELETE FROM products WHERE id = 'p-maxim-mocha';", row('p-almond', CODE, 1), row('p-americano-x', MAXIM, null));
    for (const x of 'ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎ') for (const y of 'ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎ') {
      for (const p of await search(x + y, env)) if (p.milkOnLabel === true) expect(['p-trevi', 'p-almond']).toContain(p.id);
    }
    // 바코드로 다시 찾을 상품이 둘 이상이고, 뒤의 것에만 우유 있음이 있는 경우
    const pair = [...'ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎ'].flatMap((a, _, all) => all.map((b) => a + b)).find((q) => {
      const hit = matchProductsByInitials(PRODUCTS, q).filter((p) => p.barcode !== null);
      return hit.length > 1;
    })!;
    const [first, second] = matchProductsByInitials(PRODUCTS, pair).filter((p) => p.barcode !== null);
    const crossed = { DB: fakeD1(sql('schema'), sql('seed'), `DELETE FROM products WHERE id IN ('${first!.id}', '${second!.id}', 'p-almond', 'p-type-almond-breeze');`, row('p-almond', second!.barcode, 1, { name: 'x' }), row('b-first', first!.barcode, null, { name: 'x' })) };
    const found = await search(pair, crossed);
    expect(found.find((p) => p.id === second!.id)?.milkOnLabel).toBe(true);
    expect(found.find((p) => p.id === first!.id)).toBeUndefined();
    expect(found.find((p) => p.id === 'b-first')?.milkOnLabel).toBeNull();
  });
  // 리뷰어가 "고친 것을 되돌려도 통과한다"고 확인한 조건들(16-4)
  it('다른 ID로 저장된 행도 ID 조회에서 신고되거나 유효기간이 지난 검수를 거둔다', async () => {
    const reported = make(row(`b-${CODE}`, CODE, 0), `INSERT INTO label_reports VALUES ('${CODE}', 1, '${today}', '${today}');`);
    expect((await read('/api/products/id/p-trevi', reported)).body.product.verifiedOn).toBeNull();
    expect((await read('/api/products/id/p-trevi', make(row(`b-${CODE}`, CODE, 0, { on: '2025-01-01' })))).body.product.verifiedOn).toBeNull();
    expect((await read('/api/products/id/p-trevi', make(row(`b-${CODE}`, CODE, 0)))).body.product.verifiedOn).toBe(today);
  });
  it('다른 상품의 행이 내장 정보와 같은 날이어도 더 엄격하면 쓴다', async () =>
    expect((await read('/api/products/id/p-trevi', make(row('p-almond', CODE, null, { allergy: '우유 함유', updated: trevi.updatedAt })))).status).toBe(200));
  it('두 내장 상품에 걸친 행은 둘째로 가리키는 상품의 우유 있음도 잇는다', async () =>
    expect((await read('/api/products/id/p-trevi', make(row('p-trevi', SOY, null), row('p-maeil-soy', OTHER, 1)))).body.product.milkOnLabel).toBe(true));
  it('표를 만들기 전이거나 D1이 없으면 바코드 여러 개도 내장 정보에서 찾는다', async () => {
    for (const db of [undefined, fakeD1()]) expect((await getRepository(db).findByBarcodes([CODE])).map((p) => p.id)).toEqual(['p-trevi']);
  });
  it('다른 내장 상품의 ID를 가진 행의 우유 없음을 우유 있음으로 바꾸지 않는다', async () =>
    expect((await read('/api/products/id/p-trevi', make(row('p-almond', CODE, 0)))).status).toBe(404));
  it('바코드가 없는 상품끼리 우유 있음을 옮기지 않는다', async () =>
    expect((await read('/api/products/id/p-almond', make(row('p-almond', null, null), row('p-type-almond-breeze', null, 1)))).body.product.milkOnLabel).toBeNull());
  it('두 행 모두 유제품이 없으면 검색에 한 번만 나온다', async () =>
    expect((await search('트레비', make(row('p-trevi', null, null), row(`b-${CODE}`, CODE, null)))).map((p) => p.id)).toEqual([`b-${CODE}`]));
  it('대체품 목록에서도 나뉜 행은 한 번만 나온다', async () => {
    const env = make(row('p-trevi', null, null), row(`b-${CODE}`, CODE, null), `UPDATE products SET clean_alternative_ids = '["p-trevi","b-${CODE}"]' WHERE id = 'p-maxim-mocha'`);
    expect((await read('/api/products/id/p-maxim-mocha', env)).body.alternatives.map((p) => p.id)).toEqual([`b-${CODE}`]);
  });
  it('이미 우유 있음인 행의 확인 날짜는 다른 행의 날짜로 바꾸지 않는다', async () =>
    expect((await read(`/api/products/barcode/${CODE}`, make(row('p-trevi', null, 1, { on: '2026-11-01' }), row(`b-${CODE}`, CODE, 1, { on: '2026-11-20' })))).body.product.verifiedOn).toBe('2026-11-20'));
  const appSearch = async (...rows: Partial<Product>[]) => {
    vi.stubGlobal('fetch', async () => Response.json({ products: rows.map((r) => ({ ...trevi, updatedAt: today, ...r })) }));
    return (await searchProducts('트레비')).products;
  };
  it('앱은 검색 결과마다 내장 정보와 비교한다', async () =>
    expect((await appSearch({ name: '옛 이름', updatedAt: '2026-01-01' })).map((p) => p.name)).toEqual(['트레비 레몬']));
  it('앱은 합쳐진 뒤의 ID로 중복을 없앤다', async () =>
    expect(await appSearch({ id: `b-${CODE}`, updatedAt: '2026-01-01' }, { updatedAt: '2026-01-01' })).toHaveLength(1));
  it('합쳐진 ID로 비교하므로 뒤에 온 느슨한 행이 우유 있음을 덮지 않는다', async () =>
    expect((await appSearch({ milkOnLabel: true, verifiedOn: today }, { id: `b-${CODE}`, updatedAt: '2026-01-01' })).map((p) => p.milkOnLabel)).toEqual([true]));
  it('앱은 중복 중 유제품이 적힌 쪽을, 같으면 먼저 온 쪽을 남긴다', async () => {
    expect((await appSearch({}, { allergyStatement: '우유 함유' }))[0]!.allergyStatement).toBe('우유 함유');
    expect((await appSearch({ name: '먼저' }, { name: '나중' })).map((p) => p.name)).toEqual(['먼저']);
  });
  it('앱은 중복 중 유제품이 적힌 쪽보다 우유 있음 검수를 남긴다', async () =>
    expect((await appSearch({ allergyStatement: '우유 함유' }, { milkOnLabel: true, verifiedOn: today })).map((p) => p.milkOnLabel)).toEqual([true]));
});
