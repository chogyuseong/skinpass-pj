import { expect, describe, it, test, vi } from 'vitest';
import { collectCandidate, createClient, isEan } from '../scripts/foodsafety/client.ts';
import { buildUpdateSql, reviewItemSchema, type ReviewItem } from '../scripts/foodsafety/review.ts';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appendItem } from '../scripts/foodsafety/pending.ts';
import { buildSeedSql } from '../scripts/seedSql.ts';
import { FRANCHISE_MENUS, PRODUCTS } from '../src/shared/data/seedData.ts';

const body = (svc: string, row: object[], code = 'INFO-000') => Response.json({ [svc]: { total_count: String(row.length), row, RESULT: { CODE: code, MSG: '' } } });
const barcodeRow = { BAR_CD: '8801037006391', PRDLST_NM: '상품', BSSH_NM: '회사', PRDLST_DCNM: '커피', PRDLST_REPORT_NO: '123', END_DT: '', CLSBIZ_DT: '' };
const rawRow = { PRDLST_REPORT_NO: '123', RAWMTRL_NM: '설탕, 혼합제제', CHNG_DT: '20260101' };
const client = (...responses: (Response | Error)[]) => {
  const fetcher = vi.fn<typeof fetch>(async () => { const r = responses.shift(); if (r instanceof Error) throw r; return r!; });
  return { fetcher, api: createClient('secret', fetcher) };
};

describe('수집', () => {
  it('바코드에서 품목번호를 거쳐 원재료를 찾는다', async () => {
    const { api, fetcher } = client(body('C005', [barcodeRow]), body('C002', [rawRow]));
    expect(await collectCandidate(api, '8801037006391')).toMatchObject({ barcode: '8801037006391', name: '상품', brand: '회사', registeredIngredients: '설탕, 혼합제제', milkOnLabel: null, reviewedOn: null, labelIngredients: '', allergyStatement: '' });
    expect(fetcher.mock.calls.map(([u]) => String(u))).toEqual([
      'https://openapi.foodsafetykorea.go.kr/api/secret/C005/json/1/20/BAR_CD=8801037006391', 'https://openapi.foodsafetykorea.go.kr/api/secret/C002/json/1/20/PRDLST_REPORT_NO=123']);
  });
  it('속 재료가 가려진 원재료를 경고한다', async () => {
    const { api } = client(body('C005', [barcodeRow]), body('C002', [rawRow]));
    expect((await collectCandidate(api, '8801037006391'))!.warnings.join()).toContain('혼합제제');
  });
  it('식물성크림처럼 속에 카제인이 숨을 수 있는 항목을 경고한다', async () => {
    const { api } = client(body('C005', [barcodeRow]), body('C002', [{ ...rawRow, RAWMTRL_NM: '식물성크림, 백설탕, 커피' }]));
    expect((await collectCandidate(api, '8801037006391'))!.warnings.join()).toContain('식물성크림');
  });
  it('단종·폐업을 경고하고 현재 판매 중인 품목을 고른다', async () => {
    const ended = { ...barcodeRow, PRDLST_NM: '단종', PRDLST_REPORT_NO: '9', END_DT: '20200101' };
    const a = client(body('C005', [ended, barcodeRow]), body('C002', [rawRow]));
    expect((await collectCandidate(a.api, '8801037006391'))!.name).toBe('상품');
    const b = client(body('C005', [ended]), body('C002', [rawRow]));
    expect((await collectCandidate(b.api, '8801037006391'))!.warnings.join()).toContain('단종');
  });
  it('판매 중인 품목이 둘이면 고르지 않고 경고한다', async () => {
    const { api } = client(body('C005', [barcodeRow, { ...barcodeRow, PRDLST_REPORT_NO: '124', PRDLST_NM: '다른 상품' }]), body('C002', [rawRow]), body('C002', [], 'INFO-200'));
    expect((await collectCandidate(api, '8801037006391'))!.warnings.join()).toContain('여러 품목');
  });
  it('같은 바코드의 모든 품목 원재료를 합쳐 한 공장에만 있는 유제품을 놓치지 않는다', async () => {
    const { api } = client(body('C005', [barcodeRow, { ...barcodeRow, PRDLST_REPORT_NO: '124' }, barcodeRow]), body('C002', [rawRow]), body('C002', [{ ...rawRow, PRDLST_REPORT_NO: '124', RAWMTRL_NM: '유청분말' }]));
    expect((await collectCandidate(api, '8801037006391'))!.registeredIngredients).toBe('설탕, 혼합제제, 유청분말');
  });
  it('일부 품목의 원재료를 찾지 못하면 경고한다', async () => {
    const { api } = client(body('C005', [barcodeRow, { ...barcodeRow, PRDLST_REPORT_NO: '124' }]), body('C002', [rawRow]), body('C002', [], 'INFO-200'));
    expect((await collectCandidate(api, '8801037006391'))!.warnings.join()).toContain('124');
  });
  it('없는 바코드와 다른 바코드 응답은 null', async () => {
    expect(await collectCandidate(client(body('C005', [], 'INFO-200')).api, '8801037006391')).toBeNull();
    expect(await collectCandidate(client(body('C005', [{ ...barcodeRow, BAR_CD: '8801019610905' }])).api, '8801037006391')).toBeNull();
  });
  test.each([['인증키 오류', body('C005', [], 'INFO-100')], ['호출 한도', body('C005', [], 'INFO-300')], ['HTML', new Response('<script>')], ['서버 오류', new Response('', { status: 500 })], ['연결 실패', new Error('connect secret')]])(
    '%s는 빈 결과가 아니라 오류이며 키를 드러내지 않는다', async (_, response) => {
      const error = await collectCandidate(client(response).api, '8801037006391').then(() => null, (e: Error) => e);
      expect(error).toBeInstanceOf(Error);
      expect(String(error)).not.toContain('secret');
    });
  test.each([['8801037006391', true], ['8801037006392', false], ['96385074', true], ['1/../2', false]])('바코드 %s -> %s', (code, ok) => expect(isEan(code)).toBe(ok));
});

it('결과가 한 번에 받는 수보다 많으면 일부만 쓰지 않고 멈춘다', async () => {
  const { api } = client(Response.json({ C005: { total_count: '21', row: [barcodeRow], RESULT: { CODE: 'INFO-000' } } }));
  await expect(collectCandidate(api, '8801037006391')).rejects.toThrow('많');
});

describe('저장과 적용 순서', () => {
  it('수집 중에 사람이 고친 내용을 지우지 않는다', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'collect-')), 'pending.json');
    const base = { name: 'a', brand: '', category: '', registeredIngredients: '', registeredChangedOn: '', warnings: [], labelIngredients: '', allergyStatement: '', crossContaminationText: '', sugarG: null, transFatG: null, carbsG: null, fiberG: null, milkOnLabel: null, reviewedOn: null, confirmDairyRemoved: false, firstCheck: null };
    expect(appendItem(file, { ...base, barcode: '1' })).toBe(true);
    writeFileSync(file, JSON.stringify([{ ...base, barcode: '1', allergyStatement: '우유 함유' }]));
    expect(appendItem(file, { ...base, barcode: '2' })).toBe(true);
    expect(appendItem(file, { ...base, barcode: '1' })).toBe(false);
    expect(JSON.parse(readFileSync(file, 'utf8')).map((i: ReviewItem) => i.allergyStatement)).toEqual(['우유 함유', '']);
  });
  const db = () => { const d = new DatabaseSync(':memory:'); d.exec(readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8')); d.exec(buildSeedSql()); return d; };
  const allergy = (d: DatabaseSync, code: string) => d.prepare('SELECT allergy_statement a FROM products WHERE barcode = ?').get(code)?.a;
  const review = (patch: Partial<ReviewItem>): ReviewItem => ({ barcode: '8801121768440', name: '매일두유', brand: '', category: '', registeredIngredients: '', registeredChangedOn: '', warnings: [], labelIngredients: '두유', allergyStatement: '우유 함유', crossContaminationText: '', sugarG: null, transFatG: null, carbsG: null, fiberG: null, milkOnLabel: true, reviewedOn: '2026-12-01', confirmDairyRemoved: false, firstCheck: null, ...patch });
  it('시드를 다시 적용해도 검수 결과를 되돌리지 않는다', () => {
    const d = db();
    d.exec(buildUpdateSql([review({})], PRODUCTS, '2026-12-31').sql);
    d.exec(buildSeedSql());
    expect(allergy(d, '8801121768440')).toBe('우유 함유');
    const same = db();
    same.exec("UPDATE products SET allergy_statement='우유 함유' WHERE barcode='8801121768440'");
    same.exec(buildSeedSql());
    expect(allergy(same, '8801121768440')).toBe('우유 함유');
  });
  it('같은 바코드가 다른 ID로 있어도 시드와 검수가 실패하지 않고 한 행만 남긴다', () => {
    const d = new DatabaseSync(':memory:');
    d.exec(readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8'));
    d.exec("INSERT INTO products (id, barcode, name, brand, category, raw_ingredients, allergy_statement, source_note, updated_at) VALUES ('b-8801121768440', '8801121768440', 'x', '', '', '두유', '우유 함유', '', '2026-12-01')");
    d.exec(buildSeedSql());
    // 시드 파일이 끝까지 실행됐는지(마지막에 넣는 메뉴가 모두 있는지) 본다.
    expect(d.prepare('SELECT count(*) n FROM franchise_menus').get()?.n).toBe(FRANCHISE_MENUS.length);
    expect(allergy(d, '8801121768440')).toBe('우유 함유');
    d.exec(buildUpdateSql([review({ reviewedOn: '2026-12-02', allergyStatement: '대두, 우유 함유' })], PRODUCTS, '2026-12-31').sql);
    expect(allergy(d, '8801121768440')).toBe('대두, 우유 함유');
    expect(d.prepare("SELECT count(*) n FROM products WHERE barcode='8801121768440'").get()?.n).toBe(1);
  });
  it('오래된 검수가 새 검수를 덮지 않는다', () => {
    const d = db();
    const make = (patch: Partial<ReviewItem>) => buildUpdateSql([review({ barcode: '8801000000005', ...patch })], PRODUCTS, '2026-12-31').sql;
    d.exec(make({ reviewedOn: '2026-12-20' }));
    d.exec(make({ reviewedOn: '2026-12-05', allergyStatement: '', milkOnLabel: false }));
    expect(allergy(d, '8801000000005')).toBe('우유 함유');
  });
  it('같은 날 검수는 유제품이 있는 쪽을 지우지 않는다', () => {
    const d = db();
    const make = (patch: Partial<ReviewItem>) => buildUpdateSql([review({ barcode: '8801000000005', ...patch })], PRODUCTS, '2026-12-31').sql;
    d.exec(make({}));
    d.exec(make({ allergyStatement: '', milkOnLabel: false }));
    expect(allergy(d, '8801000000005')).toBe('우유 함유');
    // 확인란을 체크해도 한 번의 확인으로는 우유 있음을 지우지 못한다. 다른 날 두 번 확인해야 한다.
    d.exec(make({ allergyStatement: '', milkOnLabel: false, confirmDairyRemoved: true }));
    expect(allergy(d, '8801000000005')).toBe('우유 함유');
  });
});

describe('검수 후 SQL', () => {
  const item = (patch: Partial<ReviewItem> = {}): ReviewItem => ({
    barcode: '8801000000005', name: "O'상품", brand: '회사', category: 'snack', registeredIngredients: '감자, 소금', registeredChangedOn: '20260101', warnings: [],
    labelIngredients: '감자, 소금', allergyStatement: '', crossContaminationText: '', sugarG: null, transFatG: null, carbsG: null, fiberG: null,
    milkOnLabel: false, reviewedOn: '2026-12-01', confirmDairyRemoved: false, firstCheck: null, ...patch,
  });
  it('검수한 상품만 SQL로 만들고 따옴표를 처리한다', () => {
    const { sql, errors, skipped } = buildUpdateSql([item(), item({ barcode: '8801037006391', reviewedOn: null })], PRODUCTS, '2026-12-31');
    expect(errors).toEqual([]);
    expect(skipped).toEqual(['8801037006391']);
    expect(sql).toContain("'O''상품'");
    expect(sql.match(/INSERT INTO products/g)).toHaveLength(1);
    expect(sql).toContain("'2026-12-01'");
  });
  test.each<[string, Partial<ReviewItem>, string]>([
    ['우유 여부 미입력', { milkOnLabel: null }, '우유 여부'],
    ['라벨 원재료 미입력', { labelIngredients: ' ' }, '원재료'],
    ['우유 있음인데 엔진이 못 찾음', { milkOnLabel: true }, '엔진'],
    ['우유 없음인데 라벨 원재료에 유제품', { labelIngredients: '감자, 탈지분유' }, '유제품'],
    ['우유 없음인데 신고 원재료에 유제품', { registeredIngredients: '감자, 유청' }, '신고'],
    ['우유 없음인데 알레르기 표시에 우유', { allergyStatement: '우유 함유' }, '유제품'],
    ['미래 날짜', { reviewedOn: '2099-01-01' }, '미래'],
    ['빈 자리 표시', { labelIngredients: '확인 필요' }, '원재료'],
    ['제목만', { labelIngredients: '원재료명:' }, '원재료'],
    ['의심 표기', { labelIngredients: '감자, 우 유맛분말' }, '유제품'],
    ['잘못된 날짜', { reviewedOn: '2026-13-40' }, '날짜'],
    ['잘못된 바코드', { barcode: '8801037006392' }, '바코드'],
    ['음수 영양', { sugarG: -1 }, '영양'],
  ])('%s이면 거절한다', (_, patch, reason) => {
    const { sql, errors } = buildUpdateSql([item(patch)], PRODUCTS, '2026-12-31');
    expect(sql).toBe('');
    expect(errors.join()).toContain(reason);
  });
  it('유제품이던 상품이 유제품 없음으로 바뀌면 별도 확인을 요구한다', () => {
    const change = { barcode: '8801069171067', name: '초코에몽', registeredIngredients: '두유', labelIngredients: '두유, 설탕' };
    expect(buildUpdateSql([item(change)], PRODUCTS, '2026-12-31').errors.join()).toContain('confirmDairyRemoved');
    const ok = buildUpdateSql([item({ ...change, confirmDairyRemoved: true })], PRODUCTS, '2026-12-31');
    expect(ok.errors).toEqual([]);
    expect(ok.sql).toContain("'p-choco-emong'");
  });
  it('하나라도 오류가 있으면 전체를 만들지 않는다', () =>
    expect(buildUpdateSql([item(), item({ barcode: '8801019610905', milkOnLabel: null })], PRODUCTS, '2026-12-31').sql).toBe(''));
  it('앱에 내장된 날짜보다 오래된 검수일은 거절한다', () =>
    expect(buildUpdateSql([item({ barcode: '8801069171067', milkOnLabel: true, labelIngredients: '원유', reviewedOn: '2020-01-01' })], PRODUCTS, '2026-12-31').errors.join()).toContain('오래된'));
  it('중복 바코드를 거절한다', () => expect(buildUpdateSql([item(), item()], PRODUCTS, '2026-12-31').errors.join()).toContain('중복'));
});

describe('두 번 확인', () => {
  const entry = { labelIngredients: '감자, 소금', allergyStatement: '', crossContaminationText: '', milkOnLabel: false };
  const item = (patch: Partial<ReviewItem> = {}): ReviewItem => ({
    barcode: '8801000000005', name: '상품', brand: '', category: '', registeredIngredients: '', registeredChangedOn: '', warnings: [], sugarG: null, transFatG: null, carbsG: null, fiberG: null,
    ...entry, reviewedOn: '2026-12-02', confirmDairyRemoved: false, firstCheck: { on: '2026-12-01', ...entry }, ...patch });
  const row = (i: ReviewItem) => {
    const d = new DatabaseSync(':memory:');
    d.exec(readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8'));
    const { sql, errors } = buildUpdateSql([i], PRODUCTS, '2026-12-31');
    if (errors.length > 0) return errors.join();
    d.exec(sql);
    return d.prepare('SELECT milk_on_label m, verified_on v FROM products').get();
  };
  it('다른 날 두 번 일치해야 우유 없음이 된다', () => expect(row(item())).toEqual({ m: 0, v: '2026-12-02' }));
  it('한 번만 확인하면 우유 여부를 비워 둔다', () => expect(row(item({ firstCheck: null }))).toEqual({ m: null, v: null }));
  it('첫 번째 확인만 마친 상태도 비워 둔다', () => expect(row(item({ reviewedOn: '2026-12-01' }))).toEqual({ m: null, v: null }));
  it('우유 있음은 한 번이면 충분하다', () => expect(row(item({ milkOnLabel: true, allergyStatement: '우유 함유', firstCheck: null }))).toEqual({ m: 1, v: '2026-12-02' }));
  test.each<[string, Partial<ReviewItem>]>([
    ['원재료가 다름', { labelIngredients: '감자, 설탕' }], ['알레르기 표시가 다름', { allergyStatement: '대두 함유' }], ['교차오염 안내가 다름', { crossContaminationText: '우유 혼입 가능' }],
    ['첫 확인이 우유 있음', { firstCheck: { on: '2026-12-01', ...entry, milkOnLabel: true } }], ['첫 확인 날짜가 잘못됨', { firstCheck: { on: '2026-13-01', ...entry } }], ['첫 확인이 더 늦음', { firstCheck: { on: '2026-12-03', ...entry } }],
  ])('파일을 직접 고쳐 %s이면 거절한다', (_, patch) => expect(String(row(item(patch)))).toContain('두 번의 확인'));
  it('띄어쓰기와 전각 차이는 같은 것으로 본다', () => expect(row(item({ labelIngredients: '감 자，소금' }))).toEqual({ m: 0, v: '2026-12-02' }));
  it('숫자와 괄호가 다르면 다른 것으로 본다', () => expect(String(row(item({ labelIngredients: '감자 10%, 소금', firstCheck: { on: '2026-12-01', ...entry, labelIngredients: '감자 1%, 소금' } })))).toContain('두 번의 확인'));
  it('예전 형식의 파일은 확인되지 않음으로 읽는다', () => {
    const { firstCheck: _, ...old } = item();
    expect(row(reviewItemSchema.parse(old))).toEqual({ m: null, v: null });
  });
  describe('적용된 검수를 되돌리거나 덮는 경우', () => {
    const start = () => { const d = new DatabaseSync(':memory:'); d.exec(readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8')); return d; };
    // 실제 적용 순서대로 본문을 실행한 뒤 확인 파일을 실행한다.
    const apply = (d: DatabaseSync, i: ReviewItem) => { const { sql, checkSql, errors } = buildUpdateSql([i], PRODUCTS, '2026-12-31'); expect(errors).toEqual([]); if (sql) d.exec(sql); if (checkSql) d.prepare(checkSql).all(); };
    const state = (d: DatabaseSync) => d.prepare('SELECT milk_on_label m, verified_on v FROM products').get();
    const milk = { milkOnLabel: true, allergyStatement: '우유 함유', firstCheck: null };
    it('임시 저장으로 되돌린 검수는 다음 적용 때 확인되지 않음이 된다', () => {
      const d = start();
      apply(d, item());
      expect(state(d)).toEqual({ m: 0, v: '2026-12-02' });
      apply(d, item({ reviewedOn: null }));
      expect(state(d)).toEqual({ m: null, v: null });
    });
    it('같은 날 처음부터 다시 확인해도 확인되지 않음이 된다', () => {
      const d = start();
      apply(d, item());
      apply(d, item({ firstCheck: { on: '2026-12-02', ...entry } }));
      expect(state(d)).toEqual({ m: null, v: null });
    });
    it('임시 저장은 우유 있음 검수를 지우지 않는다', () => {
      const d = start();
      apply(d, item(milk));
      apply(d, item({ ...milk, reviewedOn: null }));
      expect(state(d)).toEqual({ m: 1, v: '2026-12-02' });
    });
    it('나중의 우유 없음 확인은 다시 확인했다고 표시해야만 우유 있음을 바꾼다', () => {
      const d = start();
      apply(d, item({ ...milk, reviewedOn: '2026-12-01' }));
      apply(d, item({ reviewedOn: '2026-12-05', firstCheck: { on: '2026-12-05', ...entry } }));
      apply(d, item({ reviewedOn: '2026-12-06', firstCheck: { on: '2026-12-05', ...entry } }));
      expect(state(d)).toEqual({ m: 1, v: '2026-12-01' });
      apply(d, item({ reviewedOn: '2026-12-06', firstCheck: { on: '2026-12-05', ...entry }, confirmDairyRemoved: true }));
      expect(state(d)).toEqual({ m: 0, v: '2026-12-06' });
    });
    it('확인란을 체크한 첫 번째 확인만으로는 우유 있음을 지우지 않는다', () => {
      const d = start();
      apply(d, item({ ...milk, reviewedOn: '2026-12-01' }));
      apply(d, item({ reviewedOn: '2026-12-05', firstCheck: { on: '2026-12-05', ...entry }, confirmDairyRemoved: true }));
      expect(state(d)).toEqual({ m: 1, v: '2026-12-01' });
      expect(d.prepare('SELECT allergy_statement a FROM products').get()).toEqual({ a: '우유 함유' });
    });
    it('되돌린 뒤 예전 파일을 다시 적용해도 우유 없음이 살아나지 않는다', () => {
      const d = start();
      const done = item({ confirmDairyRemoved: true });
      apply(d, done);
      apply(d, item({ reviewedOn: null }));
      apply(d, done);
      expect(state(d)).toEqual({ m: null, v: null });
    });
    it('같은 날의 우유 있음을 확인란이 있는 우유 없음 파일이 바꾸지 못한다', () => {
      const d = start();
      apply(d, item(milk));
      apply(d, item({ confirmDairyRemoved: true }));
      expect(state(d)).toEqual({ m: 1, v: '2026-12-02' });
    });
    // 아래 다섯 개는 같은 상품이 두 행으로 나뉜 경우다(scripts/seedSql.ts의 mergeDuplicate).
    // 앱은 내장 상품을 시드 ID로 조회하므로, 정리한 뒤 남는 행은 시드 ID를 가져야 한다.
    const TREVI = '8801056055202';
    const trevi = (d: DatabaseSync) => d.prepare(`SELECT id, milk_on_label m, verified_on v FROM products WHERE barcode = '${TREVI}' OR id = 'p-trevi' OR id = 'b-${TREVI}'`).all();
    const bRow = (date: string, milk: number | null) => `INSERT INTO products (id, barcode, name, brand, category, raw_ingredients, allergy_statement, source_note, milk_on_label, verified_on, updated_at) VALUES ('b-${TREVI}', '${TREVI}', 'x', '', '', '정제수', '우유 함유', '', ${milk ?? 'NULL'}, ${milk === null ? 'NULL' : `'${date}'`}, '${date}')`;
    const idRow = (date: string, milk: number | null, barcode: string | null = null) => `INSERT INTO products (id, barcode, name, brand, category, raw_ingredients, source_note, milk_on_label, verified_on, updated_at) VALUES ('p-trevi', ${barcode ? `'${barcode}'` : 'NULL'}, 'x', '', '', '정제수', '', ${milk ?? 'NULL'}, ${milk === null ? 'NULL' : `'${date}'`}, '${date}')`;
    it('ID와 바코드가 서로 다른 행에 있어도 시드와 검수가 실패하지 않고, 시드 ID의 행 하나에 우유 있음을 남긴다', () => {
      const d = start();
      d.exec(buildSeedSql());
      d.exec(`UPDATE products SET barcode = NULL, updated_at = '2026-01-01' WHERE id = 'p-trevi'; ${bRow('2026-01-02', 1)}`);
      d.exec(buildSeedSql());
      expect(trevi(d)).toEqual([{ id: 'p-trevi', m: 1, v: '2026-01-02' }]);
      expect(d.prepare('SELECT count(*) n FROM franchise_menus').get()).toEqual({ n: FRANCHISE_MENUS.length });
      d.exec(`UPDATE products SET id = 'b-${TREVI}' WHERE id = 'p-trevi'; ${idRow('2026-01-01', null)}`);
      apply(d, item({ barcode: TREVI, ...milk }));
      expect(trevi(d)).toEqual([{ id: 'p-trevi', m: 1, v: '2026-12-02' }]);
    });
    it('검수로 먼저 생긴 행(b-바코드)은 시드가 그 상품을 추가할 때 시드 ID로 바뀐다', () => {
      const d = start();
      d.exec(bRow('2026-01-02', 1));
      d.exec(buildSeedSql());
      expect(trevi(d)).toEqual([{ id: 'p-trevi', m: 1, v: '2026-01-02' }]);
    });
    it('시드에 없는 상품의 검수는 D1에 있는 행의 ID를 바꾸지 않는다', () => {
      const d = start();
      d.exec("INSERT INTO products (id, barcode, name, brand, category, raw_ingredients, source_note, updated_at) VALUES ('p-future', '8801000000005', 'x', '', '', '감자', '', '2026-01-01')");
      apply(d, item(milk));
      expect(d.prepare('SELECT id, milk_on_label m FROM products').all()).toEqual([{ id: 'p-future', m: 1 }]);
    });
    it('옮겨 온 우유 있음은 날짜도 함께 옮겨, 그보다 오래된 우유 없음 검수가 덮지 못한다', () => {
      const d = start();
      d.exec(`${idRow('2026-12-20', 1)}; ${bRow('2026-01-02', null)}`);
      apply(d, item({ barcode: TREVI, reviewedOn: '2026-12-06', firstCheck: { on: '2026-12-05', ...entry }, confirmDairyRemoved: true }));
      expect(trevi(d)).toEqual([{ id: 'p-trevi', m: 1, v: '2026-12-20' }]);
    });
    it('같은 ID가 다른 바코드로 등록돼 있으면 지우지 않고 멈춘다(사람이 어느 쪽이 맞는지 정한다)', () => {
      const d = start();
      d.exec(`${idRow('2026-01-01', 1, '8801000000005')}; ${bRow('2026-01-02', null)}`);
      expect(() => d.exec(buildSeedSql())).toThrow(/UNIQUE/);
      expect(d.prepare("SELECT id, milk_on_label m FROM products WHERE barcode = '8801000000005'").all()).toEqual([{ id: 'p-trevi', m: 1 }]);
    });
    it('같은 ID가 다른 바코드로 더 새로운 날짜에 등록돼 있어도 우유 있음 검수를 조용히 버리지 않고 멈춘다', () => {
      // 날짜 비교에서 져서 INSERT가 아무 일도 하지 않으면, 바코드 행은 우유 없음으로 남는다(독립 리뷰 9-2).
      const d = start();
      d.exec(`${idRow('2026-12-30', null, '8801000000005')}; ${bRow('2026-01-02', 0)}`);
      const { sql } = buildUpdateSql([item({ barcode: TREVI, ...milk, labelIngredients: '정제수, 이산화탄소, 레몬향', reviewedOn: '2026-12-20' })], PRODUCTS, '2026-12-31');
      expect(() => d.exec(sql)).toThrow(/UNIQUE/);
    });
    // 우유 있음은 그 바코드의 포장지를 보고 확인한 것이다. 행의 바코드를 바꾸면 그 바코드를 비췄을 때 우유 있음을 찾지 못한다(독립 리뷰 14-5).
    test.each([
      ['시드: 바코드가 다른 경우', idRow('2026-01-01', 1, '8801000000005'), '8801000000005', buildSeedSql],
      ['시드: 시드에 바코드가 없는 경우', idRow('2026-01-01', 1, '8801000000005').replace('p-trevi', 'p-type-almond-breeze'), '8801000000005', buildSeedSql],
      ['시드: 다른 내장 상품의 바코드인 경우', idRow('2026-01-01', 1, TREVI).replace('p-trevi', 'p-maeil-soy'), TREVI, buildSeedSql],
      ['검수: 우유 있음', idRow('2026-01-01', 1, '8801000000005'), '8801000000005', () => buildUpdateSql([item({ barcode: TREVI, ...milk })], PRODUCTS, '2026-12-31').sql],
      ['검수: 유제품이 빠졌다고 확인', idRow('2026-01-01', 1, '8801000000005'), '8801000000005', () => buildUpdateSql([item({ barcode: TREVI, confirmDairyRemoved: true })], PRODUCTS, '2026-12-31').sql],
    ])('우유 있음이 붙은 바코드를 덮지 않고 멈춘다. %s', (_, existing, code, build) => {
      const d = start();
      d.exec(existing);
      expect(build()).not.toBe('');
      expect(() => d.exec(build())).toThrow(/NOT NULL/);
      expect(d.prepare(`SELECT milk_on_label m FROM products WHERE barcode = '${code}'`).get()).toEqual({ m: 1 });
    });
    it('같은 날의 우유 있음 검수도 다른 바코드의 우유 있음을 덮지 않고 멈춘다(15-12)', () => {
      const d = start();
      d.exec(idRow('2026-12-02', 1, '8801000000005'));
      const { sql } = buildUpdateSql([item({ barcode: TREVI, ...milk, reviewedOn: '2026-12-02' })], PRODUCTS, '2026-12-31');
      expect(() => d.exec(sql)).toThrow(/NOT NULL/);
    });
    it('시드에 없는 상품의 검수도 다른 바코드의 우유 있음을 덮지 않고 멈춘다(15-12)', () => {
      const d = start();
      d.exec(idRow('2026-01-01', 1, '8801000000012').replace('p-trevi', 'b-8801000000005'));
      expect(() => d.exec(buildUpdateSql([item(milk)], PRODUCTS, '2026-12-31').sql)).toThrow(/NOT NULL/);
      expect(d.prepare("SELECT milk_on_label m FROM products WHERE barcode = '8801000000012'").get()).toEqual({ m: 1 });
    });
    it('아무것도 덮지 않을 첫 번째 확인이 같은 파일의 다른 우유 있음을 막지 않는다(15-4)', () => {
      const d = start();
      d.exec(idRow('2026-01-01', 1, '8801000000005'));
      const first = item({ barcode: TREVI, reviewedOn: '2026-12-05', firstCheck: { on: '2026-12-05', ...entry } });
      const { sql, errors } = buildUpdateSql([first, item({ barcode: '8801000000012', ...milk })], PRODUCTS, '2026-12-31');
      expect(errors).toEqual([]);
      d.exec(sql);
      expect(d.prepare('SELECT barcode b, milk_on_label m FROM products ORDER BY b').all()).toEqual([{ b: '8801000000005', m: 1 }, { b: '8801000000012', m: 1 }]);
    });
    it('시드와 같은 날의 우유 있음은 시드가 덮지 않으므로 멈추지 않는다(15-4)', () => {
      const d = start();
      const { updatedAt } = PRODUCTS.find((p) => p.id === 'p-trevi')!;
      d.exec(idRow(updatedAt, 1, '8801000000005'));
      expect(() => d.exec(buildSeedSql())).not.toThrow();
      expect(d.prepare("SELECT milk_on_label m FROM products WHERE barcode = '8801000000005'").get()).toEqual({ m: 1 });
    });
    // 시드가 ID를 맞추면 서버는 더 이상 그 행이 다른 상품에 걸쳐 있다는 것을 알 수 없다(독립 리뷰 16-2).
    test.each([[0, null, null], [null, null, null]])('다른 내장 상품의 ID를 가진 행의 ID를 시드가 바꿀 때 우유 없음 검수만 비운다: %j', (milkValue, m, v) => {
      const d = start();
      d.exec(idRow('2026-12-05', milkValue, TREVI).replace('p-trevi', 'p-almond'));
      d.exec(buildSeedSql());
      expect(trevi(d)).toEqual([{ id: 'p-trevi', m, v }]);
    });
    // 그 행의 우유 있음은 서버가 두 내장 상품 모두에 전한다. ID를 바꾸면 원래 ID의 상품이 우유 있음을 잃는다(독립 리뷰 17-2).
    test.each(['2026-12-05', '2026-01-02'])('다른 내장 상품의 ID를 가진 우유 있음 행은 ID를 바꾸지 않고 멈춘다(17-2): %s', (date) => {
      const d = start();
      d.exec(idRow(date, 1, TREVI).replace('p-trevi', 'p-almond'));
      expect(() => d.exec(buildSeedSql())).toThrow(/NOT NULL/);
      expect(d.prepare(`SELECT id, milk_on_label m FROM products WHERE barcode = '${TREVI}'`).all()).toEqual([{ id: 'p-almond', m: 1 }]);
    });
    // docs/operations.md "UNIQUE 오류로 멈출 때"의 "둘 다 실제로 있는 바코드인 경우"를 그대로 실행한다(독립 리뷰 17-1).
    it('17-1: ID를 b-바코드로 바꿀 때 우유 없음 검수를 비우면 다른 상품의 포장지일 수 있는 검수가 이어지지 않는다', () => {
      const d = start();
      const soy = PRODUCTS.find((p) => p.id === 'p-maeil-soy')!.barcode!;
      d.exec(idRow('2026-12-02', 0, TREVI).replace('p-trevi', 'p-maeil-soy'));
      d.exec(idRow('2026-01-02', null, soy).replace('p-trevi', `b-${soy}`));
      expect(() => d.exec(buildSeedSql())).toThrow(/UNIQUE/);
      d.exec(`UPDATE products SET id = 'b-${TREVI}', milk_on_label = CASE WHEN milk_on_label = 1 THEN 1 END, verified_on = CASE WHEN milk_on_label = 1 THEN verified_on END WHERE id = 'p-maeil-soy'`);
      d.exec(buildSeedSql());
      expect(trevi(d)).toEqual([{ id: 'p-trevi', m: null, v: null }]);
    });
    // docs/operations.md "다른 내장 상품의 ID를 가진 행인 경우"의 문장을 그대로 실행한다. 문서를 고치면 여기도 고친다.
    it.each([
      ['B의 포장지를 본 것', [`UPDATE products SET id = 'p-trevi' WHERE id = 'p-almond'`], { almond: null, trevi: 1 }],
      ['어느 쪽인지 모르는 경우', [`UPDATE products SET id = 'p-trevi' WHERE id = 'p-almond'`, `INSERT INTO products (id, barcode, name, brand, category, raw_ingredients, source_note, milk_on_label, verified_on, updated_at) SELECT 'p-almond', NULL, name, brand, category, raw_ingredients, source_note, 1, verified_on, '2000-01-01' FROM products WHERE id = 'p-trevi'`], { almond: 1, trevi: 1 }],
    ] as const)('17-2의 복구 절차대로 하면 시드가 적용되고 우유 있음이 남는다: %s', (_, fix, want) => {
      const d = start();
      d.exec(idRow('2026-01-02', 1, TREVI).replace('p-trevi', 'p-almond'));
      for (const sql of fix) d.exec(sql);
      d.exec(buildSeedSql());
      const milkOf = (id: string) => d.prepare('SELECT milk_on_label m FROM products WHERE id = ?').get(id)?.m;
      expect({ almond: milkOf('p-almond'), trevi: milkOf('p-trevi') }).toEqual(want);
      expect(d.prepare(`SELECT id FROM products WHERE barcode = '${TREVI}'`).get()).toEqual({ id: 'p-trevi' });
      expect(d.prepare("SELECT name FROM products WHERE id = 'p-almond'").get()?.name).toBe(PRODUCTS.find((p) => p.id === 'p-almond')!.name);
    });
    it('검수가 ID를 맞출 때도 다른 내장 상품의 우유 있음 행은 ID를 바꾸지 않고 멈춘다(17-2)', () => {
      const d = start();
      d.exec(idRow('2026-01-02', 1, TREVI).replace('p-trevi', 'p-almond'));
      const { sql } = buildUpdateSql([item({ barcode: TREVI, ...milk })], PRODUCTS, '2026-12-31');
      expect(() => d.exec(sql)).toThrow(/NOT NULL/);
      expect(d.prepare('SELECT id, milk_on_label m FROM products').all()).toEqual([{ id: 'p-almond', m: 1 }]);
    });
    // "어느 쪽인지 모르는 경우"의 새 A 행은 날짜가 2000-01-01이라, 시드가 날짜를 시드 날짜로만 올리면 우유 있음 검수일보다
    // 오래된 날짜가 남는다. 그러면 그보다 오래된 "유제품이 빠졌다" 검수가 우유 있음을 덮는다(독립 리뷰 18-1).
    it('18-1: 모를 때의 복구 뒤 시드가 우유 있음 행의 날짜를 검수일보다 낮게 두지 않는다', () => {
      const d = start();
      const soy = PRODUCTS.find((p) => p.id === 'p-maeil-soy')!.barcode!;
      // 검수일은 시드 날짜(2026-11-30)보다 새롭고 오늘보다 이른 날이어야 한다. 미래 날짜는 시드가 일부러 옮기지 않는다(19-3).
      d.exec(idRow('2026-12-01', 1, TREVI).replace('p-trevi', 'p-maeil-soy'));
      expect(() => d.exec(buildSeedSql())).toThrow(/NOT NULL/);
      d.exec(`UPDATE products SET id = 'p-trevi' WHERE id = 'p-maeil-soy'`);
      d.exec(`INSERT INTO products (id, barcode, name, brand, category, raw_ingredients, source_note, milk_on_label, verified_on, updated_at) SELECT 'p-maeil-soy', NULL, name, brand, category, raw_ingredients, source_note, 1, verified_on, '2000-01-01' FROM products WHERE id = 'p-trevi'`);
      d.exec(buildSeedSql());
      expect(d.prepare("SELECT barcode b, milk_on_label m, updated_at >= verified_on ok FROM products WHERE id = 'p-maeil-soy'").get()).toEqual({ b: soy, m: 1, ok: 1 });
      apply(d, item({ barcode: soy, reviewedOn: '2026-12-01', firstCheck: { on: '2026-11-30', ...entry }, confirmDairyRemoved: true }));
      expect(d.prepare("SELECT milk_on_label m, verified_on v FROM products WHERE id = 'p-maeil-soy'").get()).toEqual({ m: 1, v: '2026-12-01' });
    });
    // B의 ID 행(바코드 없음)의 우유 있음을 시드가 옮겨 넣은 행은 원래 A의 우유 있음이 아니다. 멈출 이유가 없다(독립 리뷰 18-2).
    test.each([0, null])('18-2: B의 ID 행에서 옮겨 온 우유 있음 때문에는 멈추지 않는다: %s', (milkValue) => {
      const d = start();
      d.exec(idRow('2026-12-05', 1));
      d.exec(idRow('2026-12-05', milkValue, TREVI).replace("'p-trevi'", "'p-almond'"));
      expect(() => d.exec(buildSeedSql())).not.toThrow();
      expect(trevi(d)).toEqual([{ id: 'p-trevi', m: 1, v: '2026-12-05' }]);
    });
    // docs/operations.md "다른 내장 상품의 ID를 가진 행인 경우"의 앞 단계를 그대로 옮긴 것. 문서를 고치면 여기도 고친다.
    const PRE_STEP = `UPDATE products SET verified_on = nullif(max(coalesce(verified_on, ''), coalesce((SELECT verified_on FROM products WHERE id = 'p-trevi' AND barcode IS NULL AND milk_on_label = 1), '')), ''), updated_at = max(updated_at, coalesce((SELECT updated_at FROM products WHERE id = 'p-trevi' AND barcode IS NULL), '')) WHERE id = 'p-almond'; DELETE FROM products WHERE id = 'p-trevi' AND barcode IS NULL;`;
    // B의 ID 행이 바코드 없이 따로 남아 있으면 17-2의 복구문이 ID 중복으로 실패했다. 문서의 앞 단계를 먼저 실행한다(독립 리뷰 18-2).
    it.each([
      ['B의 포장지를 본 것', [`UPDATE products SET id = 'p-trevi' WHERE id = 'p-almond'`], { almond: null, trevi: 1 }],
      ['어느 쪽인지 모르는 경우', [`UPDATE products SET id = 'p-trevi' WHERE id = 'p-almond'`, `INSERT INTO products (id, barcode, name, brand, category, raw_ingredients, source_note, milk_on_label, verified_on, updated_at) SELECT 'p-almond', NULL, name, brand, category, raw_ingredients, source_note, 1, verified_on, '2000-01-01' FROM products WHERE id = 'p-trevi'`], { almond: 1, trevi: 1 }],
    ] as const)('18-2: B의 ID 행이 따로 있어도 문서대로 복구된다: %s', (_, fix, want) => {
      const d = start();
      d.exec(idRow('2026-12-07', 1));
      d.exec(idRow('2026-12-05', 1, TREVI).replace("'p-trevi'", "'p-almond'"));
      expect(() => d.exec(buildSeedSql())).toThrow(/NOT NULL/);
      d.exec(PRE_STEP);
      for (const sql of fix) d.exec(sql);
      d.exec(buildSeedSql());
      const milkOf = (id: string) => d.prepare('SELECT milk_on_label m FROM products WHERE id = ?').get(id)?.m;
      expect({ almond: milkOf('p-almond'), trevi: milkOf('p-trevi') }).toEqual(want);
      expect(trevi(d)).toEqual([{ id: 'p-trevi', m: 1, v: '2026-12-07' }]);
    });
    // 앞 단계는 B의 ID로 바꾸는 두 경우에만 쓴다. "A의 포장지"에서도 쓰면 B 자신의 우유 있음 행이 사라진다(독립 리뷰 19-1).
    it('19-1: A의 포장지를 본 경우에는 B의 ID 행을 그대로 두고, B와 A 모두 우유 있음이 남는다', () => {
      const d = start();
      d.exec(idRow('2026-12-07', 1));
      d.exec(idRow('2026-12-05', 1, TREVI).replace("'p-trevi'", "'p-almond'"));
      expect(() => d.exec(buildSeedSql())).toThrow(/NOT NULL/);
      d.exec(`UPDATE products SET barcode = NULL WHERE id = 'p-almond'`);
      d.exec(buildSeedSql());
      expect(trevi(d)).toEqual([{ id: 'p-trevi', m: 1, v: '2026-12-07' }]);
      expect(d.prepare("SELECT milk_on_label m FROM products WHERE id = 'p-almond'").get()).toEqual({ m: 1 });
    });
    it('19-2: 앞 단계는 두 행 모두 검수일이 없어도 빈 문자열을 넣지 않는다', () => {
      const d = start();
      d.exec(idRow('2026-12-07', null));
      d.exec(`${idRow('2026-12-05', 1, TREVI).replace("'p-trevi'", "'p-almond'")}; UPDATE products SET verified_on = NULL WHERE id = 'p-almond'`);
      d.exec(PRE_STEP);
      expect(d.prepare("SELECT milk_on_label m, verified_on v, updated_at u FROM products").all()).toEqual([{ m: 1, v: null, u: '2026-12-07' }]);
    });
    // 우유 있음 행의 날짜를 검수일까지 올릴 때, 형식이 틀리거나 미래인 검수일은 쓰지 않는다. 쓰면 그 뒤로 시드와 검수가
    // 이 행을 고치지 못하는데 알려 주는 것이 없다(독립 리뷰 19-3). 원인인 검수일은 ops-report가 따로 알린다.
    test.each(['abc', '2026-12-5', '2099-06-01'])('19-3: 이상한 검수일(%s)은 우유 있음 행의 날짜로 옮기지 않는다', (bad) => {
      const d = start();
      d.exec(`${idRow('2026-01-02', 1, TREVI)}; UPDATE products SET verified_on = '${bad}'`);
      d.exec(buildSeedSql());
      const seedDate = PRODUCTS.find((p) => p.id === 'p-trevi')!.updatedAt;
      expect(d.prepare("SELECT milk_on_label m, updated_at u FROM products WHERE id = 'p-trevi'").get()).toEqual({ m: 1, u: seedDate });
    });
    it('검수가 ID를 맞출 때도 다른 내장 상품의 우유 없음 검수를 잇지 않는다(16-2)', () => {
      const d = start();
      d.exec(idRow('2026-12-20', 0, TREVI).replace('p-trevi', 'p-almond'));
      apply(d, item({ barcode: TREVI }));
      expect(trevi(d)).toEqual([{ id: 'p-trevi', m: null, v: null }]);
    });
    it('시드에 없는 ID(b-바코드)를 맞출 때는 우유 없음 검수를 그대로 잇는다(16-2)', () => {
      const d = start();
      d.exec(bRow('2026-12-05', 0));
      d.exec(buildSeedSql());
      expect(trevi(d)).toEqual([{ id: 'p-trevi', m: 0, v: '2026-12-05' }]);
    });
    it('유제품이 빠졌다는 같은 날의 검수는 아무것도 덮지 않으므로 멈추지 않는다(16-4)', () => {
      const d = start();
      d.exec(idRow('2026-12-02', 1, '8801000000005'));
      expect(() => apply(d, item({ barcode: TREVI, confirmDairyRemoved: true }))).not.toThrow();
      expect(d.prepare("SELECT milk_on_label m FROM products WHERE barcode = '8801000000005'").get()).toEqual({ m: 1 });
    });
    test.each([['우유 있음이 아닌 행', null, '8801000000005'], ['바코드가 없는 행', 1, null]])('%s의 바코드는 시드가 채우거나 바꿀 수 있다(15-12)', (_, m, barcode) => {
      const d = start();
      d.exec(idRow('2026-01-01', m, barcode));
      d.exec(buildSeedSql());
      expect(d.prepare("SELECT barcode b, milk_on_label m FROM products WHERE id = 'p-trevi'").get()).toEqual({ b: TREVI, m });
    });
    it('날짜에서 져서 덮지 않을 때는 멈추지 않는다', () => {
      const d = start();
      d.exec(idRow('2027-06-01', 1, '8801000000005'));
      expect(() => d.exec(buildSeedSql())).not.toThrow();
      expect(d.prepare("SELECT milk_on_label m FROM products WHERE barcode = '8801000000005'").get()).toEqual({ m: 1 });
    });
    it('우유 있음 검수가 어느 행에도 반영되지 않으면 조용히 넘어가지 않고 멈춘다(독립 리뷰 10-2)', () => {
      // 시드 ID의 행이 다른 바코드로 더 새로운 날짜에 있고, 이 바코드의 행은 없는 경우. INSERT는 날짜에서 져서 아무 일도 하지 않는다.
      const d = start();
      d.exec(idRow('2027-06-01', null, '8801000000005'));
      const { sql, checkSql } = buildUpdateSql([item({ barcode: TREVI, ...milk, labelIngredients: '정제수, 이산화탄소, 레몬향', reviewedOn: '2026-12-20' })], PRODUCTS, '2026-12-31');
      d.exec(sql);
      expect(d.prepare(checkSql).all()).toEqual([{ barcode: TREVI }]);
    });
    it('반영되지 않은 검수 하나가 같은 파일의 다른 검수와 철회를 막지 않는다(독립 리뷰 11-1)', () => {
      // 원격 D1은 파일 안에서 오류가 나면 파일 전체를 되돌린다. 그래서 일부러 내는 오류는 따로 실행하는 확인 파일에만 둔다.
      const d = start();
      d.exec(idRow('2027-06-01', null, '8801000000005'));
      d.exec("INSERT INTO products (id, barcode, name, brand, category, raw_ingredients, source_note, milk_on_label, verified_on, updated_at) VALUES ('b-8801000000012', '8801000000012', 'y', '', '', '감자', '', 0, '2026-11-01', '2026-11-01')");
      const stuck = item({ barcode: TREVI, ...milk, labelIngredients: '정제수, 이산화탄소, 레몬향', reviewedOn: '2026-12-20' });
      const withdrawn = item({ barcode: '8801000000012', reviewedOn: null, firstCheck: null });
      const { sql, checkSql, errors } = buildUpdateSql([stuck, withdrawn], PRODUCTS, '2026-12-31');
      expect(errors).toEqual([]);
      d.exec(sql);
      expect(d.prepare("SELECT milk_on_label m FROM products WHERE barcode = '8801000000012'").get()).toEqual({ m: null });
      expect(d.prepare(checkSql).all()).toEqual([{ barcode: TREVI }]);
    });
    it('확인 조회는 우유 있음 검수에만 만든다', () => {
      expect(buildUpdateSql([item()], PRODUCTS, '2026-12-31').checkSql).toBe('');
      expect(buildUpdateSql([item(), item({ barcode: '8801000000012', ...milk })], PRODUCTS, '2026-12-31').checkSql).not.toContain('8801000000005');
    });
    it('확인 조회는 반영되지 않은 바코드를 모두, 그것만 보여 준다(독립 리뷰 12-2)', () => {
      // 다른 상품에 우유 있음이 있다고 해서 통과하지 않고, 첫 번째에서 멈추지도 않는다.
      const d = start();
      d.exec(idRow('2027-06-01', null, '8801000000005'));
      d.exec("INSERT INTO products (id, barcode, name, brand, category, raw_ingredients, source_note, milk_on_label, verified_on, updated_at) VALUES ('b-8801000000012', '8801000000012', 'y', '', '', '감자', '', 0, '2027-01-01', '2027-01-01')");
      const reviews = [
        item({ barcode: TREVI, ...milk, labelIngredients: '정제수, 이산화탄소, 레몬향', reviewedOn: '2026-12-20' }),
        item({ barcode: '8801000000012', ...milk, reviewedOn: '2026-12-20' }),
        item({ barcode: '8801000000029', ...milk, reviewedOn: '2026-12-20' }),
      ];
      const { sql, checkSql, errors } = buildUpdateSql(reviews, PRODUCTS, '2026-12-31');
      expect(errors).toEqual([]);
      d.exec(sql);
      expect(d.prepare(checkSql).all()).toEqual([{ barcode: TREVI }, { barcode: '8801000000012' }]);
      // 조회일 뿐이라 여러 번 실행해도, 본문보다 먼저 실행해도 아무것도 바꾸지 않는다.
      expect(d.prepare("SELECT count(*) n FROM products WHERE id = 'unapplied-review'").get()).toEqual({ n: 0 });
    });
    it('우유 있음 검수가 반영됐거나 이미 우유 있음이면 멈추지 않는다', () => {
      const d = start();
      apply(d, item(milk));
      apply(d, item({ ...milk, reviewedOn: '2026-12-01' }));
      expect(state(d)).toEqual({ m: 1, v: '2026-12-02' });
    });
    it('시드와 같은 날짜의 우유 없음 검수는 반영되지 않을 수 있다고 알린다', () => {
      const same = PRODUCTS.find((p) => p.id === 'p-trevi')!.updatedAt;
      const day = (n: number) => new Date(Date.parse(same) + n * 86400000).toISOString().slice(0, 10);
      const e = { ...entry, labelIngredients: '정제수, 이산화탄소, 레몬향' };
      const make = (on: string, first: string) => buildUpdateSql([item({ barcode: TREVI, ...e, reviewedOn: on, firstCheck: { on: first, ...e } })], PRODUCTS, day(30));
      expect(make(same, day(-1)).warnings.join()).toContain(TREVI);
      expect(make(day(1), same).warnings).toEqual([]);
    });
    it('잘못된 바코드의 임시 저장은 SQL을 만들지 않는다', () =>
      expect(buildUpdateSql([item({ barcode: "1'; DROP TABLE products;--", reviewedOn: null })], PRODUCTS, '2026-12-31').sql).toBe(''));
  });
  it('시드를 다시 적용해도 검수값을 지우지 않는다', () => {
    const d = new DatabaseSync(':memory:');
    d.exec(readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8') + buildSeedSql());
    d.exec("UPDATE products SET milk_on_label = 0, verified_on = '2026-12-02' WHERE id = 'p-almond'");
    d.exec(buildSeedSql());
    expect(d.prepare("SELECT milk_on_label m, verified_on v FROM products WHERE id = 'p-almond'").get()).toEqual({ m: 0, v: '2026-12-02' });
  });
});
