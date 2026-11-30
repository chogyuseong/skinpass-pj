import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { request as httpRequest, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, test } from 'vitest';
import { createReviewServer } from '../scripts/foodsafety/reviewServer.ts';
import type { ReviewItem } from '../scripts/foodsafety/review.ts';

let server: Server;
let file: string;
let port: number;
let today = '2026-11-28';
const item = (patch: Partial<ReviewItem> = {}): ReviewItem => ({
  barcode: '8801000000005', name: '상품', brand: '회사', category: 'snack', registeredIngredients: '', registeredChangedOn: '', warnings: [],
  labelIngredients: '감자, 소금', allergyStatement: '', crossContaminationText: '', sugarG: null, transFatG: null, carbsG: null, fiberG: null,
  milkOnLabel: false, reviewedOn: null, confirmDairyRemoved: false, firstCheck: null, ...patch,
});
beforeEach(async () => {
  today = '2026-11-28';
  file = join(mkdtempSync(join(tmpdir(), 'review-')), 'pending.json');
  server = createReviewServer(file, 'token', () => today);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  port = (server.address() as AddressInfo).port;
});
afterEach(() => new Promise<void>((r) => { server.close(() => r()); server.closeAllConnections(); }));

const call = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
  new Promise<{ status: number; text: string }>((resolve, reject) => {
    const req = httpRequest({ host: '127.0.0.1', port, method, path, headers: { host: `127.0.0.1:${port}`, 'x-review-token': 'token', 'content-type': 'application/json', ...headers } }, (res) => {
      let text = '';
      res.on('data', (d) => { text += d; });
      res.on('end', () => resolve({ status: res.statusCode!, text }));
    });
    req.on('error', reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
const saved = () => JSON.parse(readFileSync(file, 'utf8')) as ReviewItem[];
const list = async () => JSON.parse((await call('GET', '/items')).text) as { revision: string; items: ReviewItem[] };
const save = async (next: ReviewItem, revision?: string, action = 'complete') => call('POST', '/items', { item: next, action, revision: revision ?? (await list()).revision });

describe('검수 입력 서버', () => {
  it('키 없이 새 상품을 추가하고 고친다', async () => {
    expect((await save(item())).status).toBe(200);
    expect((await save(item({ name: '고침' }), undefined, 'draft')).status).toBe(200);
    expect(saved().map((i) => i.name)).toEqual(['고침']);
  });
  it('우유 여부가 어긋나면 저장하지 않고 이유를 알린다', async () => {
    const res = await save(item({ labelIngredients: '감자, 탈지분유' }));
    expect(res.status).toBe(422);
    expect(res.text).toContain('유제품');
    expect(() => saved()).toThrow();
  });
  it('검수 전(날짜 없음) 항목은 임시로 저장할 수 있다', async () => {
    expect((await save(item({ milkOnLabel: null, labelIngredients: '' }), undefined, 'draft')).status).toBe(200);
  });
  it('임시 저장이라도 잘못된 바코드는 받지 않는다', async () => {
    expect((await save(item({ barcode: '8801000000002' }), undefined, 'draft')).status).toBe(422);
    expect(() => saved()).toThrow();
  });
  it('다른 곳에서 바뀐 파일을 덮어쓰지 않는다', async () => {
    const { revision } = await list();
    writeFileSync(file, JSON.stringify([item({ name: '수집기가 추가' })]));
    expect((await save(item({ name: '늦은 저장' }), revision)).status).toBe(409);
    expect(saved()[0]!.name).toBe('수집기가 추가');
  });
  it('깨진 파일을 빈 목록으로 덮어쓰지 않는다', async () => {
    writeFileSync(file, '[{');
    expect((await call('GET', '/items')).status).toBe(500);
    expect((await call('POST', '/items', { item: item(), action: 'complete', revision: 'x' })).status).toBe(500);
    expect(readFileSync(file, 'utf8')).toBe('[{');
  });
  test.each([['토큰 없음', { 'x-review-token': '' }], ['다른 호스트(DNS 리바인딩)', { host: 'evil.example' }], ['다른 출처', { origin: 'https://evil.example' }]])('%s은 403', async (_, headers) => {
    expect((await call('GET', '/items', undefined, headers)).status).toBe(403);
    expect((await call('POST', '/items', { item: item(), action: 'complete', revision: '' }, headers)).status).toBe(403);
  });
  it('빈 화면은 새로고침할 수 있게 열리지만 토큰과 데이터는 들어 있지 않다', async () => {
    await save(item({ name: '비밀상품' }));
    const page = await call('GET', '/', undefined, { 'x-review-token': '' });
    expect(page.status).toBe(200);
    expect(page.text).not.toMatch(/비밀상품|"token"/);
    expect((await call('GET', '/', undefined, { host: 'evil.example' })).status).toBe(403);
    expect(page.text).not.toContain('innerHTML');
  });
  describe('두 번 확인', () => {
    const milkFree = item();
    const shown = async () => (await list()).items[0]!;
    it('날짜와 첫 확인은 화면이 보낸 값을 믿지 않는다', async () => {
      const forged = { ...milkFree, reviewedOn: '2026-11-27', firstCheck: { on: '2026-11-01', labelIngredients: '감자, 소금', allergyStatement: '', crossContaminationText: '', milkOnLabel: false } };
      expect((await save(forged)).status).toBe(200);
      expect(saved()[0]).toMatchObject({ reviewedOn: '2026-11-28', firstCheck: { on: '2026-11-28' } });
    });
    it('두 번째 확인 전에는 첫 값을 화면에 주지 않는다', async () => {
      await save(milkFree);
      const res = await call('GET', '/items');
      expect(res.text).not.toContain('감자, 소금');
      expect(await shown()).toMatchObject({ labelIngredients: '', allergyStatement: '', crossContaminationText: '', milkOnLabel: null, firstCheck: { on: '2026-11-28', labelIngredients: '' } });
    });
    it('저장 응답에서도 첫 값을 주지 않는다', async () => expect((await save(milkFree)).text).not.toContain('감자, 소금'));
    it('같은 날에는 두 번째 확인을 할 수 없다', async () => {
      await save(milkFree);
      const res = await save(milkFree);
      expect([res.status, res.text.includes('다른 날')]).toEqual([422, true]);
    });
    it('다른 날 일치하면 완료된다', async () => {
      await save(milkFree);
      today = '2026-11-29';
      expect((await save(milkFree)).status).toBe(200);
      expect(saved()[0]).toMatchObject({ reviewedOn: '2026-11-29', firstCheck: { on: '2026-11-28' } });
      expect(await shown()).toMatchObject({ labelIngredients: '감자, 소금', milkOnLabel: false });
    });
    it('다르면 어디가 다른지만 알리고 첫 값은 알려주지 않는다', async () => {
      await save(item({ labelIngredients: '감자, 소금, 비밀원료' }));
      today = '2026-11-29';
      const res = await save(item({ labelIngredients: '감자, 소금, 설탕' }));
      expect(res.status).toBe(422);
      expect(res.text).toContain('3번째');
      expect(res.text).not.toContain('비밀원료');
    });
    it('임시 저장해도 첫 확인이 남고, 적던 내용은 다시 보여준다', async () => {
      await save(milkFree);
      today = '2026-11-29';
      await save(item({ labelIngredients: '감자' }), undefined, 'draft');
      expect(saved()[0]).toMatchObject({ reviewedOn: null, firstCheck: { labelIngredients: '감자, 소금' } });
      expect(await shown()).toMatchObject({ labelIngredients: '감자', firstCheck: { labelIngredients: '' } });
      expect((await save(milkFree)).status).toBe(200);
      expect(saved()[0]).toMatchObject({ reviewedOn: '2026-11-29' });
    });
    it('임시 저장은 화면이 보낸 검수 날짜를 쓰지 않는다', async () => {
      await save(item({ milkOnLabel: true, allergyStatement: '우유 함유', reviewedOn: '2026-11-27' }), undefined, 'draft');
      expect(saved()[0]!.reviewedOn).toBeNull();
    });
    it('처음부터 다시 하면 첫 확인을 버린다', async () => {
      await save(milkFree);
      await save(milkFree, undefined, 'restart');
      expect(saved()[0]).toMatchObject({ firstCheck: null, reviewedOn: null });
    });
    it('두 번째에 우유를 발견하면 바로 우유 있음이 된다', async () => {
      await save(milkFree);
      expect((await save(item({ milkOnLabel: true, allergyStatement: '우유 함유' }))).status).toBe(200);
      expect(saved()[0]).toMatchObject({ milkOnLabel: true, firstCheck: null, reviewedOn: '2026-11-28' });
    });
    it('완료된 상품을 다시 확인하면 새로 두 번 확인해야 한다', async () => {
      await save(milkFree);
      today = '2026-11-29';
      await save(milkFree);
      today = '2026-11-30';
      await save(milkFree);
      expect(saved()[0]).toMatchObject({ reviewedOn: '2026-11-30', firstCheck: { on: '2026-11-30' } });
    });
    it('우유 있음으로 확인했던 상품은 확인란 없이 우유 없음으로 바꿀 수 없다', async () => {
      await save(item({ milkOnLabel: true, allergyStatement: '우유 함유' }));
      today = '2026-11-29';
      const res = await save(milkFree);
      expect([res.status, res.text.includes('확인란')]).toEqual([422, true]);
      expect(saved()[0]).toMatchObject({ milkOnLabel: true });
      expect((await save(item({ confirmDairyRemoved: true }))).status).toBe(200);
      today = '2026-11-30';
      expect((await save(milkFree)).status).toBe(200);
      expect(saved()[0]).toMatchObject({ milkOnLabel: false, reviewedOn: '2026-11-30', confirmDairyRemoved: true });
    });
    it('확인란은 우유 있음으로 다시 확인하면 풀린다', async () => {
      await save(item({ confirmDairyRemoved: true }));
      today = '2026-11-29';
      await save(item({ confirmDairyRemoved: true }));
      today = '2026-11-30';
      await save(item({ milkOnLabel: true, allergyStatement: '우유 함유', confirmDairyRemoved: true }));
      expect(saved()[0]).toMatchObject({ milkOnLabel: true, confirmDairyRemoved: false });
      today = '2026-12-01';
      expect((await save(milkFree)).status).toBe(422);
    });
    test.each(['draft', 'restart'])('%s로도 확인란 없이 우유 있음을 바꿀 수 없다', async (action) => {
      await save(item({ milkOnLabel: true, allergyStatement: '우유 함유' }));
      expect((await save(milkFree, undefined, action)).status).toBe(422);
      expect((await save(item({ milkOnLabel: null }), undefined, action)).status).toBe(422);
      expect(saved()[0]).toMatchObject({ milkOnLabel: true, reviewedOn: '2026-11-28' });
      expect((await save(item({ milkOnLabel: true, allergyStatement: '우유 함유', name: '이름만 수정' }), undefined, 'draft')).status).toBe(200);
      today = '2026-11-29';
      expect((await save(milkFree)).status).toBe(422);
    });
    it('확인란은 그 검수가 끝나면 풀려, 나중에 새로 검수할 때 이어지지 않는다', async () => {
      await save(item({ confirmDairyRemoved: true }));
      today = '2026-11-29';
      await save(milkFree);
      expect(saved()[0]).toMatchObject({ reviewedOn: '2026-11-29', confirmDairyRemoved: true });
      today = '2026-11-30';
      await save(milkFree);
      expect(saved()[0]).toMatchObject({ reviewedOn: '2026-11-30', confirmDairyRemoved: false });
    });
    it('화면은 확인란을 체크해 둔 상태를 알려 준다', () => expect(readFileSync(new URL('../scripts/foodsafety/review.html', import.meta.url), 'utf8')).toContain('current.confirmDairyRemoved && (!current.reviewedOn || waiting(current))'));
    it('화면은 확인란을 미리 체크하지 않는다', () => expect(readFileSync(new URL('../scripts/foodsafety/review.html', import.meta.url), 'utf8')).toContain("$('confirmDairyRemoved').checked = false;"));
    it('알 수 없는 동작은 400', async () => expect((await save(milkFree, undefined, 'verify')).status).toBe(400));
  });
  it('큰 본문과 잘못된 형식을 거절한다', async () => {
    expect((await call('POST', '/items', { item: { ...item(), name: 'a'.repeat(200_000) }, action: 'complete', revision: '' })).status).toBe(413);
    expect((await call('POST', '/items', { item: { barcode: 1 }, action: 'complete', revision: (await list()).revision })).status).toBe(400);
  });
});
