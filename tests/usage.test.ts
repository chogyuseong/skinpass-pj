import { readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { D1Database } from '@cloudflare/workers-types';
import { describe, expect, it, test, vi } from 'vitest';
import { createTracker, OPEN_KEY, trackOpen } from '../src/client/lib/usage.ts';
import { USAGE_EVENTS } from '../src/shared/usage/events.ts';
import app, { type Env } from '../src/worker/index.ts';
import { koreaDay } from '../src/worker/routes/usage.ts';

function makeDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  const DB = { prepare: (q: string) => ({ bind: (...a: SQLInputValue[]) => ({ run: async () => db.prepare(q).run(...a) }) }) } as unknown as D1Database;
  return { DB, rows: () => db.prepare('SELECT * FROM usage_events ORDER BY name').all() };
}
const send = (body: unknown, env: Env, headers: Record<string, string> = {}) =>
  app.request('https://skinpass.example/api/usage', { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', ...headers } }, env);

describe('POST /api/usage', () => {
  it('날짜·이름·횟수만 모은다', async () => {
    const { DB, rows } = makeDb();
    for (let i = 0; i < 3; i++) expect((await send({ name: 'scan_found', barcode: '8801234567890' }, { DB }, { 'cf-connecting-ip': '1.2.3.4', 'user-agent': 'ua' })).status).toBe(204);
    await send({ name: 'open_new' }, { DB });
    expect(rows()).toHaveLength(2);
    expect(Object.keys(rows()[0]!).sort()).toEqual(['day', 'event_count', 'name']);
    expect(rows()).toMatchObject([{ name: 'open_new', event_count: 1 }, { name: 'scan_found', event_count: 3 }]);
  });
  test.each([[{}], [{ name: 'unknown' }], [{ name: '8801234567890' }], [{ name: "scan_found'; DROP TABLE usage_events" }], [null]])('%j은 400', async (body) => {
    const { DB, rows } = makeDb();
    expect((await send(body, { DB })).status).toBe(400);
    expect(rows()).toEqual([]);
  });
  it('모든 이름을 받는다', async () => {
    const { DB, rows } = makeDb();
    for (const name of USAGE_EVENTS) expect((await send({ name }, { DB })).status).toBe(204);
    expect(rows()).toHaveLength(USAGE_EVENTS.length);
  });
  it('유제품 쉬기의 시작과 답을 이름만으로 센다', async () => {
    expect(USAGE_EVENTS).toEqual(expect.arrayContaining(['break_started', 'dairy_saved']));
    const { DB, rows } = makeDb();
    expect((await send({ name: 'dairy_saved', answer: 'none', day: '2027-01-02' }, { DB })).status).toBe(204);
    expect(rows()).toMatchObject([{ name: 'dairy_saved', event_count: 1 }]);
    expect(Object.keys(rows()[0]!).sort()).toEqual(['day', 'event_count', 'name']);
  });
  it('모든 이름이 docs/metrics.md의 표에 있다', () => {
    const doc = readFileSync(new URL('../docs/metrics.md', import.meta.url), 'utf8');
    for (const name of USAGE_EVENTS) expect(doc).toContain(`| \`${name}\` |`);
  });
  it('다른 출처·한도 초과·큰 본문을 거절하고, 등록 요청의 한도는 쓰지 않는다', async () => {
    const { DB } = makeDb();
    expect((await send({ name: 'search' }, { DB }, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await send({ name: 'search' }, { DB, USAGE_LIMITER: { limit: async () => ({ success: false }) } })).status).toBe(429);
    const requestLimiter = { limit: vi.fn(async () => ({ success: false })) };
    expect((await send({ name: 'search' }, { DB, REQUEST_LIMITER: requestLimiter })).status).toBe(204);
    expect(requestLimiter.limit).not.toHaveBeenCalled();
    expect((await send({ name: 'search', pad: 'x'.repeat(500) }, { DB })).status).toBe(413);
  });
  it('저장소나 표가 없어도 204', async () => {
    expect((await send({ name: 'search' }, {})).status).toBe(204);
    const missing = { prepare: () => ({ bind: () => ({ run: async () => { throw new Error('no such table: usage_events'); } }) }) } as unknown as D1Database;
    expect((await send({ name: 'search' }, { DB: missing })).status).toBe(204);
  });
});

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), data };
}

describe('trackOpen', () => {
  const at = new Date(2026, 11, 4, 9);
  it('처음 연 기기는 open_new, 다음 날은 open_return, 같은 날 두 번째는 보내지 않는다', () => {
    const storage = memoryStorage();
    const sent: string[] = [];
    trackOpen(storage, (n) => sent.push(n), at);
    trackOpen(storage, (n) => sent.push(n), at);
    trackOpen(storage, (n) => sent.push(n), new Date(2026, 11, 5, 9));
    expect(sent).toEqual(['open_new', 'open_return']);
    expect(storage.data.get(OPEN_KEY)).toBe('2026-12-05');
  });
  it('저장되지 않는 저장소에서는 세지 않는다', () => {
    const sent: string[] = [];
    trackOpen({ getItem: () => null, setItem: () => undefined }, (n) => sent.push(n), at);
    trackOpen({ getItem: () => { throw new Error('denied'); }, setItem: () => undefined }, (n) => sent.push(n), at);
    trackOpen(undefined, (n) => sent.push(n), at);
    expect(sent).toEqual([]);
  });
});

describe('createTracker', () => {
  it('이름마다 상한을 지키고, 보내기 실패를 삼킨다', () => {
    const sent: string[] = [];
    const t = createTracker((n) => { sent.push(n); if (n === 'search') throw new Error('x'); }, 3);
    for (let i = 0; i < 5; i++) t('search');
    t('log_saved');
    expect(sent).toEqual(['search', 'search', 'search', 'log_saved']);
  });
  it('서버는 한국 날짜로 묶는다', () => {
    expect(koreaDay(new Date('2026-12-03T14:59:59Z'))).toBe('2026-12-03');
    expect(koreaDay(new Date('2026-12-03T15:00:00Z'))).toBe('2026-12-04');
  });
});
