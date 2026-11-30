import { expect, describe, it, test, vi } from 'vitest';
import { collectCandidate, createClient, isEan } from '../scripts/foodsafety/client.ts';
import { buildUpdateSql, type ReviewItem } from '../scripts/foodsafety/review.ts';
import { PRODUCTS } from '../src/shared/data/seedData.ts';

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

describe('검수 후 SQL', () => {
  const item = (patch: Partial<ReviewItem> = {}): ReviewItem => ({
    barcode: '8801000000005', name: "O'상품", brand: '회사', category: 'snack', registeredIngredients: '감자, 소금', registeredChangedOn: '20260101', warnings: [],
    labelIngredients: '감자, 소금', allergyStatement: '', crossContaminationText: '', sugarG: null, transFatG: null, carbsG: null, fiberG: null,
    milkOnLabel: false, reviewedOn: '2026-12-01', confirmDairyRemoved: false, ...patch,
  });
  it('검수한 상품만 SQL로 만들고 따옴표를 처리한다', () => {
    const { sql, errors, skipped } = buildUpdateSql([item(), item({ barcode: '8801037006391', reviewedOn: null })], PRODUCTS);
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
    ['잘못된 날짜', { reviewedOn: '2026-13-40' }, '날짜'],
    ['잘못된 바코드', { barcode: '8801037006392' }, '바코드'],
    ['음수 영양', { sugarG: -1 }, '영양'],
  ])('%s이면 거절한다', (_, patch, reason) => {
    const { sql, errors } = buildUpdateSql([item(patch)], PRODUCTS);
    expect(sql).toBe('');
    expect(errors.join()).toContain(reason);
  });
  it('유제품이던 상품이 유제품 없음으로 바뀌면 별도 확인을 요구한다', () => {
    const change = { barcode: '8801069171067', name: '초코에몽', registeredIngredients: '두유', labelIngredients: '두유, 설탕' };
    expect(buildUpdateSql([item(change)], PRODUCTS).errors.join()).toContain('confirmDairyRemoved');
    const ok = buildUpdateSql([item({ ...change, confirmDairyRemoved: true })], PRODUCTS);
    expect(ok.errors).toEqual([]);
    expect(ok.sql).toContain("'p-choco-emong'");
  });
  it('하나라도 오류가 있으면 전체를 만들지 않는다', () =>
    expect(buildUpdateSql([item(), item({ barcode: '8801019610905', milkOnLabel: null })], PRODUCTS).sql).toBe(''));
  it('앱에 내장된 날짜보다 오래된 검수일은 거절한다', () =>
    expect(buildUpdateSql([item({ barcode: '8801069171067', milkOnLabel: true, labelIngredients: '원유', reviewedOn: '2020-01-01' })], PRODUCTS).errors.join()).toContain('오래된'));
  it('중복 바코드를 거절한다', () => expect(buildUpdateSql([item(), item()], PRODUCTS).errors.join()).toContain('중복'));
});
