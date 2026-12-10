import { readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { D1Database } from '@cloudflare/workers-types';
import { describe, expect, it, test } from 'vitest';
import app, { type Env } from '../src/worker/index.ts';

function makeDb(extra = '') {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8') + extra);
  const DB = { prepare: (q: string) => ({ bind: (...a: SQLInputValue[]) => ({ run: async () => db.prepare(q).run(...a) }) }) } as unknown as D1Database;
  return { DB, rows: () => db.prepare('SELECT * FROM error_events').all() };
}
const BASE = 'https://skinpass.example';
const send = (body: unknown, env: Env, headers: Record<string, string> = {}) =>
  app.request(`${BASE}/api/errors`, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', ...headers } }, env);
const ok = { name: 'TypeError', source: 'index-A.js:10:25' };

describe('POST /api/errors', () => {
  it('날짜·종류·위치·횟수만 모은다', async () => {
    const { DB, rows } = makeDb();
    for (let i = 0; i < 3; i++) expect((await send({ ...ok, memo: '우유 알레르기' }, { DB }, { 'user-agent': 'ua', 'cf-connecting-ip': '1.2.3.4' })).status).toBe(204);
    expect(rows()).toHaveLength(1);
    expect(Object.keys(rows()[0]!).sort()).toEqual(['day', 'event_count', 'kind', 'name', 'source', 'tab', 'version', 'via']);
    // 예전 화면은 name과 source만 보낸다. 나머지는 unknown으로 저장한다.
    expect(rows()[0]).toMatchObject({ ...ok, via: 'unknown', kind: 'unknown', tab: 'unknown', version: 'unknown', event_count: 3 });
  });
  it('잡힌 곳·값의 모양·탭·버전을 함께 모으고, 다르면 따로 센다', async () => {
    const { DB, rows } = makeDb();
    const full = { ...ok, via: 'rejection', kind: 'null', tab: 'scan', version: 'index-A.js' };
    await send(full, { DB });
    await send(full, { DB });
    await send({ ...full, tab: 'home' }, { DB });
    expect(rows()).toHaveLength(2);
    expect(rows()).toContainEqual(expect.objectContaining({ ...full, event_count: 2 }));
  });
  test.each([[{}], [{ ...ok, name: '홍길동' }], [{ ...ok, source: 'https://x/?q=개인' }], [{ ...ok, source: "a.js:1:1'; DROP TABLE error_events" }], [{ ...ok, name: 'A'.repeat(41) }], [{ ...ok, tab: '우유' }], [{ ...ok, via: 'x' }], [{ ...ok, kind: 'Event' }], [{ ...ok, version: 'https://x/a.js' }], [null]])('%j은 400', async (body) => {
    const { DB, rows } = makeDb();
    expect((await send(body, { DB })).status).toBe(400);
    expect(rows()).toEqual([]);
  });
  it('하루 상한을 넘는 새 종류는 버린다', async () => {
    const day = new Date().toISOString().slice(0, 10);
    const { DB, rows } = makeDb(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 500) INSERT INTO error_events (day, name, source, event_count) SELECT '${day}', 'Error', 'x.js:' || i || ':1', 1 FROM n;`);
    await send(ok, { DB });
    expect(rows()).toHaveLength(500);
  });
  it('다른 출처·한도 초과·큰 본문을 거절하고, 저장소가 없으면 조용히 넘어간다', async () => {
    const { DB } = makeDb();
    expect((await send(ok, { DB }, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await send(ok, { DB, REQUEST_LIMITER: { limit: async () => ({ success: false }) } })).status).toBe(429);
    expect((await send({ ...ok, pad: 'a'.repeat(2000) }, { DB })).status).toBe(413);
    expect((await send(ok, {})).status).toBe(204);
  });
});
