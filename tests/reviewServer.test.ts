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
const item = (patch: Partial<ReviewItem> = {}): ReviewItem => ({
  barcode: '8801000000005', name: '상품', brand: '회사', category: 'snack', registeredIngredients: '', registeredChangedOn: '', warnings: [],
  labelIngredients: '감자, 소금', allergyStatement: '', crossContaminationText: '', sugarG: null, transFatG: null, carbsG: null, fiberG: null,
  milkOnLabel: false, reviewedOn: '2026-11-30', confirmDairyRemoved: false, ...patch,
});
beforeEach(async () => {
  file = join(mkdtempSync(join(tmpdir(), 'review-')), 'pending.json');
  server = createReviewServer(file, 'token');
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
const save = async (next: ReviewItem, revision?: string) => call('POST', '/items', { item: next, revision: revision ?? (await list()).revision });

describe('검수 입력 서버', () => {
  it('키 없이 새 상품을 추가하고 고친다', async () => {
    expect((await save(item())).status).toBe(200);
    expect((await save(item({ name: '고침' }))).status).toBe(200);
    expect(saved().map((i) => i.name)).toEqual(['고침']);
  });
  it('우유 여부가 어긋나면 저장하지 않고 이유를 알린다', async () => {
    const res = await save(item({ labelIngredients: '감자, 탈지분유' }));
    expect(res.status).toBe(422);
    expect(res.text).toContain('유제품');
    expect(() => saved()).toThrow();
  });
  it('검수 전(날짜 없음) 항목은 임시로 저장할 수 있다', async () => {
    expect((await save(item({ milkOnLabel: null, reviewedOn: null, labelIngredients: '' }))).status).toBe(200);
  });
  it('임시 저장이라도 잘못된 바코드는 받지 않는다', async () => {
    expect((await save(item({ barcode: '8801000000002', reviewedOn: null }))).status).toBe(422);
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
    expect((await call('POST', '/items', { item: item(), revision: 'x' })).status).toBe(500);
    expect(readFileSync(file, 'utf8')).toBe('[{');
  });
  test.each([['토큰 없음', { 'x-review-token': '' }], ['다른 호스트(DNS 리바인딩)', { host: 'evil.example' }], ['다른 출처', { origin: 'https://evil.example' }]])('%s은 403', async (_, headers) => {
    expect((await call('GET', '/items', undefined, headers)).status).toBe(403);
    expect((await call('POST', '/items', { item: item(), revision: '' }, headers)).status).toBe(403);
  });
  it('빈 화면은 새로고침할 수 있게 열리지만 토큰과 데이터는 들어 있지 않다', async () => {
    await save(item({ name: '비밀상품' }));
    const page = await call('GET', '/', undefined, { 'x-review-token': '' });
    expect(page.status).toBe(200);
    expect(page.text).not.toMatch(/비밀상품|"token"/);
    expect((await call('GET', '/', undefined, { host: 'evil.example' })).status).toBe(403);
    expect(page.text).not.toContain('innerHTML');
  });
  it('큰 본문과 잘못된 형식을 거절한다', async () => {
    expect((await call('POST', '/items', { item: { ...item(), name: 'a'.repeat(200_000) }, revision: '' })).status).toBe(413);
    expect((await call('POST', '/items', { item: { barcode: 1 }, revision: (await list()).revision })).status).toBe(400);
  });
});
