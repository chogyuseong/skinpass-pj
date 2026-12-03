// 아침 체크인 푸시 알림(서버 쪽): VAPID 서명, 구독 API, 매시간 보내기.
// 알림에는 내용(payload)을 싣지 않는다. 문구는 서비스 워커가 정해 둔 것을 보여 준다.
import { readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { D1Database } from '@cloudflare/workers-types';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import app, { type Env } from '../src/worker/index.ts';
import { BATCH, isAllowedPushEndpoint, sendMorningReminders } from '../src/worker/push/morning.ts';
import { vapidAuthorization } from '../src/worker/push/vapid.ts';
import { PUSH_WORKER_SOURCE } from '../scripts/serviceWorkerPlugin.ts';

const sql = (name: string) => readFileSync(new URL(`../db/${name}.sql`, import.meta.url), 'utf8');
function fakeD1(db: DatabaseSync): D1Database {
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
const freshDb = () => { const db = new DatabaseSync(':memory:'); db.exec(sql('schema')); return db; };

const b64url = (bytes: ArrayBuffer | Uint8Array) => Buffer.from(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)).toString('base64url');
let keys: { publicKey: string; privateJwk: string; verifyKey: CryptoKey };
beforeAll(async () => {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
  keys = {
    publicKey: b64url(await crypto.subtle.exportKey('raw', pair.publicKey)),
    privateJwk: JSON.stringify(await crypto.subtle.exportKey('jwk', pair.privateKey)),
    verifyKey: pair.publicKey,
  };
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/abc123';
const BASE = 'https://skinpass.example';
const envWith = (db: DatabaseSync | null, extra: Partial<Env> = {}): Env => ({
  ...(db ? { DB: fakeD1(db) } : {}), VAPID_PUBLIC_KEY: keys.publicKey, VAPID_PRIVATE_KEY: keys.privateJwk, VAPID_SUBJECT: 'https://skinpass.example', ...extra,
});
const post = (path: string, body: unknown, env: Env, headers: Record<string, string> = {}) =>
  app.request(BASE + path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', ...headers } }, env);

describe('VAPID 서명', () => {
  it('받는 서비스의 출처, 만료, 연락처를 담고 공개키로 검증된다', async () => {
    const now = new Date('2026-12-03T00:00:00Z');
    const header = await vapidAuthorization(ENDPOINT, { publicKey: keys.publicKey, privateKey: keys.privateJwk, subject: 'https://skinpass.example' }, now);
    const [, token, k] = /^vapid t=([^,]+), k=(.+)$/.exec(header)!;
    expect(k).toBe(keys.publicKey);
    const [h, p, s] = token!.split('.');
    expect(JSON.parse(Buffer.from(h!, 'base64url').toString())).toEqual({ typ: 'JWT', alg: 'ES256' });
    const claims = JSON.parse(Buffer.from(p!, 'base64url').toString());
    expect(claims).toEqual({ aud: 'https://fcm.googleapis.com', exp: now.getTime() / 1000 + 12 * 3600, sub: 'https://skinpass.example' });
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, keys.verifyKey, Buffer.from(s!, 'base64url'), new TextEncoder().encode(`${h}.${p}`));
    expect(ok).toBe(true);
  });
});

describe('보낼 수 있는 주소', () => {
  it.each(['https://fcm.googleapis.com/fcm/send/x', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://web.push.apple.com/x', 'https://wns2-par02p.notify.windows.com/w/?token=x'])('%s는 받는다', (u) => expect(isAllowedPushEndpoint(u)).toBe(true));
  it.each(['http://fcm.googleapis.com/x', 'https://evil.example/x', 'https://fcm.googleapis.com.evil.example/x', 'https://localhost/x', 'not a url', 'https://user:pw@fcm.googleapis.com/x'])('%s는 받지 않는다', (u) => expect(isAllowedPushEndpoint(u)).toBe(false));
});

describe('구독 API', () => {
  it('공개키를 알려 준다', async () => {
    const res = await app.request(`${BASE}/api/push/key`, {}, envWith(null));
    expect(await res.json()).toEqual({ publicKey: keys.publicKey });
  });
  it('키가 없으면 쓸 수 없다고 답한다', async () => {
    expect((await app.request(`${BASE}/api/push/key`, {}, {})).status).toBe(503);
  });
  it('주소와 시각만 저장하고, 다시 보내면 시각을 바꾼다', async () => {
    const db = freshDb();
    expect((await post('/api/push', { endpoint: ENDPOINT, hour: 8 }, envWith(db))).status).toBe(200);
    expect((await post('/api/push', { endpoint: ENDPOINT, hour: 9 }, envWith(db))).status).toBe(200);
    expect(db.prepare('SELECT endpoint, hour, last_sent_on FROM push_subscriptions').all()).toEqual([{ endpoint: ENDPOINT, hour: 9, last_sent_on: null }]);
  });
  it.each([
    ['허용하지 않은 주소', { endpoint: 'https://evil.example/x', hour: 8 }],
    ['범위 밖의 시각', { endpoint: ENDPOINT, hour: 3 }],
    ['정수가 아닌 시각', { endpoint: ENDPOINT, hour: 8.5 }],
    ['빈 값', {}],
  ])('%s는 받지 않는다', async (_, body) => {
    const db = freshDb();
    expect((await post('/api/push', body, envWith(db))).status).toBe(400);
    expect(db.prepare('SELECT count(*) AS n FROM push_subscriptions').get()).toEqual({ n: 0 });
  });
  it('다른 출처의 요청은 막는다', async () => {
    expect((await post('/api/push', { endpoint: ENDPOINT, hour: 8 }, envWith(freshDb()), { origin: 'https://evil.example' })).status).toBe(403);
  });
  it('DB가 없으면 쓸 수 없다고 답한다', async () => {
    expect((await post('/api/push', { endpoint: ENDPOINT, hour: 8 }, envWith(null))).status).toBe(503);
  });
  it('끄면 지운다', async () => {
    const db = freshDb();
    await post('/api/push', { endpoint: ENDPOINT, hour: 8 }, envWith(db));
    expect((await post('/api/push/unsubscribe', { endpoint: ENDPOINT }, envWith(db))).status).toBe(200);
    expect(db.prepare('SELECT count(*) AS n FROM push_subscriptions').get()).toEqual({ n: 0 });
  });
});

describe('매시간 보내기', () => {
  // 2026-12-02T23:00Z는 한국 시각 12월 3일 오전 8시
  const at8 = new Date('2026-12-02T23:00:00Z');
  const seed = (db: DatabaseSync, rows: [string, number, string | null][]) => {
    for (const [endpoint, hour, sent] of rows) db.prepare('INSERT INTO push_subscriptions (endpoint, hour, created_on, last_sent_on) VALUES (?, ?, ?, ?)').run(endpoint, hour, '2026-12-01', sent);
  };
  it('한국 시각으로 그 시각을 고른 구독에만, 오늘 보내지 않은 것만 보낸다', async () => {
    const db = freshDb();
    seed(db, [[`${ENDPOINT}/a`, 8, null], [`${ENDPOINT}/b`, 9, null], [`${ENDPOINT}/c`, 8, '2026-12-03'], [`${ENDPOINT}/d`, 8, '2026-12-02']]);
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response(null, { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    await sendMorningReminders(envWith(db), at8);
    expect(fetchMock.mock.calls.map(([u]) => String(u)).sort()).toEqual([`${ENDPOINT}/a`, `${ENDPOINT}/d`]);
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const headers = new Headers(init.headers);
    expect(init.method).toBe('POST');
    expect(headers.get('authorization')).toMatch(/^vapid t=/);
    expect(headers.get('ttl')).toBeTruthy();
    expect(init.body ?? null).toBeNull();
    expect(db.prepare("SELECT endpoint FROM push_subscriptions WHERE last_sent_on = '2026-12-03' ORDER BY endpoint").all()).toEqual([{ endpoint: `${ENDPOINT}/a` }, { endpoint: `${ENDPOINT}/c` }, { endpoint: `${ENDPOINT}/d` }]);
  });
  it('받는 서비스가 없어졌다고 답하면(404, 410) 구독을 지운다', async () => {
    const db = freshDb();
    seed(db, [[`${ENDPOINT}/gone`, 8, null], [`${ENDPOINT}/missing`, 8, null]]);
    vi.stubGlobal('fetch', vi.fn(async (u: string) => new Response(null, { status: u.endsWith('gone') ? 410 : 404 })));
    await sendMorningReminders(envWith(db), at8);
    expect(db.prepare('SELECT count(*) AS n FROM push_subscriptions').get()).toEqual({ n: 0 });
  });
  it('일시적인 실패는 남겨 두고 보낸 것으로 적지 않는다', async () => {
    const db = freshDb();
    seed(db, [[`${ENDPOINT}/a`, 8, null]]);
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('network'); }));
    await sendMorningReminders(envWith(db), at8);
    expect(db.prepare('SELECT last_sent_on FROM push_subscriptions').all()).toEqual([{ last_sent_on: null }]);
  });
  it('한 번 실행에 정해진 개수까지만 보내고, 남은 것은 다음 실행이 보낸다', async () => {
    const db = freshDb();
    seed(db, Array.from({ length: BATCH + 5 }, (_, i) => [`${ENDPOINT}/${i}`, 8, null] as [string, number, null]));
    const fetchMock = vi.fn(async () => new Response(null, { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    await sendMorningReminders(envWith(db), at8);
    expect(fetchMock).toHaveBeenCalledTimes(BATCH);
    await sendMorningReminders(envWith(db), new Date(at8.getTime() + 10 * 60_000));
    expect(fetchMock).toHaveBeenCalledTimes(BATCH + 5);
  });
  it('키나 DB가 없으면 아무것도 하지 않는다', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await sendMorningReminders({ DB: fakeD1(freshDb()) }, at8);
    await sendMorningReminders({}, at8);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('서버의 시작점이 예약 실행을 받는다', () => expect(typeof (app as unknown as { scheduled?: unknown }).scheduled).toBe('function'));
});

describe('서비스 워커의 알림 처리', () => {
  it('알림을 받으면 정해 둔 문구로 보여 주고, 누르면 체크인 화면을 연다', async () => {
    const listeners: Record<string, (e: unknown) => void> = {};
    const shown: unknown[] = [];
    const opened: string[] = [];
    const self = {
      addEventListener: (type: string, fn: (e: unknown) => void) => { listeners[type] = fn; },
      registration: { showNotification: async (title: string, options: unknown) => { shown.push({ title, options }); } },
      clients: { matchAll: async () => [], openWindow: async (u: string) => { opened.push(u); } },
    };
    new Function('self', PUSH_WORKER_SOURCE)(self);
    const waits: Promise<unknown>[] = [];
    listeners.push!({ waitUntil: (p: Promise<unknown>) => waits.push(p) });
    listeners.notificationclick!({ notification: { close() {} }, waitUntil: (p: Promise<unknown>) => waits.push(p) });
    await Promise.all(waits);
    expect(shown).toEqual([{ title: '스킨패스', options: expect.objectContaining({ body: expect.stringContaining('체크인'), tag: 'checkin' }) }]);
    expect(opened).toEqual(['/#checkin']);
  });
});
