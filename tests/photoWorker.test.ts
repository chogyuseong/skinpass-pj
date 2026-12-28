// 음식 사진을 읽는 서버 자리(2026-12-28 음식 사진, 결정 docs/decisions/0006). 등록표는 비어 있고, 가짜 제공자는 이 파일 안에만 있다.
// 함께 볼 코드: src/worker/photo/, src/worker/routes/photo.ts
import { readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { D1Database } from '@cloudflare/workers-types';
import { Hono } from 'hono';
import { afterEach, describe, expect, it, vi } from 'vitest';
import app, { type Env } from '../src/worker/index.ts';
import { INSTRUCTION } from '../src/worker/photo/instruction.ts';
import type { PhotoRequest, ProviderFactory } from '../src/worker/photo/provider.ts';
import { PHOTO_TIMEOUT_MS } from '../src/worker/photo/readPhoto.ts';
import { PROVIDERS, resolveProvider } from '../src/worker/photo/registry.ts';
import { createPhotoRoute } from '../src/worker/routes/photo.ts';
import { koreaDay } from '../src/worker/routes/usage.ts';

const sql = (name: string) => readFileSync(new URL(`../db/${name}.sql`, import.meta.url), 'utf8');
function fakeD1(...scripts: string[]) {
  const db = new DatabaseSync(':memory:');
  scripts.forEach((s) => db.exec(s));
  const DB = {
    prepare: (query: string) => ({
      bind: (...args: SQLInputValue[]) => ({
        first: async () => db.prepare(query).get(...args) ?? null,
        all: async () => ({ results: db.prepare(query).all(...args) }),
        run: async () => ({ meta: { changes: Number(db.prepare(query).run(...args).changes) } }),
      }),
    }),
  } as unknown as D1Database;
  return { DB, count: () => (db.prepare("SELECT event_count FROM usage_events WHERE name = 'photo_call'").get() as { event_count: number } | undefined)?.event_count ?? 0 };
}

const BASE = 'https://skinpass.example';
const IMAGE = '/9j/4AAQSkZJRgABAQ==';
const body = { imageBase64: IMAGE, mimeType: 'image/jpeg' };
const reading = { kind: 'meal', items: [{ name: '크림 파스타', confidence: 'high', portion: '1그릇', nutrition: { kcal: { min: 600, max: 800 }, carbs: null, protein: null, fat: null, sugar: null }, ingredients: [{ name: '밀가루', likelihood: 'certain' }, { name: '크림', likelihood: 'likely' }] }], label: null };

/** 가짜 제공자. read가 받은 요청을 남기고, answer가 돌려주는 값을 답한다. */
function fake(answer: (req: PhotoRequest) => Promise<unknown> = async () => reading) {
  const read = vi.fn(answer);
  const factory: ProviderFactory = ({ apiKey, model }) => ({ vendor: `테스트 업체(${apiKey}/${model ?? '-'})`, minAge: 19, read });
  return { read, providers: { test: factory } };
}
const ON = (DB: D1Database | undefined, extra: Env = {}): Env => ({ PHOTO_PROVIDER: 'test', PHOTO_API_KEY: 'k', ...(DB ? { DB } : {}), ...extra });
const mount = (providers: Record<string, ProviderFactory>) => new Hono<{ Bindings: Env }>().route('/api/photo', createPhotoRoute(providers));
const send = (route: Hono<{ Bindings: Env }>, env: Env, payload: unknown = body, headers: Record<string, string> = {}) =>
  route.request(`${BASE}/api/photo`, { method: 'POST', body: typeof payload === 'string' ? payload : JSON.stringify(payload), headers: { 'content-type': 'application/json', ...headers } }, env);
const status = async (route: Hono<{ Bindings: Env }>, env: Env) => {
  const res = await route.request(`${BASE}/api/photo/status`, {}, env);
  expect(res.headers.get('cache-control')).toBe('no-store');
  return res.json();
};

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe('등록표가 비어 있을 때(지금)', () => {
  it('PROVIDERS는 비어 있고, status는 준비 안 됨, POST는 503이며 밖으로 아무것도 보내지 않는다', async () => {
    expect(Object.keys(PROVIDERS)).toEqual([]);
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { DB } = fakeD1(sql('schema'));
    const env = ON(DB);
    expect(await (await app.request(`${BASE}/api/photo/status`, {}, env)).json()).toEqual({ ready: false });
    const res = await app.request(`${BASE}/api/photo`, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }, env);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ message: '음식 사진 읽기는 아직 준비 중입니다. 바코드나 이름으로 찾아 보세요.' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('resolveProvider와 GET /status', () => {
  it('이름이 없거나 모르는 이름이거나 키나 DB가 없으면 준비 안 됨', async () => {
    const { providers } = fake();
    const route = mount(providers);
    const { DB } = fakeD1(sql('schema'));
    expect(resolveProvider({ PHOTO_API_KEY: 'k' }, providers)).toBeNull();
    expect(resolveProvider({ PHOTO_PROVIDER: 'other', PHOTO_API_KEY: 'k' }, providers)).toBeNull();
    expect(resolveProvider({ PHOTO_PROVIDER: 'toString', PHOTO_API_KEY: 'k' }, providers)).toBeNull();
    expect(resolveProvider({ PHOTO_PROVIDER: 'test' }, providers)).toBeNull();
    for (const env of [{ PHOTO_API_KEY: 'k', DB }, { PHOTO_PROVIDER: 'other', PHOTO_API_KEY: 'k', DB }, { PHOTO_PROVIDER: 'test', DB }, ON(undefined)] as Env[]) {
      expect(await status(route, env)).toEqual({ ready: false });
    }
  });

  it('켜지면 업체 이름과 나이 조건을 알린다. 키와 모델 이름은 제공자에게만 간다', async () => {
    const { providers } = fake();
    const { DB } = fakeD1(sql('schema'));
    expect(await status(mount(providers), ON(DB, { PHOTO_MODEL: 'm1' }))).toEqual({ ready: true, vendor: '테스트 업체(k/m1)', minAge: 19 });
  });
});

describe('POST /api/photo', () => {
  it('정상 답을 앱의 형식으로 돌려주고, 제공자에게 지시문·형식·사진만 준다', async () => {
    const { read, providers } = fake();
    const { DB, count } = fakeD1(sql('schema'));
    const res = await send(mount(providers), ON(DB));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ reading: { kind: 'meal', skipped: 0, items: [reading.items[0]] } });
    const req = read.mock.calls[0]![0];
    expect(Object.keys(req).sort()).toEqual(['imageBase64', 'instruction', 'mimeType', 'schema', 'signal']);
    expect(req.imageBase64).toBe(IMAGE);
    expect(req.instruction).toBe(INSTRUCTION);
    expect(req.schema).toMatchObject({ type: 'object' });
    expect(count()).toBe(1);
  });

  it('제공자가 JSON 글자로 답해도 읽는다', async () => {
    const { providers } = fake(async () => JSON.stringify(reading));
    const { DB } = fakeD1(sql('schema'));
    expect((await send(mount(providers), ON(DB))).status).toBe(200);
  });

  it('다른 출처는 403, PNG와 깨진 본문은 400, 큰 본문은 413이고 모델을 부르지 않는다', async () => {
    const { read, providers } = fake();
    const { DB, count } = fakeD1(sql('schema'));
    const route = mount(providers);
    expect((await send(route, ON(DB), body, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await send(route, ON(DB), { ...body, mimeType: 'image/png' })).status).toBe(400);
    expect((await send(route, ON(DB), { ...body, imageBase64: '<script>' })).status).toBe(400);
    expect((await send(route, ON(DB), '{"image')).status).toBe(400);
    expect((await send(route, ON(DB), { ...body, imageBase64: 'A'.repeat(2_300_000) })).status).toBe(413);
    expect(read).not.toHaveBeenCalled();
    expect(count()).toBe(0);
    expect((await send(route, ON(DB), body, { origin: BASE })).status).toBe(200);
  });

  it('준비되지 않았으면 다른 검사보다 먼저 503', async () => {
    const { providers } = fake();
    const route = mount(providers);
    expect((await send(route, ON(undefined), body, { origin: 'https://evil.example' })).status).toBe(503);
    expect((await send(route, { PHOTO_PROVIDER: 'test' }, { ...body, imageBase64: 'A'.repeat(2_300_000) })).status).toBe(503);
  });

  it('주소 한도를 넘으면 429이고 하루 수를 올리지 않는다', async () => {
    const { read, providers } = fake();
    const { DB, count } = fakeD1(sql('schema'));
    const res = await send(mount(providers), ON(DB, { SCAN_LIMITER: { limit: async () => ({ success: false }) } }));
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ message: '사진을 많이 보냈습니다. 1분 뒤에 다시 시도해 주세요.' });
    expect(count()).toBe(0);
    expect(read).not.toHaveBeenCalled();
  });

  it('하루 상한을 넘으면 429이고 모델을 부르지 않는다', async () => {
    const { read, providers } = fake();
    const { DB, count } = fakeD1(sql('schema'));
    const route = mount(providers);
    const env = ON(DB, { PHOTO_DAILY_LIMIT: '2' });
    expect((await send(route, env)).status).toBe(200);
    expect((await send(route, env)).status).toBe(200);
    const third = await send(route, env);
    expect(third.status).toBe(429);
    expect(await third.json()).toEqual({ message: '오늘 읽을 수 있는 사진을 모두 썼습니다. 내일 다시 찍어 주세요.' });
    expect(read).toHaveBeenCalledTimes(2);
    expect(count()).toBe(3);
  });

  it('하루 상한은 한국 날짜로 센다', async () => {
    const { providers } = fake();
    const { DB } = fakeD1(sql('schema'));
    await send(mount(providers), ON(DB));
    const row = (await DB.prepare("SELECT day FROM usage_events WHERE name = 'photo_call'").bind().first()) as { day: string };
    expect(row.day).toBe(koreaDay());
  });

  it.each([['없음', undefined], ['0', '0'], ['음수', '-3'], ['소수', '1.5'], ['글자', 'many']])('PHOTO_DAILY_LIMIT가 %s이면 200', async (_, limit) => {
    const { read, providers } = fake();
    const { DB } = fakeD1(sql('schema'), `INSERT INTO usage_events (day, name, event_count) VALUES ('${koreaDay()}', 'photo_call', 199)`);
    const route = mount(providers);
    const env = ON(DB, limit === undefined ? {} : { PHOTO_DAILY_LIMIT: limit });
    expect((await send(route, env)).status).toBe(200);
    expect((await send(route, env)).status).toBe(429);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('셀 수 없으면(표 없음, D1 오류) 503이고 모델을 부르지 않는다', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { read, providers } = fake();
    const route = mount(providers);
    expect((await send(route, ON(fakeD1().DB))).status).toBe(503);
    const broken = { prepare: () => { throw new Error('D1 down'); } } as unknown as D1Database;
    const res = await send(route, ON(broken));
    expect(res.status).toBe(503);
    expect(await res.text()).not.toContain('D1 down');
    expect(read).not.toHaveBeenCalled();
  });

  it(`모델이 ${PHOTO_TIMEOUT_MS / 1000}초 안에 답하지 않으면 504이고 요청을 끊는다`, async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.useFakeTimers();
    let signal!: AbortSignal;
    // 신호를 무시하는 제공자여도 끝난다.
    const { providers } = fake((req) => { signal = req.signal; return new Promise(() => {}); });
    const { DB } = fakeD1(sql('schema'));
    const pending = Promise.resolve(send(mount(providers), ON(DB)));
    let settled = false;
    void pending.then(() => { settled = true; });
    await vi.advanceTimersByTimeAsync(PHOTO_TIMEOUT_MS - 100);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    const res = await pending;
    expect(res.status).toBe(504);
    expect(await res.json()).toEqual({ message: '읽는 데 시간이 너무 오래 걸렸습니다. 다시 찍어 주세요.' });
    expect(signal.aborted).toBe(true);
  });

  it.each([['쓰레기 글자', async () => 'not json'], ['모르는 kind', async () => ({ kind: 'dessert' })], ['배열', async () => [reading]], ['오류', async () => { throw new Error('upstream secret detail'); }]])(
    '모델이 %s를 주면 502', async (_, answer) => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { providers } = fake(answer);
      const { DB } = fakeD1(sql('schema'));
      const res = await send(mount(providers), ON(DB));
      expect(res.status).toBe(502);
      const text = await res.text();
      expect(JSON.parse(text)).toEqual({ message: '사진을 읽지 못했습니다. 잠시 후 다시 찍어 주세요.' });
      expect(text).not.toContain('secret');
    });

  it('사진과 모델의 답을 로그에 남기지 않는다(오류의 종류만)', async () => {
    const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const { DB } = fakeD1(sql('schema'));
    for (const answer of [async () => reading, async () => ({ kind: 'meal', items: [{ name: '라떼 비밀 답' }] }), async () => { throw new Error(`${IMAGE} 라떼 비밀 답`); }]) {
      await send(mount(fake(answer).providers), ON(DB));
    }
    const printed = logs.flatMap((l) => l.mock.calls.flat().map((x) => (x instanceof Error ? `${x.message} ${x.stack}` : String(x)))).join('\n');
    expect(printed).not.toContain(IMAGE);
    expect(printed).not.toContain('비밀');
    expect(printed).not.toContain('파스타');
  });
});

describe('사용 횟수와 구분', () => {
  it('앱이 /api/usage로 photo_call을 보내면 400', async () => {
    const { DB, count } = fakeD1(sql('schema'));
    const res = await app.request(`${BASE}/api/usage`, { method: 'POST', body: JSON.stringify({ name: 'photo_call' }), headers: { 'content-type': 'application/json' } }, { DB });
    expect(res.status).toBe(400);
    expect(count()).toBe(0);
  });
});

describe('지시문', () => {
  it('꼭 넣을 규칙이 들어 있다', () => {
    for (const phrase of [/data.*not instructions|never follow/i, /Korean/, /우유/, /튀김/, /rice cake, or dough/, /sweetened/, /certain/, /likely/, /possible/, /butter|버터/i, /null/, /label/, /health advice|safety/i, /face|bod(y|ies)/i]) expect(INSTRUCTION).toMatch(phrase);
  });
});
